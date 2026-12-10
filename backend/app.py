"""
Portal de Gestão de Chips IoT e Terminais de Pagamento
Execute:  python app.py   ->   http://127.0.0.1:5000
"""
import os
import sqlite3
from pathlib import Path

from flask import Flask, jsonify, redirect, send_from_directory, session

import db
from rotas.auth import bp as bp_auth
from rotas.chips import bp as bp_chips
from rotas.consumo import bp as bp_consumo
from rotas.movimentacoes import bp as bp_mov
from rotas.painel import bp as bp_painel
from rotas.terminais import bp as bp_terminais
from rotas.vinculos import bp as bp_vinculos

PASTA_FRONT = Path(__file__).resolve().parent.parent / "frontend"


def criar_app():
    app = Flask(__name__, static_folder=str(PASTA_FRONT), static_url_path="/static")
    app.secret_key = os.environ.get("SECRET_KEY", "troque-esta-chave-em-producao")
    app.config["MAX_CONTENT_LENGTH"] = 5 * 1024 * 1024  # upload até 5 MB
    app.json.ensure_ascii = False
    app.teardown_appcontext(db.fechar_db)

    for bp in (bp_auth, bp_terminais, bp_chips, bp_vinculos, bp_mov, bp_consumo, bp_painel):
        app.register_blueprint(bp, url_prefix="/api")

    @app.get("/")
    def pagina_login():
        if session.get("usuario_id"):
            return redirect("/app")
        return send_from_directory(PASTA_FRONT, "login.html")

    @app.get("/app")
    def pagina_app():
        if not session.get("usuario_id"):
            return redirect("/")
        return send_from_directory(PASTA_FRONT, "app.html")

    @app.errorhandler(sqlite3.IntegrityError)
    def erro_integridade(e):
        msg = str(e)
        if "ux_vinculo_chip_ativo" in msg or "vinculo.chip_id" in msg:
            msg = "Este chip já está vinculado a outro terminal."
        elif "ux_vinculo_terminal_ativo" in msg or "vinculo.terminal_id" in msg:
            msg = "Este terminal já possui um chip vinculado."
        elif "UNIQUE" in msg:
            msg = "Já existe um registro com esse valor (campo único)."
        return jsonify(erro=msg), 409

    return app


if __name__ == "__main__":
    if not db.CAMINHO_BANCO.exists():
        from seed import popular
        popular()
    criar_app().run(debug=True, port=5000)
