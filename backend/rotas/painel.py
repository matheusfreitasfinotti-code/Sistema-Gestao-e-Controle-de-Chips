from flask import Blueprint, jsonify, request

from db import get_db, linhas
from rotas.consumo import LIMITE_ALERTA, competencia_referencia
from seguranca import login_obrigatorio, somente_admin

bp = Blueprint("painel", __name__)


def calcular_alertas(db, comp):
    alertas = []
    if not comp:
        return alertas
    mes = f"{comp[5:]}/{comp[:4]}"
    for r in db.execute("""
        SELECT c.id, c.iccid, t.numero_serie, cm.mb_usado,
               COALESCE(cm.franquia_mb_no_mes, p.franquia_mb) AS franquia
        FROM chip c
        JOIN consumo_mensal cm ON cm.chip_id = c.id AND cm.competencia = ?
        LEFT JOIN plano p ON p.id = c.plano_id
        LEFT JOIN vinculo v ON v.chip_id = c.id AND v.removido_em IS NULL
        LEFT JOIN terminal t ON t.id = v.terminal_id
        WHERE c.status = 'ativo' AND franquia > 0 AND cm.mb_usado >= franquia * ?""",
            (comp, LIMITE_ALERTA)):
        pct = round(r["mb_usado"] / r["franquia"] * 100)
        alertas.append({
            "tipo": "franquia", "nivel": "critico" if pct >= 100 else "atencao",
            "chip_id": r["id"], "iccid": r["iccid"], "numero_serie": r["numero_serie"],
            "mensagem": f"Consumo de {pct}% da franquia ({r['mb_usado']:.0f} de {r['franquia']:.0f} MB) em {mes}.",
        })
    for r in db.execute("""
        SELECT c.id, c.iccid, t.numero_serie, t.localizacao_atual
        FROM chip c
        JOIN vinculo v ON v.chip_id = c.id AND v.removido_em IS NULL
        JOIN terminal t ON t.id = v.terminal_id
        LEFT JOIN consumo_mensal cm ON cm.chip_id = c.id AND cm.competencia = ?
        WHERE c.status = 'ativo' AND COALESCE(cm.mb_usado, 0) = 0""", (comp,)):
        extra = " (terminal em manutenção)" if r["localizacao_atual"] == "manutencao" else " — máquina parada ou offline?"
        alertas.append({
            "tipo": "sem_consumo", "nivel": "atencao",
            "chip_id": r["id"], "iccid": r["iccid"], "numero_serie": r["numero_serie"],
            "mensagem": f"Sem consumo de dados em {mes}{extra}",
        })
    return alertas


@bp.get("/dashboard")
@login_obrigatorio
def dashboard():
    db = get_db()
    comp = competencia_referencia(db)

    def contagem(sql):
        return {r[0]: r[1] for r in db.execute(sql)}

    top = linhas(db.execute("""
        SELECT c.id AS chip_id, c.iccid, t.numero_serie, cm.mb_usado,
               COALESCE(cm.franquia_mb_no_mes, p.franquia_mb) AS franquia_mb
        FROM consumo_mensal cm JOIN chip c ON c.id = cm.chip_id
        LEFT JOIN plano p ON p.id = c.plano_id
        LEFT JOIN vinculo v ON v.chip_id = c.id AND v.removido_em IS NULL
        LEFT JOIN terminal t ON t.id = v.terminal_id
        WHERE cm.competencia = ? ORDER BY cm.mb_usado DESC LIMIT 5""", (comp,)))
    evolucao = linhas(db.execute("""
        SELECT competencia, ROUND(SUM(mb_usado), 1) AS total_mb
        FROM consumo_mensal GROUP BY competencia ORDER BY competencia DESC LIMIT 6"""))[::-1]

    return jsonify(
        competencia=comp,
        total_terminais=db.execute("SELECT COUNT(*) FROM terminal").fetchone()[0],
        total_chips=db.execute("SELECT COUNT(*) FROM chip").fetchone()[0],
        terminais_por_localizacao=contagem(
            "SELECT localizacao_atual, COUNT(*) FROM terminal WHERE status NOT IN ('descartado','extraviado') GROUP BY 1"),
        terminais_por_status=contagem("SELECT status, COUNT(*) FROM terminal GROUP BY 1"),
        chips_por_status=contagem("SELECT status, COUNT(*) FROM chip GROUP BY 1"),
        chips_sem_terminal=linhas(db.execute("""
            SELECT c.id, c.iccid, c.status FROM chip c
            WHERE c.status != 'cancelado' AND NOT EXISTS (
                SELECT 1 FROM vinculo v WHERE v.chip_id = c.id AND v.removido_em IS NULL)""")),
        terminais_sem_chip=db.execute("""
            SELECT COUNT(*) FROM terminal t WHERE t.status = 'ativo' AND NOT EXISTS (
                SELECT 1 FROM vinculo v WHERE v.terminal_id = t.id AND v.removido_em IS NULL)""").fetchone()[0],
        top_consumo=top,
        evolucao=evolucao,
        alertas=calcular_alertas(db, comp),
    )


