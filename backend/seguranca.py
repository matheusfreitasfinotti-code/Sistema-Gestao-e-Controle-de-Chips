"""Decorators de login e perfil."""
from functools import wraps

from flask import jsonify, session


def login_obrigatorio(f):
    @wraps(f)
    def interno(*args, **kwargs):
        if not session.get("usuario_id"):
            return jsonify(erro="Sessão expirada. Faça login novamente."), 401
        return f(*args, **kwargs)
    return interno


def somente_admin(f):
    @wraps(f)
    @login_obrigatorio
    def interno(*args, **kwargs):
        if session.get("perfil") != "admin":
            return jsonify(erro="Ação permitida apenas para administradores."), 403
        return f(*args, **kwargs)
    return interno


def eh_admin():
    return session.get("perfil") == "admin"
