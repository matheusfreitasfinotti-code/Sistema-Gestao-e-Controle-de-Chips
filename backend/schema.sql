-- =====================================================================
--  Portal de Gestão de Chips IoT e Terminais de Pagamento
--  Banco: SQLite (troca fácil para PostgreSQL)
--  Regra: PIN/PUK dos chips NUNCA são armazenados.
-- =====================================================================
PRAGMA foreign_keys = ON;

-- Usuários do portal ------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuario (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL,
    login       TEXT NOT NULL UNIQUE,
    senha_hash  TEXT NOT NULL,
    perfil      TEXT NOT NULL CHECK (perfil IN ('admin', 'operador')),
    ativo       INTEGER NOT NULL DEFAULT 1
);

-- Empresa cliente que usa os chips (ex.: Xulis) e seus estabelecimentos ---
CREATE TABLE IF NOT EXISTS cliente (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL,
    documento   TEXT,
    telefone    TEXT,
    endereco    TEXT,
    lat         REAL,
    lng         REAL
);

-- Modelos de terminal ------------------------------------------------------
CREATE TABLE IF NOT EXISTS modelo_terminal (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    fabricante  TEXT NOT NULL,
    modelo      TEXT NOT NULL,
    UNIQUE (fabricante, modelo)
);

-- Terminais (maquininhas) --------------------------------------------------
CREATE TABLE IF NOT EXISTS terminal (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    numero_serie       TEXT NOT NULL UNIQUE,
    modelo_id          INTEGER REFERENCES modelo_terminal(id),
    status             TEXT NOT NULL DEFAULT 'ativo'
                       CHECK (status IN ('ativo', 'inativo', 'extraviado', 'descartado')),
    localizacao_atual  TEXT NOT NULL DEFAULT 'estoque'
                       CHECK (localizacao_atual IN ('estoque', 'rua', 'manutencao')),
    observacoes        TEXT,
    criado_em          TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    atualizado_em      TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Planos de dados ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS plano (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    nome        TEXT NOT NULL,
    operadora   TEXT NOT NULL,
    franquia_mb REAL NOT NULL CHECK (franquia_mb > 0)
);

-- Chips IoT (sem PIN/PUK!) -------------------------------------------------
CREATE TABLE IF NOT EXISTS chip (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    iccid            TEXT NOT NULL UNIQUE
                     CHECK (length(iccid) = 20 AND substr(iccid, 1, 2) = '89'),
    msisdn           TEXT UNIQUE,                 -- número da linha (opcional)
    operadora        TEXT NOT NULL DEFAULT 'Vivo Empresas',
    lote             TEXT,
    data_fabricacao  TEXT,                        -- ex.: 2025-03
    plano_id         INTEGER REFERENCES plano(id),
    cliente_id       INTEGER REFERENCES cliente(id),  -- empresa que usa o chip
    status           TEXT NOT NULL DEFAULT 'estoque'
                     CHECK (status IN ('ativo', 'bloqueado', 'cancelado', 'estoque')),
    observacoes      TEXT,
    criado_em        TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Vínculo terminal <-> chip com histórico ----------------------------------
CREATE TABLE IF NOT EXISTS vinculo (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    terminal_id     INTEGER NOT NULL REFERENCES terminal(id),
    chip_id         INTEGER NOT NULL REFERENCES chip(id),
    instalado_em    TEXT NOT NULL,
    instalado_por   INTEGER REFERENCES usuario(id),
    removido_em     TEXT,                         -- NULL = vínculo ativo
    removido_por    INTEGER REFERENCES usuario(id),
    motivo_remocao  TEXT
);
-- Um chip só em UM terminal ativo, e um terminal só com UM chip ativo.
-- Garantido pelo próprio banco (índices únicos parciais).
CREATE UNIQUE INDEX IF NOT EXISTS ux_vinculo_chip_ativo
    ON vinculo(chip_id) WHERE removido_em IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ux_vinculo_terminal_ativo
    ON vinculo(terminal_id) WHERE removido_em IS NULL;

-- Movimentações do terminal (estoque / rua / manutenção) -------------------
CREATE TABLE IF NOT EXISTS movimentacao (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    terminal_id     INTEGER NOT NULL REFERENCES terminal(id),
    destino         TEXT NOT NULL CHECK (destino IN ('estoque', 'rua', 'manutencao')),
    data_hora       TEXT NOT NULL,
    registrado_por  INTEGER REFERENCES usuario(id),
    portador        TEXT,                         -- vendedor / responsável físico
    cliente_id      INTEGER REFERENCES cliente(id),
    endereco        TEXT,
    lat             REAL,
    lng             REAL,
    observacao      TEXT
);

-- Localização do chip informada pela torre (ERB) da operadora --------------
CREATE TABLE IF NOT EXISTS localizacao_chip (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    chip_id     INTEGER NOT NULL REFERENCES chip(id),
    data_hora   TEXT NOT NULL,
    torre       TEXT,                             -- identificação da ERB
    lat         REAL NOT NULL,
    lng         REAL NOT NULL,
    precisao_m  INTEGER,                          -- raio aproximado da célula
    origem      TEXT NOT NULL DEFAULT 'simulado'  -- simulado | api
);

-- Importações de consumo ---------------------------------------------------
CREATE TABLE IF NOT EXISTS importacao (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    arquivo       TEXT,
    origem        TEXT NOT NULL CHECK (origem IN ('csv', 'xlsx', 'api', 'seed')),
    importado_por INTEGER REFERENCES usuario(id),
    data_hora     TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    linhas_ok     INTEGER NOT NULL DEFAULT 0,
    linhas_erro   INTEGER NOT NULL DEFAULT 0,
    log_erros     TEXT
);

-- Consumo mensal por chip --------------------------------------------------
CREATE TABLE IF NOT EXISTS consumo_mensal (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    chip_id            INTEGER NOT NULL REFERENCES chip(id),
    competencia        TEXT NOT NULL,             -- AAAA-MM
    mb_usado           REAL NOT NULL DEFAULT 0,
    franquia_mb_no_mes REAL,                      -- cópia da franquia naquele mês
    importacao_id      INTEGER REFERENCES importacao(id),
    UNIQUE (chip_id, competencia)
);

-- Auditoria: quem alterou o quê --------------------------------------------
CREATE TABLE IF NOT EXISTS log_auditoria (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id    INTEGER REFERENCES usuario(id),
    data_hora     TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    acao          TEXT NOT NULL,
    tabela        TEXT NOT NULL,
    registro_id   INTEGER,
    dados_antes   TEXT,                           -- JSON
    dados_depois  TEXT                            -- JSON
);