@bp.get("/mapa")
@login_obrigatorio
def mapa():
    """Terminais na rua. Posição = última torre do chip; se não houver, a da movimentação."""
    db = get_db()
    itens = linhas(db.execute("""
        SELECT t.id, t.numero_serie, m.fabricante, m.modelo, c.id AS chip_id, c.iccid,
               mv.data_hora AS saiu_em, mv.portador, mv.endereco, cl.nome AS cliente_nome,
               mv.lat AS mov_lat, mv.lng AS mov_lng,
               loc.lat AS torre_lat, loc.lng AS torre_lng, loc.torre, loc.precisao_m,
               loc.data_hora AS torre_data
        FROM terminal t
        LEFT JOIN modelo_terminal m ON m.id = t.modelo_id
        LEFT JOIN vinculo v ON v.terminal_id = t.id AND v.removido_em IS NULL
        LEFT JOIN chip c ON c.id = v.chip_id
        LEFT JOIN movimentacao mv ON mv.id = (
            SELECT id FROM movimentacao WHERE terminal_id = t.id ORDER BY data_hora DESC, id DESC LIMIT 1)
        LEFT JOIN cliente cl ON cl.id = mv.cliente_id
        LEFT JOIN localizacao_chip loc ON loc.id = (
            SELECT id FROM localizacao_chip WHERE chip_id = c.id ORDER BY data_hora DESC, id DESC LIMIT 1)
        WHERE t.localizacao_atual = 'rua'"""))
    for i in itens:
        if i["torre_lat"] is not None:
            i["lat"], i["lng"], i["fonte"] = i["torre_lat"], i["torre_lng"], "torre"
        else:
            i["lat"], i["lng"], i["fonte"] = i["mov_lat"], i["mov_lng"], "movimentacao"
    return jsonify(itens)


@bp.get("/busca")
@login_obrigatorio
def busca():
    q = "".join((request.args.get("q") or "").split())
    if len(q) < 3:
        return jsonify([])
    db = get_db()
    res = [{"tipo": "terminal", "id": r["id"], "titulo": r["numero_serie"],
            "detalhe": f"Terminal · {r['localizacao_atual']}"}
           for r in db.execute("SELECT id, numero_serie, localizacao_atual FROM terminal WHERE numero_serie LIKE ? LIMIT 8",
                               (f"%{q}%",))]
    res += [{"tipo": "chip", "id": r["id"], "titulo": r["iccid"], "detalhe": f"Chip · {r['status']}"}
            for r in db.execute("SELECT id, iccid, status FROM chip WHERE iccid LIKE ? OR msisdn LIKE ? LIMIT 8",
                                (f"%{q}%", f"%{q}%"))]
    return jsonify(res)


@bp.get("/auditoria")
@somente_admin
def auditoria():
    return jsonify(linhas(get_db().execute("""
        SELECT l.*, u.nome AS usuario_nome FROM log_auditoria l
        LEFT JOIN usuario u ON u.id = l.usuario_id
        ORDER BY l.id DESC LIMIT 300""")))
