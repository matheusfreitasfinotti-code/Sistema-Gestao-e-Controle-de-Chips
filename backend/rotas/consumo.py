from flask import Blueprint, jsonify, request, session

from auditoria import registrar
from db import get_db, linhas
from fontes_consumo import FonteArquivo
from seguranca import login_obrigatorio

bp = Blueprint("consumo", __name__)

LIMITE_ALERTA = 0.80  # 80% da franquia


def competencia_referencia(db):
    """Último mês com dados importados."""
    r = db.execute("SELECT MAX(competencia) AS c FROM consumo_mensal").fetchone()
    return r["c"]


@bp.get("/consumo/competencias")
@login_obrigatorio
def competencias():
    rows = get_db().execute("SELECT DISTINCT competencia FROM consumo_mensal ORDER BY competencia DESC")
    return jsonify([r["competencia"] for r in rows])


@bp.get("/consumo")
@login_obrigatorio
def listar():
    db = get_db()
    comp = request.args.get("competencia") or competencia_referencia(db)
    rows = linhas(db.execute("""
        SELECT c.id AS chip_id, c.iccid, c.status AS chip_status, t.numero_serie,
               COALESCE(cm.franquia_mb_no_mes, p.franquia_mb) AS franquia_mb,
               cm.mb_usado, ? AS competencia
        FROM chip c
        LEFT JOIN plano p ON p.id = c.plano_id
        LEFT JOIN consumo_mensal cm ON cm.chip_id = c.id AND cm.competencia = ?
        LEFT JOIN vinculo v ON v.chip_id = c.id AND v.removido_em IS NULL
        LEFT JOIN terminal t ON t.id = v.terminal_id
        WHERE c.status != 'cancelado'
        ORDER BY cm.mb_usado DESC""", (comp, comp)))
    for r in rows:
        f, u = r["franquia_mb"], r["mb_usado"]
        r["percentual"] = round(u / f * 100, 1) if f and u is not None else None
        if r["chip_status"] == "ativo" and r["numero_serie"] and not u:
            r["alerta"] = "sem_consumo"
        elif r["percentual"] is not None and r["percentual"] >= LIMITE_ALERTA * 100:
            r["alerta"] = "franquia"
        else:
            r["alerta"] = None
    return jsonify(competencia=comp, itens=rows)


@bp.post("/consumo/importar")
@login_obrigatorio
def importar():
    arq = request.files.get("arquivo")
    if not arq or not arq.filename:
        return jsonify(erro="Selecione um arquivo CSV ou XLSX."), 400
    if not arq.filename.lower().endswith((".csv", ".txt", ".xlsx", ".xlsm")):
        return jsonify(erro="Formato não suportado. Use CSV ou XLSX."), 400

    fonte = FonteArquivo(arq.filename, arq.read())
    try:
        registros, erros = fonte.ler()
    except Exception as e:  # noqa: BLE001
        return jsonify(erro=f"Não foi possível ler o arquivo: {e}"), 400

    db = get_db()
    cur = db.execute("INSERT INTO importacao (arquivo, origem, importado_por) VALUES (?,?,?)",
                     (arq.filename, fonte.origem, session["usuario_id"]))
    imp_id, ok = cur.lastrowid, 0
    for r in registros:
        chip = db.execute("""SELECT c.id, p.franquia_mb FROM chip c LEFT JOIN plano p ON p.id = c.plano_id
                             WHERE c.iccid = ?""", (r["iccid"],)).fetchone()
        if not chip:
            erros.append(f"ICCID {r['iccid']} não cadastrado.")
            continue
        db.execute("""
            INSERT INTO consumo_mensal (chip_id, competencia, mb_usado, franquia_mb_no_mes, importacao_id)
            VALUES (?,?,?,?,?)
            ON CONFLICT (chip_id, competencia) DO UPDATE SET
                mb_usado = excluded.mb_usado,
                franquia_mb_no_mes = excluded.franquia_mb_no_mes,
                importacao_id = excluded.importacao_id""",
            (chip["id"], r["competencia"], r["mb_usado"], chip["franquia_mb"], imp_id))
        ok += 1
    db.execute("UPDATE importacao SET linhas_ok = ?, linhas_erro = ?, log_erros = ? WHERE id = ?",
               (ok, len(erros), "\n".join(erros), imp_id))
    registrar(db, "importar", "consumo_mensal", imp_id,
              depois={"arquivo": arq.filename, "linhas_ok": ok, "linhas_erro": len(erros)})
    db.commit()
    return jsonify(linhas_ok=ok, linhas_erro=len(erros), erros=erros[:50])


@bp.get("/importacoes")
@login_obrigatorio
def importacoes():
    return jsonify(linhas(get_db().execute("""
        SELECT i.*, u.nome AS usuario_nome FROM importacao i
        LEFT JOIN usuario u ON u.id = i.importado_por ORDER BY i.id DESC LIMIT 30""")))
