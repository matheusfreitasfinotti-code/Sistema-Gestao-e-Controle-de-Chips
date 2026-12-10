from flask import Blueprint, jsonify, request

from auditoria import registrar
from db import get_db, linha, linhas
from seguranca import login_obrigatorio, somente_admin
from validacoes import STATUS_TERMINAL

bp = Blueprint("terminais", __name__)

SQL_LISTA = """
SELECT t.*, m.fabricante, m.modelo,
       c.id AS chip_id, c.iccid, c.status AS chip_status, v.instalado_em
FROM terminal t
LEFT JOIN modelo_terminal m ON m.id = t.modelo_id
LEFT JOIN vinculo v ON v.terminal_id = t.id AND v.removido_em IS NULL
LEFT JOIN chip c ON c.id = v.chip_id
"""


def _buscar(db, tid):
    return linha(db.execute(SQL_LISTA + " WHERE t.id = ?", (tid,)).fetchone())


def _validar(d, parcial=False):
    if not parcial and not (d.get("numero_serie") or "").strip():
        return "Informe o número de série."
    if d.get("status") and d["status"] not in STATUS_TERMINAL:
        return "Status inválido."
    return None


@bp.get("/modelos")
@login_obrigatorio
def modelos():
    return jsonify(linhas(get_db().execute("SELECT * FROM modelo_terminal ORDER BY fabricante, modelo")))


@bp.post("/modelos")
@login_obrigatorio
def criar_modelo():
    d = request.get_json() or {}
    if not d.get("fabricante") or not d.get("modelo"):
        return jsonify(erro="Informe fabricante e modelo."), 400
    db = get_db()
    cur = db.execute("INSERT INTO modelo_terminal (fabricante, modelo) VALUES (?, ?)",
                     (d["fabricante"].strip(), d["modelo"].strip()))
    registrar(db, "criar", "modelo_terminal", cur.lastrowid, depois=d)
    db.commit()
    return jsonify(id=cur.lastrowid), 201


@bp.get("/terminais")
@login_obrigatorio
def listar():
    filtros, params = [], []
    if q := request.args.get("q"):
        filtros.append("(t.numero_serie LIKE ? OR c.iccid LIKE ?)")
        params += [f"%{q}%", f"%{q}%"]
    if s := request.args.get("status"):
        filtros.append("t.status = ?"); params.append(s)
    if loc := request.args.get("localizacao"):
        filtros.append("t.localizacao_atual = ?"); params.append(loc)
    if request.args.get("sem_chip") == "1":
        filtros.append("c.id IS NULL")
    sql = SQL_LISTA + (" WHERE " + " AND ".join(filtros) if filtros else "") + " ORDER BY t.numero_serie"
    return jsonify(linhas(get_db().execute(sql, params)))


@bp.get("/terminais/<int:tid>")
@login_obrigatorio
def detalhe(tid):
    db = get_db()
    t = _buscar(db, tid)
    if not t:
        return jsonify(erro="Terminal não encontrado."), 404
    t["vinculos"] = linhas(db.execute("""
        SELECT v.*, c.iccid, ui.nome AS instalado_por_nome, ur.nome AS removido_por_nome
        FROM vinculo v JOIN chip c ON c.id = v.chip_id
        LEFT JOIN usuario ui ON ui.id = v.instalado_por
        LEFT JOIN usuario ur ON ur.id = v.removido_por
        WHERE v.terminal_id = ? ORDER BY v.instalado_em DESC""", (tid,)))
    t["movimentacoes"] = linhas(db.execute("""
        SELECT mv.*, u.nome AS registrado_por_nome, cl.nome AS cliente_nome
        FROM movimentacao mv LEFT JOIN usuario u ON u.id = mv.registrado_por
        LEFT JOIN cliente cl ON cl.id = mv.cliente_id
        WHERE mv.terminal_id = ? ORDER BY mv.data_hora DESC""", (tid,)))
    return jsonify(t)


@bp.post("/terminais")
@login_obrigatorio
def criar():
    d = request.get_json() or {}
    if erro := _validar(d):
        return jsonify(erro=erro), 400
    db = get_db()
    cur = db.execute(
        """INSERT INTO terminal (numero_serie, modelo_id, status, observacoes)
           VALUES (?, ?, ?, ?)""",
        (d["numero_serie"].strip().upper(), d.get("modelo_id") or None,
         d.get("status") or "ativo", d.get("observacoes")),
    )
    novo = _buscar(db, cur.lastrowid)
    registrar(db, "criar", "terminal", cur.lastrowid, depois=novo)
    db.commit()
    return jsonify(novo), 201


@bp.put("/terminais/<int:tid>")
@login_obrigatorio
def editar(tid):
    d = request.get_json() or {}
    if erro := _validar(d, parcial=True):
        return jsonify(erro=erro), 400
    db = get_db()
    antes = _buscar(db, tid)
    if not antes:
        return jsonify(erro="Terminal não encontrado."), 404
    if d.get("status") in ("descartado", "extraviado") and antes["chip_id"]:
        return jsonify(erro="Desvincule o chip antes de marcar o terminal como descartado/extraviado."), 409
    db.execute(
        """UPDATE terminal SET numero_serie = ?, modelo_id = ?, status = ?, observacoes = ?,
           atualizado_em = datetime('now','localtime') WHERE id = ?""",
        ((d.get("numero_serie") or antes["numero_serie"]).strip().upper(),
         d.get("modelo_id", antes["modelo_id"]) or None,
         d.get("status") or antes["status"],
         d.get("observacoes", antes["observacoes"]), tid),
    )
    depois = _buscar(db, tid)
    registrar(db, "editar", "terminal", tid, antes, depois)
    db.commit()
    return jsonify(depois)


@bp.delete("/terminais/<int:tid>")
@somente_admin
def excluir(tid):
    db = get_db()
    antes = _buscar(db, tid)
    if not antes:
        return jsonify(erro="Terminal não encontrado."), 404
    if db.execute("SELECT 1 FROM vinculo WHERE terminal_id = ?", (tid,)).fetchone():
        return jsonify(erro="Terminal com histórico de vínculos não pode ser excluído. Use o status 'descartado'."), 409
    db.execute("DELETE FROM movimentacao WHERE terminal_id = ?", (tid,))
    db.execute("DELETE FROM terminal WHERE id = ?", (tid,))
    registrar(db, "excluir", "terminal", tid, antes=antes)
    db.commit()
    return jsonify(ok=True)
