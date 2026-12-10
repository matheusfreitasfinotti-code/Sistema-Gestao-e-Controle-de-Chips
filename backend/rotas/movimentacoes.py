from datetime import datetime

from flask import Blueprint, jsonify, request, session

from auditoria import registrar
from db import get_db, linha, linhas
from fontes_consumo import simular_localizacao_torre
from seguranca import login_obrigatorio
from validacoes import LOCALIZACOES

bp = Blueprint("movimentacoes", __name__)


def agora():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def consultar_torre(db, chip_id, referencia=None):
    """Pede à 'operadora' a última torre que o chip contatou e grava o histórico."""
    loc = simular_localizacao_torre(referencia)  # trocar pela chamada real da API no futuro
    loc["data_hora"] = agora()
    db.execute(
        """INSERT INTO localizacao_chip (chip_id, data_hora, torre, lat, lng, precisao_m, origem)
           VALUES (?, ?, ?, ?, ?, ?, 'simulado')""",
        (chip_id, loc["data_hora"], loc["torre"], loc["lat"], loc["lng"], loc["precisao_m"]))
    return loc


@bp.post("/chips/<int:cid>/localizar")
@login_obrigatorio
def localizar_chip(cid):
    db = get_db()
    c = db.execute("SELECT * FROM chip WHERE id = ?", (cid,)).fetchone()
    if not c:
        return jsonify(erro="Chip não encontrado."), 404
    if c["status"] != "ativo":
        return jsonify(erro="Somente chips ativos se conectam à rede da operadora."), 409
    loc = consultar_torre(db, cid)
    registrar(db, "localizar", "chip", cid, depois=loc)
    db.commit()
    return jsonify(loc)


@bp.get("/movimentacoes")
@login_obrigatorio
def listar():
    return jsonify(linhas(get_db().execute("""
        SELECT mv.*, t.numero_serie, u.nome AS registrado_por_nome, cl.nome AS cliente_nome
        FROM movimentacao mv JOIN terminal t ON t.id = mv.terminal_id
        LEFT JOIN usuario u ON u.id = mv.registrado_por
        LEFT JOIN cliente cl ON cl.id = mv.cliente_id
        ORDER BY mv.data_hora DESC, mv.id DESC LIMIT 200""")))


@bp.post("/movimentacoes")
@login_obrigatorio
def registrar_movimentacao():
    d = request.get_json() or {}
    db = get_db()
    t = linha(db.execute("SELECT * FROM terminal WHERE id = ?", (d.get("terminal_id"),)).fetchone())
    if not t:
        return jsonify(erro="Terminal não encontrado."), 404
    destino = d.get("destino")
    if destino not in LOCALIZACOES:
        return jsonify(erro="Destino inválido."), 400
    if t["status"] in ("descartado", "extraviado"):
        return jsonify(erro=f"Terminal {t['status']} não pode ser movimentado."), 409
    if destino == "rua" and not d.get("cliente_id") and not (d.get("portador") or "").strip():
        return jsonify(erro="Para ir para a rua, informe o cliente ou o portador."), 400

    lat, lng = d.get("lat") or None, d.get("lng") or None
    torre = None
    # Sem coordenadas digitadas: usa a torre da operadora (se o terminal tem chip ativo)
    if destino == "rua" and (lat is None or lng is None):
        chip = db.execute("""SELECT c.id FROM vinculo v JOIN chip c ON c.id = v.chip_id
                             WHERE v.terminal_id = ? AND v.removido_em IS NULL AND c.status = 'ativo'""",
                          (t["id"],)).fetchone()
        if chip:
            cli = db.execute("SELECT lat, lng FROM cliente WHERE id = ?", (d.get("cliente_id") or 0,)).fetchone()
            ref = (cli["lat"], cli["lng"]) if cli and cli["lat"] is not None else None
            torre = consultar_torre(db, chip["id"], ref)
            lat, lng = torre["lat"], torre["lng"]

    data = (d.get("data_hora") or "").replace("T", " ") or agora()
    if len(data) == 16:
        data += ":00"
    obs = d.get("observacao") or ""
    if torre:
        obs = (obs + " | " if obs else "") + f"Posição pela torre {torre['torre']} (±{torre['precisao_m']} m)"
    cur = db.execute(
        """INSERT INTO movimentacao (terminal_id, destino, data_hora, registrado_por, portador,
                                     cliente_id, endereco, lat, lng, observacao)
           VALUES (?,?,?,?,?,?,?,?,?,?)""",
        (t["id"], destino, data, session["usuario_id"], d.get("portador"),
         d.get("cliente_id") or None, d.get("endereco"), lat, lng, obs))
    # Manutenção: o chip CONTINUA vinculado; só muda a localização do terminal
    db.execute("UPDATE terminal SET localizacao_atual = ?, atualizado_em = ? WHERE id = ?",
               (destino, agora(), t["id"]))
    registrar(db, "movimentar", "terminal", t["id"],
              antes={"localizacao": t["localizacao_atual"]},
              depois={"localizacao": destino, "lat": lat, "lng": lng, "movimentacao_id": cur.lastrowid})
    db.commit()
    return jsonify(id=cur.lastrowid, lat=lat, lng=lng, torre=torre), 201
