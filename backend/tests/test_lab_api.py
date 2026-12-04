"""Testes das rotas da página Agente v2 (Aula 03) que não dependem do Qdrant.

Rodar a partir de backend/:  pytest
"""

from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_progresso_lista_todas_as_partes_dos_labs():
    resp = client.get("/api/lab/progresso")
    assert resp.status_code == 200
    dados = resp.json()
    assert {p["id"] for p in dados["passos"]} == {"l1p1", "l1p2a", "l1p2b", "l1p2c", "l1p3", "l2p2", "l2p2b", "l2p3", "l2p3b"}
    assert all(p["status"] in {"ok", "todo", "pendente", "erro"} for p in dados["passos"])
    assert dados["config"]["kb_backend"] in {"memoria", "qdrant"}


def test_chunking_fixed_alinha_os_cortes_ao_documento():
    # A fixture de dataset_lab3/ está no repositório: o teste não precisa do baixar_kb.py.
    resp = client.post(
        "/api/lab/chunking",
        json={"doc": "quantum_returns.md", "versao": "2.0", "termo": "intra-auriculares", "estrategias": ["fixed"], "n": 60},
    )
    assert resp.status_code == 200
    dados = resp.json()
    assert dados["status"] == "substituido"
    chunks = dados["estrategias"][0]["chunks"]
    assert [c["inicio"] for c in chunks] == list(range(0, dados["total_palavras"], 60))
    assert chunks[-1]["fim"] == dados["total_palavras"]
    assert dados["marcas"] and any(c["contem_termo"] for c in chunks)
