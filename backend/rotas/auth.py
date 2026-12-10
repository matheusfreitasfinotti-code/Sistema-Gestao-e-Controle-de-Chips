from flask import Blueprint, jsonify, request, session
from werkzeug.security import check_password_hash

from auditoria import registrar
from db import get_db

bp = Blueprint("auth", __name__)


@bp.post("/login")
def login():
    dados = request.get_json(silent=True) or {}
    db = get_db()
    u = db.execute(
        "SELECT * FROM usuario WHERE login = ? AND ativo = 1", ((dados.get("login") or "").strip(),)
    ).fetchone()
    if not u or not check_password_hash(u["senha_hash"], dados.get("senha") or ""):
        return jsonify(erro="Usuário ou senha inválidos."), 401
    session.clear()
    session.update(usuario_id=u["id"], nome=u["nome"], perfil=u["perfil"])
    registrar(db, "login", "usuario", u["id"], usuario_id=u["id"])
    db.commit()
    return jsonify(nome=u["nome"], perfil=u["perfil"])


@bp.post("/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


@bp.get("/me")
def me():
    if not session.get("usuario_id"):
        return jsonify(erro="não autenticado"), 401
    return jsonify(id=session["usuario_id"], nome=session["nome"], perfil=session["perfil"])
