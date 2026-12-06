
"""Cliente das APIs da Quantum Commerce.

Documentação da API: Swagger em https://tool-automation-fiap-production.up.railway.app/docs
(resumo na seção 5 do README do repositório).

Modos (QUANTUM_API_MODE no .env):
  - mock: lê mock_data/pedidos.json, envios.json e produtos.json.
  - real: chama a API da Quantum com httpx.

Lab 1 · Parte 3 — Integração com a API real.

Teste no terminal:
    python quantum_client.py pedido ORD-2026-10005
    python quantum_client.py envio ORD-2026-10005
    python quantum_client.py produto buds
"""

import json
import sys
from pathlib import Path

import httpx

import config

MOCK_DIR = Path(__file__).resolve().parent / "mock_data"

# No modo mock, este pedido simula uma falha de rede/servidor da API.
NUMERO_ERRO_SIMULADO = "ORD-2026-99999"

TIMEOUT_S = 5.0


class PedidoNaoEncontrado(LookupError):
    """O número de pedido não existe na Quantum Commerce."""


class EnvioNaoEncontrado(LookupError):
    """O pedido existe, mas ainda não tem envio."""


# ---------------------------------------------------------------- mock


def _ler_mock(nome: str) -> dict:
    with open(MOCK_DIR / nome, encoding="utf-8") as f:
        return json.load(f)


def _simular_falha(numero: str) -> None:
    if numero == NUMERO_ERRO_SIMULADO:
        raise httpx.HTTPError(
            f"[mock] Falha simulada ao consultar o pedido {numero}"
        )


def _consultar_pedido_mock(numero: str) -> dict:
    _simular_falha(numero)
    for pedido in _ler_mock("pedidos.json")["pedidos"]:
        if pedido["id"] == numero:
            return pedido
    raise PedidoNaoEncontrado(f"Pedido {numero} não encontrado")


def _consultar_envio_mock(numero: str) -> dict:
    _consultar_pedido_mock(numero)
    for envio in _ler_mock("envios.json")["envios"]:
        if envio["order_id"] == numero:
            return envio
    raise EnvioNaoEncontrado(f"Pedido {numero} ainda não tem envio")


def _buscar_produto_mock(termo: str) -> list[dict]:
    termo = termo.lower().strip()
    return [
        p for p in _ler_mock("produtos.json")["produtos"]
        if termo in p["name"].lower()
    ]


# ---------------------------------------------------------------- real


def _cabecalhos() -> dict:
    # Identifica o grupo nos logs de auditoria da API.
    return {"X-Lab-Group": config.QUANTUM_LAB_GROUP}


# IMPLEMENTAÇÃO 1 — Consultar pedido na API real
def _consultar_pedido_real(numero: str) -> dict:

    # Monta a URL da consulta.
    url = f"{config.QUANTUM_API_URL}/orders/{numero}"

    # Executa a requisição HTTP GET.
    resp = httpx.get(
        url,
        headers=_cabecalhos(),
        timeout=TIMEOUT_S
    )

    # Trata pedido inexistente.
    if resp.status_code == 404:
        raise PedidoNaoEncontrado(
            f"Pedido {numero} não encontrado"
        )

    # Trata outros erros HTTP.
    resp.raise_for_status()

    # Retorna o JSON original da API.
    return resp.json()


# IMPLEMENTAÇÃO 2 — Consultar envio na API real
def _consultar_envio_real(numero: str) -> dict:

    # Monta a URL de consulta do envio.
    url = f"{config.QUANTUM_API_URL}/orders/{numero}/shipment"

    # Executa a requisição HTTP GET.
    resp = httpx.get(
        url,
        headers=_cabecalhos(),
        timeout=TIMEOUT_S
    )

    # Diferencia pedido inexistente de pedido sem envio.
    if resp.status_code == 404:
        detail = resp.json().get("detail", "")

        if detail == "Order not found":
            raise PedidoNaoEncontrado(
                f"Pedido {numero} não encontrado"
            )

        if detail == "Shipment not found":
            raise EnvioNaoEncontrado(
                f"Pedido {numero} ainda não tem envio"
            )

    # Trata outros erros HTTP.
    resp.raise_for_status()

    # Retorna o JSON original da API.
    return resp.json()


# IMPLEMENTAÇÃO 3 — Buscar produtos na API real
def _buscar_produto_real(termo: str) -> list[dict]:

    # Monta a URL de busca de produtos.
    url = f"{config.QUANTUM_API_URL}/products/search"

    # Executa a busca utilizando o parâmetro q.
    resp = httpx.get(
        url,
        params={"q": termo},
        headers=_cabecalhos(),
        timeout=TIMEOUT_S
    )

    # Trata possíveis erros HTTP.
    resp.raise_for_status()

    # Retorna a lista original de produtos.
    return resp.json()


# ---------------------------------------------------------------- interface pública


def consultar_pedido(numero: str) -> dict:
    """Dados do pedido: id, customer_id, status, created_at, total,
    currency e items[].

    Lança PedidoNaoEncontrado ou httpx.HTTPError.
    """
    if config.QUANTUM_API_MODE == "mock":
        return _consultar_pedido_mock(numero)
    return _consultar_pedido_real(numero)


def consultar_envio(numero: str) -> dict:
    """Rastreio do pedido: carrier, status, tracking_code,
    estimated_delivery e events[].

    Lança PedidoNaoEncontrado, EnvioNaoEncontrado ou httpx.HTTPError.
    """
    if config.QUANTUM_API_MODE == "mock":
        return _consultar_envio_mock(numero)
    return _consultar_envio_real(numero)


def buscar_produto(termo: str) -> list[dict]:
    """Produtos cujo nome contém o termo."""
    if config.QUANTUM_API_MODE == "mock":
        return _buscar_produto_mock(termo)
    return _buscar_produto_real(termo)


if __name__ == "__main__":
    comandos = {
        "pedido": consultar_pedido,
        "envio": consultar_envio,
        "produto": buscar_produto
    }

    if len(sys.argv) != 3 or sys.argv[1] not in comandos:
        print(
            "Uso: python quantum_client.py pedido ORD-2026-10005\n"
            "     python quantum_client.py envio ORD-2026-10005\n"
            '     python quantum_client.py produto "buds"'
        )
        sys.exit(2)

    print(f"[modo {config.QUANTUM_API_MODE}]")

    try:
        resultado = comandos[sys.argv[1]](sys.argv[2])
    except (LookupError, httpx.HTTPError, NotImplementedError) as erro:
        print(f"{type(erro).__name__}: {erro}")
        sys.exit(1)

    print(json.dumps(resultado, ensure_ascii=False, indent=2))
