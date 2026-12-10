from flask import Blueprint, jsonify, request

from auditoria import registrar
from db import get_db, linha, linhas
from seguranca import eh_admin, login_obrigatorio, somente_admin
from validacoes import STATUS_CHIP, contem_campo_proibido, validar_iccid

bp = Blueprint("chips", __name__)

SQL_LISTA = """
SELECT c.*, p.nome AS plano_nome, p.franquia_mb, cl.nome AS cliente_nome,
       t.id AS terminal_id, t.numero_serie, t.localizacao_atual,
       cm.competencia AS ult_competencia, cm.mb_usado AS ult_mb_usado,
       loc.torre, loc.lat, loc.lng, loc.precisao_m, loc.data_hora AS loc_data_hora
FROM chip c
LEFT JOIN plano p ON p.id = c.plano_id
LEFT JOIN cliente cl ON cl.id = c.cliente_id
LEFT JOIN vinculo v ON v.chip_id = c.id AND v.removido_em IS NULL
LEFT JOIN terminal t ON t.id = v.terminal_id
LEFT JOIN consumo_mensal cm ON cm.id = (
    SELECT id FROM consumo_mensal WHERE chip_id = c.id ORDER BY competencia DESC LIMIT 1)
LEFT JOIN localizacao_chip loc ON loc.id = (
    SELECT id FROM localizacao_chip WHERE chip_id = c.id ORDER BY data_hora DESC, id DESC LIMIT 1)
"""


def _buscar(db, cid):
    return linha(db.execute(SQL_LISTA + " WHERE c.id = ?", (cid,)).fetchone())


@bp.get("/planos")
@login_obrigatorio
def planos():
    return jsonify(linhas(get_db().execute("SELECT * FROM plano ORDER BY franquia_mb")))


@bp.get("/clientes")
@login_obrigatorio
def clientes():
    return jsonify(linhas(get_db().execute("SELECT * FROM cliente ORDER BY nome")))


@bp.post("/clientes")
@login_obrigatorio
def criar_cliente():
    d = request.get_json() or {}
    if not (d.get("nome") or "").strip():
        return jsonify(erro="Informe o nome do cliente."), 400
    db = get_db()
    cur = db.execute(
        "INSERT INTO cliente (nome, documento, telefone, endereco, lat, lng) VALUES (?,?,?,?,?,?)",
        (d["nome"].strip(), d.get("documento"), d.get("telefone"), d.get("endereco"),
         d.get("lat") or None, d.get("lng") or None))
    registrar(db, "criar", "cliente", cur.lastrowid, depois=d)
    db.commit()
    return jsonify(id=cur.lastrowid), 201


@bp.get("/chips")
@login_obrigatorio
def listar():
    filtros, params = [], []
    if q := request.args.get("q"):
        filtros.append("(c.iccid LIKE ? OR c.msisdn LIKE ? OR t.numero_serie LIKE ?)")
        params += [f"%{q}%"] * 3
    if s := request.args.get("status"):
        filtros.append("c.status = ?"); params.append(s)
    if request.args.get("livres") == "1":
        filtros.append("t.id IS NULL AND c.status NOT IN ('cancelado','bloqueado')")
    sql = SQL_LISTA + (" WHERE " + " AND ".join(filtros) if filtros else "") + " ORDER BY c.iccid"
    return jsonify(linhas(get_db().execute(sql, params)))


@bp.get("/chips/<int:cid>")
@login_obrigatorio
def detalhe(cid):
    db = get_db()
    c = _buscar(db, cid)
    if not c:
        return jsonify(erro="Chip não encontrado."), 404
    c["vinculos"] = linhas(db.execute("""
        SELECT v.*, t.numero_serie, ui.nome AS instalado_por_nome, ur.nome AS removido_por_nome
        FROM vinculo v JOIN terminal t ON t.id = v.terminal_id
        LEFT JOIN usuario ui ON ui.id = v.instalado_por
        LEFT JOIN usuario ur ON ur.id = v.removido_por
        WHERE v.chip_id = ? ORDER BY v.instalado_em DESC""", (cid,)))
    c["consumo"] = linhas(db.execute(
        "SELECT * FROM consumo_mensal WHERE chip_id = ? ORDER BY competencia", (cid,)))
    c["localizacoes"] = linhas(db.execute(
        "SELECT * FROM localizacao_chip WHERE chip_id = ? ORDER BY data_hora DESC LIMIT 10", (cid,)))
    return jsonify(c)


