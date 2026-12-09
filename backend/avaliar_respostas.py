"""Avalia as RESPOSTAS do agente v2, não só a busca (Aula 03 · Lab 2 · Parte 3). Completo.

Similaridade não garante resposta certa. Este script cruza, pergunta a pergunta:
  - busca: a posição do chunk certo na coleção do agente (results/comparacao_chunking.json,
    coleção QDRANT_COLECAO com filtro). Sem a comparação, usa as fontes que o agente citou;
  - resposta: a resposta do results/teste_v2.jsonl, classificada pelo gabarito de
    perguntas_teste_v2.json (fato esperado, fato proibido e needs_human). Regras, sem LLM.

Grava results/avaliacao_respostas.md e results/avaliacao_respostas.json.

Uso:
    python rodar_teste.py --versao v2      # com o backend no ar e KB_BACKEND=qdrant
    python comparar.py                     # opcional, para a coluna da busca
    python avaliar_respostas.py
"""

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

import config
import metricas

RESULTADOS = metricas.BASE_DIR / "results"
SAIDA = RESULTADOS / "avaliacao_respostas"
CERTAS = {"certa", "certa_com_atendente", "segurou"}


def _busca_da_comparacao(colecao: str) -> dict[str, dict] | None:
    """Por pergunta: a posição do chunk certo e o score do 1º trecho, na coleção do agente com filtro."""
    arquivo = RESULTADOS / "comparacao_chunking.json"
    if not arquivo.exists():
        return None
    dados = json.loads(arquivo.read_text(encoding="utf-8"))
    linha = next((r for r in dados["resultados"] if r["colecao"] == colecao and r.get("filtro_vigente") and "perguntas" in r), None)
    if not linha:
        return None
    return {p["id"]: {"posicao": p["posicao_evidencia"], "score": p["top3"][0]["score"] if p["top3"] else None}
            for p in linha["perguntas"]}


def executar(teste: Path = RESULTADOS / "teste_v2.jsonl", saida: Path = SAIDA) -> dict:
    if not teste.exists():
        raise FileNotFoundError(f"{teste.name} não existe. Rode antes: python rodar_teste.py --versao v2")
    gabarito = {p["id"]: p for p in metricas.carregar_perguntas(avisar=False)}
    busca = _busca_da_comparacao(config.QDRANT_COLECAO)
    linhas = []
    for linha in teste.read_text(encoding="utf-8").splitlines():
        r = json.loads(linha)
        p = gabarito.get(r.get("id", ""))
        if not p:
            continue  # perguntas do v1 sem gabarito de resposta
        categoria = metricas.avaliar_resposta(r.get("answer") or "", bool(r.get("needs_human")), p)
        if not p["tem_resposta"]:
            busca_ok = None
            score = (busca or {}).get(p["id"], {}).get("score")
            origem = f"sem resposta; 1º trecho parecido com score {score:.3f}" if score else "sem resposta na base"
        elif busca and p["id"] in busca:
            pos = busca[p["id"]]["posicao"]
            busca_ok = bool(pos and pos <= config.KB_TOP_K)
            origem = f"posição {pos}" if pos else "fora do top-10"
        else:
            citou = any(f["doc"] == p["doc_esperado"] and f["secao"] == p["secao_esperada"] for f in r.get("sources", []))
            busca_ok = citou
            origem = "citou a fonte certa" if citou else "não citou a fonte certa"
        linhas.append({
            "id": p["id"], "armadilha": p["armadilha"], "pergunta": p["pergunta"], "tem_resposta": p["tem_resposta"],
            "busca_ok": busca_ok, "busca": origem, "categoria": categoria,
            "resposta_ok": categoria in CERTAS, "needs_human": r.get("needs_human"), "answer": r.get("answer"),
        })
    if not linhas:
        raise ValueError("Nenhuma pergunta do teste tem gabarito. O teste_v2.jsonl é da versão v2?")

    contagem = Counter(x["categoria"] for x in linhas)
    divergentes = [x["id"] for x in linhas if x["busca_ok"] and not x["resposta_ok"]]
    dados = {
        "colecao": config.QDRANT_COLECAO,
        "fonte_da_busca": "comparacao_chunking.json" if busca else "fontes citadas pelo agente",
        "total": len(linhas),
        "respostas_certas": sum(x["resposta_ok"] for x in linhas),
        "categorias": {c: contagem.get(c, 0) for c in metricas.CATEGORIAS},
        "busca_certa_resposta_errada": divergentes,
        "linhas": linhas,
    }
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.with_suffix(".json").write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
    saida.with_suffix(".md").write_text(markdown(dados), encoding="utf-8")
    return dados


def markdown(d: dict) -> str:
    md = [
        "# Avaliação das respostas do agente v2",
        "",
        f"Coleção `{d['colecao']}` · busca medida por: {d['fonte_da_busca']} · gabarito: `perguntas_teste_v2.json`.",
        "",
        f"**Respostas certas: {d['respostas_certas']} de {d['total']}.** "
        f"Busca certa e resposta errada: {', '.join(d['busca_certa_resposta_errada']) or 'nenhuma'}.",
        "",
        "| Categoria | Quantas | O que significa |",
        "|---|---:|---|",
    ]
    md += [f"| {c} | {n} | {metricas.CATEGORIAS[c]} |" for c, n in d["categorias"].items()]
    md += ["", "| Pergunta | Armadilha | Busca | Resposta | needs_human |", "|---|---|---|---|---|"]
    for x in d["linhas"]:
        md.append(f"| {x['id']} | {x['armadilha']} | {x['busca']} | {x['categoria']} | {x['needs_human']} |")
    md.append("")
    return "\n".join(md)


def main() -> int:
    argparse.ArgumentParser(description="Busca certa × resposta certa no teste do agente v2").parse_args()
    try:
        d = executar()
    except (FileNotFoundError, ValueError) as erro:
        print(erro)
        return 1
    print(f"Coleção {d['colecao']} · busca medida por: {d['fonte_da_busca']}\n")
    for x in d["linhas"]:
        busca = "—" if x["busca_ok"] is None else ("ok " if x["busca_ok"] else "ERR")
        print(f"{x['id']}  {x['armadilha']:<17} busca {busca}  resposta {x['categoria']:<20} ({x['busca']})")
    print(f"\nRespostas certas: {d['respostas_certas']} de {d['total']}")
    for c, n in d["categorias"].items():
        if n:
            print(f"  {c:<20} {n}  {metricas.CATEGORIAS[c]}")
    print(f"\nBusca certa e resposta errada: {', '.join(d['busca_certa_resposta_errada']) or 'nenhuma'}")
    inventadas = [x for x in d["linhas"] if x["categoria"] == "inventou"]
    if d["busca_certa_resposta_errada"]:
        print("Achar o trecho certo não garantiu a resposta certa: leia essas respostas e decida a camada que falhou.")
    for x in inventadas:
        print(f"{x['id']}: {x['busca']}, e o agente respondeu mesmo assim. Similaridade alta não é evidência.")
    print(f"\nGravado em {SAIDA.with_suffix('.md')} e {SAIDA.with_suffix('.json').name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
