"""Regras de validação do domínio."""


def luhn_valido(numero: str) -> bool:
    """Confere o dígito verificador (algoritmo de Luhn), usado no ICCID."""
    total = 0
    for i, c in enumerate(reversed(numero)):
        d = int(c)
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def validar_iccid(iccid: str):
    """Retorna (iccid_limpo, mensagem_de_erro). Erro None = válido."""
    limpo = "".join(ch for ch in (iccid or "") if ch.isdigit())
    if len(limpo) != 20:
        return limpo, "O ICCID deve ter exatamente 20 dígitos."
    if not limpo.startswith("89"):
        return limpo, "O ICCID deve começar com 89 (padrão de telecomunicações)."
    if not luhn_valido(limpo):
        return limpo, "Dígito verificador do ICCID inválido. Confira se não houve erro de digitação."
    return limpo, None


STATUS_TERMINAL = ("ativo", "inativo", "extraviado", "descartado")
LOCALIZACOES = ("estoque", "rua", "manutencao")
STATUS_CHIP = ("ativo", "bloqueado", "cancelado", "estoque")

# Campos que jamais podem entrar no sistema
CAMPOS_PROIBIDOS = {"pin", "pin2", "puk", "puk2"}


def contem_campo_proibido(dados: dict) -> bool:
    return any(k.lower() in CAMPOS_PROIBIDOS for k in (dados or {}))
