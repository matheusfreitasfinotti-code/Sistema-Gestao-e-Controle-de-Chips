# Portal IoT Chips — Gestão de chips e terminais de pagamento

Portal web para a empresa que **fornece e gerencia os chips IoT** (Vivo Empresas / Vivo Kite)
usados nas maquininhas de um cliente — na demonstração, a **Xulis**.

- **Backend:** Python 3 + Flask + SQLite (sem instalar banco)
- **Frontend:** HTML, CSS e JavaScript puros (sem framework)
- **Mapa:** Leaflet + OpenStreetMap (precisa de internet)

> Os 3 chips do banco de teste são reais (ICCID, lote 262091, fabricação 03/2025).
> Terminais, clientes, consumo e torres são **fictícios**. **PIN e PUK não são armazenados.**

---

## Como rodar (VS Code)

1. Abra a pasta `gestao-chips` no VS Code.
2. Abra o terminal (**Terminal → Novo terminal**) e instale as dependências:

   ```bash
   # Mac / Linux
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt

   # Windows
   python -m venv .venv
   .venv\Scripts\activate
   pip install -r requirements.txt
   ```

3. Rode o servidor:

   ```bash
   cd backend
   python app.py
   ```

   Na primeira execução o banco `gestao_chips.db` é criado com os dados de demonstração.

4. Acesse **http://127.0.0.1:5000**

| Usuário   | Senha        | Perfil   |
|-----------|--------------|----------|
| admin     | admin123     | admin    |
| operador  | operador123  | operador |

**Zerar os dados** (por exemplo, antes da apresentação): pare o servidor e rode `python seed.py` dentro de `backend/`.

> No Mac, se a porta 5000 estiver ocupada (AirPlay Receiver), troque `port=5000` por `port=5001` no final de `app.py`.

---

## Estrutura de pastas

```
gestao-chips/
├── README.md
├── requirements.txt
├── dados_exemplo/
│   └── consumo_dezembro_2026.csv     # arquivo para testar a importação
├── backend/
│   ├── app.py                        # inicia o Flask e serve o frontend
│   ├── schema.sql                    # modelo do banco (tabelas e regras)
│   ├── seed.py                       # cria o banco + dados de demonstração
│   ├── db.py                         # conexão SQLite
│   ├── validacoes.py                 # ICCID (20 dígitos, 89, Luhn), status, bloqueio PIN/PUK
│   ├── auditoria.py                  # log de quem alterou o quê
│   ├── seguranca.py                  # login obrigatório / somente admin
│   ├── fontes_consumo.py             # leitura CSV/XLSX, ponto de extensão p/ API, simulador de torre
│   └── rotas/
│       ├── auth.py                   # login, logout, usuário atual
│       ├── terminais.py              # CRUD de terminais e modelos
│       ├── chips.py                  # CRUD de chips, planos, clientes
│       ├── vinculos.py               # vincular / desvincular com histórico
│       ├── movimentacoes.py          # estoque / rua / manutenção + localização por torre
│       ├── consumo.py                # importação e consumo mensal
│       └── painel.py                 # dashboard, alertas, mapa, busca, auditoria
└── frontend/
    ├── login.html                    # tela inicial de login
    ├── app.html                      # interface principal
    ├── css/style.css
    └── js/
        ├── api.js                    # chamadas ao backend
        ├── ui.js                     # modal, painel lateral, avisos, formatação
        ├── app.js                    # menu, navegação e busca rápida
        └── telas/
            ├── painel.js  terminais.js  chips.js  vinculos.js
            └── movimentacoes.js  consumo.js  mapa.js  auditoria.js
```

---

## Modelo de dados

```
usuario ─────────────┐ (registrado_por, instalado_por, removido_por, importado_por)
                     │
modelo_terminal 1──N terminal 1──N vinculo N──1 chip N──1 plano
                          │                      │  └──N──1 cliente (contratante)
                          1                      ├──1──N consumo_mensal N──1 importacao
                          N                      └──1──N localizacao_chip (torre)
                     movimentacao N──1 cliente
log_auditoria N──1 usuario
```

