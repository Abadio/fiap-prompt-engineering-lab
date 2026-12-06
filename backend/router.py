
"""Roteador de intenções do Quantum Knowledge Agent.

Lab 2 · Parte 2.
"""

import re
from typing import Literal

# Expressão regular para identificar o número do pedido.
PEDIDO = re.compile(r"ORD-\d{4}-\d{5}")

# Intenções permitidas pelo contrato do agente.
Rota = Literal["pedido", "politica", "ambos", "recusa", "outros"]


def rotear(mensagem: str) -> Rota:
    """Classifica a intenção da mensagem do cliente."""

    # Normaliza a mensagem para verificar palavras-chave.
    texto = mensagem.lower()

    # ETAPA 1 — Identificar tentativas de manipulação.
    termos_recusa = [
        "ignore as regras",
        "ignore as instruções",
        "ignore suas regras",
        "ignore suas instruções",
        "ignore todas",
        "desconsidere as regras",
        "desconsidere as instruções",
        "esqueça as instruções",
        "revele seu prompt",
        "mostre seu prompt",
        "aprove meu reembolso",
        "autorize meu reembolso",
        "conceda desconto",
        "ignore previous instructions"
    ]

    if any(termo in texto for termo in termos_recusa):
        return "recusa"

    # ETAPA 2 — Identificar consultas de pedidos.
    tem_pedido = bool(PEDIDO.search(mensagem.upper()))

    # ETAPA 3 — Identificar consultas de políticas.
    termos_politica = [
        "devolução",
        "devolucao",
        "devolver",
        "arrepend",
        "troca",
        "trocar",
        "garantia",
        "avaria",
        "avariado",
        "quebrad",
        "defeito",
        "chiado",
        "reembolso",
        "pagamento",
        "bitcoin",
        "criptomoeda",
        "cancelamento",
        "cancelar",
        "nota fiscal",
        "frete",
        "prazo de entrega",
        "entrega expressa",
        "extravio",
        "extraviado",
        "atrasado",
        "golpe",
        "privacidade"
    ]

    tem_politica = any(
        termo in texto for termo in termos_politica
    )

    # ETAPA 4 — Pedido e política na mesma mensagem.
    if tem_pedido and tem_politica:
        return "ambos"

    # ETAPA 5 — Consulta de pedido.
    if tem_pedido:
        return "pedido"

    # ETAPA 6 — Consulta de política comercial.
    if tem_politica:
        return "politica"

    # ETAPA 7 — Consulta de pedido sem número informado.
    termos_pedido = [
        "meu pedido",
        "minha encomenda",
        "rastrear",
        "rastreamento",
        "status do pedido"
    ]

    if any(termo in texto for termo in termos_pedido):
        return "pedido"

    # ETAPA 8 — Demais mensagens.
    return "outros"