def _dados_chip(d, atual=None):
    atual = atual or {}
    iccid, erro = validar_iccid(d.get("iccid", atual.get("iccid")))
    if erro:
        return None, erro
    status = d.get("status") or atual.get("status") or "estoque"
    if status not in STATUS_CHIP:
        return None, "Status inválido."
    msisdn = "".join(ch for ch in str(d.get("msisdn", atual.get("msisdn")) or "") if ch.isdigit()) or None
    return {
        "iccid": iccid,
        "msisdn": msisdn,
        "operadora": d.get("operadora") or atual.get("operadora") or "Vivo Empresas",
        "lote": d.get("lote", atual.get("lote")),
        "data_fabricacao": d.get("data_fabricacao", atual.get("data_fabricacao")),
        "plano_id": d.get("plano_id", atual.get("plano_id")) or None,
        "cliente_id": d.get("cliente_id", atual.get("cliente_id")) or None,
        "status": status,
        "observacoes": d.get("observacoes", atual.get("observacoes")),
    }, None


@bp.post("/chips")
@login_obrigatorio
def criar():
    d = request.get_json() or {}
    if contem_campo_proibido(d):
        return jsonify(erro="PIN/PUK não devem ser enviados nem armazenados."), 400
    dados, erro = _dados_chip(d)
    if erro:
        return jsonify(erro=erro), 400
    if dados["status"] == "cancelado" and not eh_admin():
        return jsonify(erro="Apenas administradores podem cancelar chips."), 403
    db = get_db()
    cur = db.execute(
        f"INSERT INTO chip ({', '.join(dados)}) VALUES ({', '.join('?' * len(dados))})",
        list(dados.values()))
    novo = _buscar(db, cur.lastrowid)
    registrar(db, "criar", "chip", cur.lastrowid, depois=dados)
    db.commit()
    return jsonify(novo), 201


@bp.put("/chips/<int:cid>")
@login_obrigatorio
def editar(cid):
    d = request.get_json() or {}
    if contem_campo_proibido(d):
        return jsonify(erro="PIN/PUK não devem ser enviados nem armazenados."), 400
    db = get_db()
    antes = _buscar(db, cid)
    if not antes:
        return jsonify(erro="Chip não encontrado."), 404
    dados, erro = _dados_chip(d, antes)
    if erro:
        return jsonify(erro=erro), 400
    if dados["status"] == "cancelado" and antes["status"] != "cancelado":
        if not eh_admin():
            return jsonify(erro="Apenas administradores podem cancelar chips."), 403
        if antes["terminal_id"]:
            return jsonify(erro="Desvincule o chip do terminal antes de cancelá-lo."), 409
    db.execute(f"UPDATE chip SET {', '.join(k + ' = ?' for k in dados)} WHERE id = ?",
               [*dados.values(), cid])
    depois = _buscar(db, cid)
    registrar(db, "editar", "chip", cid,
              {k: antes.get(k) for k in dados}, {k: depois.get(k) for k in dados})
    db.commit()
    return jsonify(depois)


@bp.delete("/chips/<int:cid>")
@somente_admin
def excluir(cid):
    db = get_db()
    antes = _buscar(db, cid)
    if not antes:
        return jsonify(erro="Chip não encontrado."), 404
    if db.execute("SELECT 1 FROM vinculo WHERE chip_id = ?", (cid,)).fetchone():
        return jsonify(erro="Chip com histórico de vínculos não pode ser excluído. Use o status 'cancelado'."), 409
    for tabela in ("consumo_mensal", "localizacao_chip"):
        db.execute(f"DELETE FROM {tabela} WHERE chip_id = ?", (cid,))
    db.execute("DELETE FROM chip WHERE id = ?", (cid,))
    registrar(db, "excluir", "chip", cid, antes=antes)
    db.commit()
    return jsonify(ok=True)