| Tabela | Para que serve | Campos principais |
|---|---|---|
| `usuario` | Login e perfil | login (único), senha_hash, perfil (`admin`/`operador`) |
| `cliente` | Contratante (Xulis) e estabelecimentos | nome, documento, endereço, lat/lng |
| `modelo_terminal` | Fabricante + modelo | fabricante, modelo (par único) |
| `terminal` | Maquininha | **numero_serie (único)**, status (`ativo`, `inativo`, `extraviado`, `descartado`), localizacao_atual (`estoque`, `rua`, `manutencao`) |
| `plano` | Franquia de dados | nome, franquia_mb |
| `chip` | Chip IoT (**sem PIN/PUK**) | **iccid (único, 20 dígitos, começa com 89)**, msisdn, lote, fabricação, plano, status (`ativo`, `bloqueado`, `cancelado`, `estoque`) |
| `vinculo` | Histórico terminal ↔ chip | instalado_em/por, removido_em/por, motivo |
| `movimentacao` | Histórico de localização do terminal | destino, data, responsável, portador, cliente, endereço, lat/lng |
| `localizacao_chip` | Torre (ERB) que o chip contatou | torre, lat/lng, precisão (m), origem (`simulado`/`api`) |
| `importacao` | Cada arquivo importado | arquivo, origem, linhas ok/erro, log |
| `consumo_mensal` | Uso de dados por mês | chip, competência (AAAA-MM), mb_usado, franquia do mês — único por (chip, mês) |
| `log_auditoria` | Quem alterou o quê | usuário, ação, tabela, registro, antes/depois (JSON) |

### Regras de negócio

- **1 chip ↔ 1 terminal ativo**: garantido no código **e no banco** por dois índices únicos parciais
  (`UNIQUE(chip_id) WHERE removido_em IS NULL` e o mesmo para `terminal_id`).
- **ICCID**: 20 dígitos, começa com 89 e dígito verificador Luhn válido (no navegador e no servidor).
- **PIN/PUK**: não existem colunas; a API recusa requisições que tragam esses campos.
- **Manutenção**: o chip **continua vinculado**; só muda a localização do terminal.
- **Localização**: ao mandar um terminal para a rua sem digitar coordenadas, o sistema usa a
  **torre da operadora** que o chip contatou (simulada; trocar por API real em `fontes_consumo.py`).
- **Alertas**: consumo ≥ 80% da franquia; chip ativo e instalado com consumo zero no mês.
- **Operador** não exclui registros, não cancela chips e não vê a auditoria.
- Registros com histórico não são excluídos: usa-se o status (`descartado` / `cancelado`).

### Importação de consumo

CSV (`;` ou `,`) ou XLSX com as colunas `ICCID`, `Competencia` (`12/2026` ou `2026-12`) e
`Consumo_MB` (aceita vírgula decimal). Reimportar o mesmo mês **atualiza** os valores.
Para integrar com a API da operadora no futuro, implemente `FonteAPIOperadora.ler()`.

---

## Roteiro sugerido para a apresentação (≈ 5 min de demo)

1. **Login** como `admin` → **Painel**: KPIs, 2 alertas (franquia 87% e chip sem consumo), chip sem terminal.
2. **Chips IoT → Novo chip**: digite um ICCID com um dígito errado e mostre a validação ao vivo.
3. **Painel → Vincular** o chip `…94431` ao terminal `1850-D195-00988`.
4. **Terminais → 1850-D195-00988 → Movimentar → Na rua**, cliente *Farmácia Costa Azul*, sem coordenadas
   → posição vem da torre.
5. **Mapa**: os 3 terminais na rua com o raio da torre.
6. **Consumo de dados → Importar** `dados_exemplo/consumo_dezembro_2026.csv` (tem uma linha com ICCID
   não cadastrado para mostrar o tratamento de erro).
7. **Vínculos**: histórico mostrando que o chip `…94423` já trocou de terminal.
8. **Auditoria**: tudo o que foi feito, com usuário e antes/depois.
9. Saia e entre como `operador`: tente cancelar um chip → bloqueado.
