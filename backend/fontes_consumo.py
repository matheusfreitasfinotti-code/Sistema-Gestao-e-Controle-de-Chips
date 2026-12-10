"""
Fontes de dados da operadora (consumo e localização).

Hoje: arquivo CSV/XLSX exportado do portal da operadora + simulador de torre.
Futuro: basta implementar FonteAPIOperadora com as chamadas reais da API,
sem mexer no restante do sistema.
"""
import csv
import io
import random
import re
from datetime import datetime

# Nomes de coluna aceitos (o portal pode exportar com nomes diferentes)
ALIASES = {
    "iccid": {"iccid", "sim", "simcard", "chip", "icc"},
    "competencia": {"competencia", "competência", "mes", "mês", "periodo", "período", "referencia", "referência"},
    "mb_usado": {"mb_usado", "consumo_mb", "consumo", "dados_mb", "trafego_mb", "tráfego_mb", "uso_mb"},
}


def _normalizar_cabecalho(nome):
    nome = (nome or "").strip().lower().replace(" ", "_")
    for campo, nomes in ALIASES.items():
        if nome in nomes:
            return campo
    return nome


def _normalizar_competencia(valor):
    """Aceita 2026-11, 11/2026, 2026/11, 01/11/2026 ou data do Excel -> 'AAAA-MM'."""
    if isinstance(valor, datetime):
        return valor.strftime("%Y-%m")
    v = str(valor or "").strip()
    m = re.fullmatch(r"(\d{4})[-/](\d{1,2})", v)
    if m:
        return f"{m.group(1)}-{int(m.group(2)):02d}"
    m = re.fullmatch(r"(\d{1,2})[-/](\d{4})", v)
    if m:
        return f"{m.group(2)}-{int(m.group(1)):02d}"
    m = re.fullmatch(r"\d{1,2}[-/](\d{1,2})[-/](\d{4})", v)
    if m:
        return f"{m.group(2)}-{int(m.group(1)):02d}"
    raise ValueError(f"competência inválida: '{v}'")


def _normalizar_mb(valor):
    if isinstance(valor, (int, float)):
        return float(valor)
    v = str(valor or "").strip().replace(" ", "")
    if "," in v:  # formato brasileiro 1.234,56
        v = v.replace(".", "").replace(",", ".")
    return float(v)


class FonteConsumo:
    """Interface comum: devolve uma lista de dicts {iccid, competencia, mb_usado}."""

    origem = "base"

    def ler(self):
        raise NotImplementedError


class FonteArquivo(FonteConsumo):
    def __init__(self, nome_arquivo, conteudo: bytes):
        self.nome = nome_arquivo
        self.conteudo = conteudo
        self.origem = "xlsx" if nome_arquivo.lower().endswith((".xlsx", ".xlsm")) else "csv"

    def _linhas_brutas(self):
        if self.origem == "xlsx":
            from openpyxl import load_workbook  # import só quando precisa

            wb = load_workbook(io.BytesIO(self.conteudo), read_only=True, data_only=True)
            ws = wb.active
            it = ws.iter_rows(values_only=True)
            cab = [_normalizar_cabecalho(str(c)) for c in next(it)]
            for row in it:
                if any(c not in (None, "") for c in row):
                    yield dict(zip(cab, row))
        else:
            texto = self.conteudo.decode("utf-8-sig", errors="replace")
            dialeto = csv.Sniffer().sniff(texto.splitlines()[0], delimiters=";,\t")
            leitor = csv.DictReader(io.StringIO(texto), dialect=dialeto)
            leitor.fieldnames = [_normalizar_cabecalho(c) for c in leitor.fieldnames]
            yield from leitor

    def ler(self):
        resultado, erros = [], []
        for n, bruta in enumerate(self._linhas_brutas(), start=2):
            try:
                iccid = "".join(ch for ch in str(bruta.get("iccid") or "") if ch.isdigit())
                if not iccid:
                    raise ValueError("ICCID vazio")
                resultado.append({
                    "iccid": iccid,
                    "competencia": _normalizar_competencia(bruta.get("competencia")),
                    "mb_usado": _normalizar_mb(bruta.get("mb_usado")),
                })
            except Exception as e:  # noqa: BLE001
                erros.append(f"Linha {n}: {e}")
        return resultado, erros


class FonteAPIOperadora(FonteConsumo):
    """Ponto de extensão para a integração real com a API da operadora."""

    origem = "api"

    def __init__(self, url_base=None, token=None):
        self.url_base = url_base
        self.token = token

    def ler(self):
        raise NotImplementedError("Integração via API ainda não configurada.")


# ------------------------------------------------------------------ Torres ---
# Torres (ERBs) fictícias na Grande Vitória/ES para a demonstração.
TORRES_FICTICIAS = [
    ("ERB-VIX-001 Centro de Vitória", -20.3194, -40.3378),
    ("ERB-VIX-014 Praia do Canto", -20.2963, -40.2925),
    ("ERB-VIX-022 Jardim Camburi", -20.2626, -40.2672),
    ("ERB-SER-005 Laranjeiras", -20.1950, -40.2560),
    ("ERB-VVL-009 Praia da Costa", -20.3365, -40.2860),
    ("ERB-CCA-003 Campo Grande", -20.3395, -40.3895),
]


def simular_localizacao_torre(referencia=None):
    """Simula a resposta da operadora: torre que o chip contatou por último.
    Se houver uma coordenada de referência (ex.: endereço do cliente), usa a torre mais próxima."""
    if referencia:
        nome, lat, lng = min(TORRES_FICTICIAS,
                             key=lambda t: (t[1] - referencia[0]) ** 2 + (t[2] - referencia[1]) ** 2)
    else:
        nome, lat, lng = random.choice(TORRES_FICTICIAS)
    return {
        "torre": nome,
        "lat": round(lat + random.uniform(-0.004, 0.004), 6),
        "lng": round(lng + random.uniform(-0.004, 0.004), 6),
        "precisao_m": random.choice([300, 500, 800, 1200]),
    }
