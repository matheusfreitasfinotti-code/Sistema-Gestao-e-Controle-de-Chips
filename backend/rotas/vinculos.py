from datetime import datetime

from flask import Blueprint, jsonify, request, session

from auditoria import registrar
from db import get_db, linha, linhas
from seguranca import login_obrigatorio

bp = Blueprint("vinculos", __name__)


def agora():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


SQL = """
SELECT v.*, t.numero_serie, c.iccid, ui.nome AS instalado_por_nome, ur.nome AS removido_por_nome
FROM vinculo v
JOIN terminal t ON t.id = v.terminal_id
JOIN chip c ON c.id = v.chip_id
LEFT JOIN usuario ui ON ui.id = v.instalado_por
LEFT JOIN usuario ur ON ur.id = v.removido_por
"""


@bp.get("/vinculos")
@login_obrigatorio
def listar():
    ativos = request.args.get("ativos")
    where = " WHERE v.removido_em IS NULL" if ativos == "1" else ""
    return jsonify(linhas(get_db().execute(
        SQL + where + " ORDER BY COALESCE(v.removido_em, v.instalado_em) DESC LIMIT 200")))


@bp.post("/vinculos")
@login_obrigatorio
def vincular():
    d = request.get_json() or {}
    db = get_db()
    t = linha(db.execute("SELECT * FROM terminal WHERE id = ?", (d.get("terminal_id"),)).fetchone())
    c = linha(db.execute("SELECT * FROM chip WHERE id = ?", (d.get("chip_id"),)).fetchone())
    if not t or not c:
        return jsonify(erro="Selecione um terminal e um chip válidos."), 400

    # Regras de negócio (o banco também garante via índice único parcial)
    if t["status"] != "ativo":
        return jsonify(erro=f"O terminal está com status '{t['status']}'. Só terminais ativos recebem chip."), 409
    if c["status"] in ("cancelado", "bloqueado"):
        return jsonify(erro=f"O chip está '{c['status']}' e não pode ser vinculado."), 409
    em_uso = db.execute("""SELECT t.numero_serie FROM vinculo v JOIN terminal t ON t.id = v.terminal_id
                           WHERE v.chip_id = ? AND v.removido_em IS NULL""", (c["id"],)).fetchone()
    if em_uso:
        return jsonify(erro=f"Este chip já está no terminal {em_uso['numero_serie']}. Desvincule primeiro."), 409
    ocupado = db.execute("""SELECT c.iccid FROM vinculo v JOIN chip c ON c.id = v.chip_id
                            WHERE v.terminal_id = ? AND v.removido_em IS NULL""", (t["id"],)).fetchone()
    if ocupado:
        return jsonify(erro=f"Este terminal já usa o chip {ocupado['iccid']}. Desvincule primeiro."), 409

    data = (d.get("instalado_em") or "").replace("T", " ") or agora()
    if len(data) == 16:
        data += ":00"
    cur = db.execute(
        "INSERT INTO vinculo (terminal_id, chip_id, instalado_em, instalado_por) VALUES (?,?,?,?)",
        (t["id"], c["id"], data, session["usuario_id"]))
    if c["status"] == "estoque":  # chip instalado passa a ativo
        db.execute("UPDATE chip SET status = 'ativo' WHERE id = ?", (c["id"],))
    novo = linha(db.execute(SQL + " WHERE v.id = ?", (cur.lastrowid,)).fetchone())
    registrar(db, "vincular", "vinculo", cur.lastrowid,
              depois={"terminal": t["numero_serie"], "iccid": c["iccid"], "instalado_em": data})
    db.commit()
    return jsonify(novo), 201


@bp.post("/vinculos/<int:vid>/remover")
@login_obrigatorio
def desvincular(vid):
    d = request.get_json() or {}
    db = get_db()
    v = linha(db.execute(SQL + " WHERE v.id = ?", (vid,)).fetchone())
    if not v:
        return jsonify(erro="Vínculo não encontrado."), 404
    if v["removido_em"]:
        return jsonify(erro="Este vínculo já foi encerrado."), 409
    motivo = (d.get("motivo") or "").strip()
    if not motivo:
        return jsonify(erro="Informe o motivo da remoção."), 400
    data = agora()
    db.execute("UPDATE vinculo SET removido_em = ?, removido_por = ?, motivo_remocao = ? WHERE id = ?",
               (data, session["usuario_id"], motivo, vid))
    registrar(db, "desvincular", "vinculo", vid,
              antes={"terminal": v["numero_serie"], "iccid": v["iccid"]},
              depois={"removido_em": data, "motivo": motivo})
    db.commit()
    return jsonify(ok=True)
