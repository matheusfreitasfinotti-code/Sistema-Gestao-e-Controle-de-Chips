"""Conexão com o SQLite e utilitários de banco."""
import sqlite3
from pathlib import Path

from flask import g

PASTA = Path(__file__).resolve().parent
CAMINHO_BANCO = PASTA / "gestao_chips.db"
CAMINHO_SCHEMA = PASTA / "schema.sql"


def conectar(caminho=CAMINHO_BANCO):
    con = sqlite3.connect(caminho)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    return con


def get_db():
    """Uma conexão por requisição (guardada no contexto do Flask)."""
    if "db" not in g:
        g.db = conectar()
    return g.db


def fechar_db(_erro=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def criar_tabelas(con):
    con.executescript(CAMINHO_SCHEMA.read_text(encoding="utf-8"))


def linha(row):
    return dict(row) if row else None


def linhas(rows):
    return [dict(r) for r in rows]
