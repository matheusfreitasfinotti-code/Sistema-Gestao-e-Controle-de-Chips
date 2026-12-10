"""Registro de auditoria: quem alterou o quê, com antes/depois."""
import json

from flask import session


def registrar(db, acao, tabela, registro_id=None, antes=None, depois=None, usuario_id=None):
    db.execute(
        """INSERT INTO log_auditoria (usuario_id, acao, tabela, registro_id, dados_antes, dados_depois)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (
            usuario_id if usuario_id is not None else session.get("usuario_id"),
            acao,
            tabela,
            registro_id,
            json.dumps(antes, ensure_ascii=False, default=str) if antes is not None else None,
            json.dumps(depois, ensure_ascii=False, default=str) if depois is not None else None,
        ),
    )
