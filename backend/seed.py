"""
Cria o banco e popula com dados de demonstração.
- Os 3 chips são reais (ICCID, lote e fabricação do cartão Vivo Empresas).
- Terminais, clientes, consumo e torres são FICTÍCIOS.
- PIN/PUK não são armazenados.

Uso:  python seed.py      (apaga e recria o banco)
"""
from werkzeug.security import generate_password_hash

import db


def popular():
    if db.CAMINHO_BANCO.exists():
        db.CAMINHO_BANCO.unlink()
    con = db.conectar()
    db.criar_tabelas(con)
    ex = con.execute

    # Usuários
    ex("INSERT INTO usuario (nome, login, senha_hash, perfil) VALUES (?,?,?,?)",
       ("Administrador", "admin", generate_password_hash("admin123"), "admin"))
    ex("INSERT INTO usuario (nome, login, senha_hash, perfil) VALUES (?,?,?,?)",
       ("Operador Demo", "operador", generate_password_hash("operador123"), "operador"))
    ADMIN, OPER = 1, 2

    # Planos (fictícios)
    for nome, mb in (("IoT Pagamentos 20 MB", 20), ("IoT Pagamentos 50 MB", 50), ("IoT Pagamentos 100 MB", 100)):
        ex("INSERT INTO plano (nome, operadora, franquia_mb) VALUES (?, 'Vivo Empresas', ?)", (nome, mb))
    PLANO_50 = 2

    # Clientes (fictícios) — a Xulis é a contratante dos chips
    clientes = [
        ("Xulis Tecnologia (contratante)", "00.000.000/0001-00", "(27) 3000-0000", "Vitória - ES", -20.3155, -40.3128),
        ("Auto Posto Camburi", None, "(27) 3111-1111", "Av. Dante Michelini, Jardim Camburi - Vitória/ES", -20.2640, -40.2680),
        ("Padaria Pão da Praia", None, "(27) 3222-2222", "Praia do Canto - Vitória/ES", -20.2960, -40.2930),
        ("Farmácia Costa Azul", None, "(27) 3333-3333", "Praia da Costa - Vila Velha/ES", -20.3360, -40.2865),
    ]
    ex_many = con.executemany
    ex_many("INSERT INTO cliente (nome, documento, telefone, endereco, lat, lng) VALUES (?,?,?,?,?,?)", clientes)
    XULIS, POSTO, PADARIA = 1, 2, 3

    # Modelos de terminal
    ex_many("INSERT INTO modelo_terminal (fabricante, modelo) VALUES (?, ?)",
            [("PAX", "D195"), ("Ingenico", "Move/5000"), ("Gertec", "GPOS720")])

    # Chips REAIS do cartão (sem PIN/PUK)
    chips = ["89551082157046694399", "89551082157046694423", "89551082157046694431"]
    for iccid in chips:
        ex("""INSERT INTO chip (iccid, operadora, lote, data_fabricacao, plano_id, cliente_id, status, observacoes)
              VALUES (?, 'Vivo Empresas', '262091', '2025-03', ?, ?, ?, 'Vivo Kite IoT · HLR 82')""",
           (iccid, PLANO_50, XULIS, "estoque"))
    C1, C2, C3 = 1, 2, 3
    ex("UPDATE chip SET status = 'ativo' WHERE id IN (1, 2)")

    # Terminais (fictícios)
    terminais = [
        ("1850-D195-00731", 1, "ativo", "rua", "Terminal do posto, uso intenso"),
        ("MV5-22A0458", 2, "ativo", "rua", None),
        ("GP720-110293", 3, "ativo", "manutencao", "Tela com toque falhando"),
        ("1850-D195-00988", 1, "ativo", "estoque", "Pronto para instalação"),
    ]
    ex_many("""INSERT INTO terminal (numero_serie, modelo_id, status, localizacao_atual, observacoes)
               VALUES (?,?,?,?,?)""", terminais)
    T1, T2, T3, T4 = 1, 2, 3, 4

    # Histórico de vínculos (chip 2 já trocou de terminal)
    ex_many("""INSERT INTO vinculo (terminal_id, chip_id, instalado_em, instalado_por, removido_em, removido_por, motivo_remocao)
               VALUES (?,?,?,?,?,?,?)""", [
        (T4, C2, "2026-06-03 09:10:00", ADMIN, "2026-08-14 16:40:00", OPER, "Troca de terminal: D195 voltou para o estoque"),
        (T1, C1, "2026-06-03 09:25:00", ADMIN, None, None, None),
        (T2, C2, "2026-08-14 16:55:00", OPER, None, None, None),
    ])

    # Movimentações
    ex_many("""INSERT INTO movimentacao (terminal_id, destino, data_hora, registrado_por, portador, cliente_id, endereco, lat, lng, observacao)
               VALUES (?,?,?,?,?,?,?,?,?,?)""", [
        (T1, "estoque", "2026-06-01 08:00:00", ADMIN, None, None, "Depósito", None, None, "Entrada no estoque"),
        (T1, "rua", "2026-06-03 10:00:00", ADMIN, "Carlos (vendedor)", POSTO, clientes[1][3], -20.2640, -40.2680, None),
        (T2, "estoque", "2026-08-10 08:00:00", OPER, None, None, "Depósito", None, None, "Entrada no estoque"),
        (T2, "rua", "2026-08-15 11:30:00", OPER, "Marina (vendedora)", PADARIA, clientes[2][3], -20.2960, -40.2930, None),
        (T3, "rua", "2026-07-01 09:00:00", ADMIN, "Carlos (vendedor)", None, "Feira de Jardim da Penha", None, None, None),
        (T3, "manutencao", "2026-11-20 14:00:00", OPER, "Assistência técnica Gertec", None, None, None, None, "Tela com toque falhando"),
        (T4, "estoque", "2026-08-14 17:00:00", OPER, None, None, "Depósito", None, None, "Retorno após troca"),
    ])

    # Localização pelas torres (fictício)
    ex_many("""INSERT INTO localizacao_chip (chip_id, data_hora, torre, lat, lng, precisao_m, origem)
               VALUES (?,?,?,?,?,?, 'simulado')""", [
        (C1, "2026-12-10 08:12:00", "ERB-VIX-022 Jardim Camburi", -20.2632, -40.2691, 500),
        (C2, "2026-11-02 18:47:00", "ERB-VIX-014 Praia do Canto", -20.2971, -40.2918, 300),
    ])

    # Consumo mensal (fictício) — franquia 50 MB
    cur = ex("INSERT INTO importacao (arquivo, origem, importado_por, linhas_ok) VALUES ('carga inicial', 'seed', 1, 12)")
    imp = cur.lastrowid
    consumo = {
        C1: [("2026-06", 28.4), ("2026-07", 33.9), ("2026-08", 36.2), ("2026-09", 38.7), ("2026-10", 41.0), ("2026-11", 43.6)],
        C2: [("2026-06", 9.8), ("2026-07", 11.2), ("2026-08", 14.5), ("2026-09", 21.3), ("2026-10", 18.9), ("2026-11", 0.0)],
    }
    for chip_id, meses in consumo.items():
        for comp, mb in meses:
            ex("""INSERT INTO consumo_mensal (chip_id, competencia, mb_usado, franquia_mb_no_mes, importacao_id)
                  VALUES (?,?,?,50,?)""", (chip_id, comp, mb, imp))

    con.commit()
    con.close()
    print(f"Banco criado em {db.CAMINHO_BANCO}")
    print("Logins:  admin / admin123   |   operador / operador123")


if __name__ == "__main__":
    popular()
