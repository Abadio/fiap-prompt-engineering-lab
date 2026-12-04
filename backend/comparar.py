"""Compara estratégias de chunking (Aula 03 · Lab 2 · Parte 3). Completo.

Para cada coleção do Qdrant (uma por estratégia), roda as perguntas de perguntas_teste_v2.json
com e sem o filtro de vigência e mede:
  - Hit@3 de evidência: o texto exigido aparece em algum dos 3 primeiros chunks;
  - MRR (até a posição 10): 1 / posição do primeiro chunk com a evidência;
  - tokens de contexto por pergunta: soma dos 3 chunks que iriam para o prompt (~4 caracteres por token);
  - trechos desatualizados no top-3 (status diferente de vigente).

Grava results/comparacao_chunking.md e results/comparacao_chunking.json.

Uso (pare o uvicorn antes: o Qdrant local só aceita um processo por vez):
    python indexar.py --estrategia fixed --colecao quantum_kb_fixed
    python indexar.py --estrategia structural --colecao quantum_kb_structural
    python comparar.py
    python comparar.py --colecoes quantum_kb_fixed quantum_kb_fixed15 quantum_kb_structural
"""

import argparse
import json
import statistics
import sys
from datetime import datetime
from pathlib import Path

import config
import kb_qdrant
import metricas

K = 3  # top-k avaliado, o mesmo que vai para o prompt
K_MRR = 10

# Coleções procuradas quando --colecoes não é informado (as que não existirem são puladas).
PADRAO = [
    "quantum_kb_secao",
    "quantum_kb_fixed",
    "quantum_kb_fixed15",
    "quantum_kb_recursive",
    "quantum_kb_structural",
    "quantum_kb_parent_child",
]

SAIDA = metricas.BASE_DIR / "results" / "comparacao_chunking"


def avaliar(colecao: str, perguntas: list[dict], filtro: bool) -> dict:
    linhas = []
    for p in perguntas:
        resultados = kb_qdrant.buscar(p["pergunta"], k=K_MRR, filtro_vigente=filtro, colecao=colecao)
        top = resultados[:K]
        pos = metricas.posicao(resultados, p)
        contextos = list(dict.fromkeys(metricas.contexto(c) for c in top))  # o pai repetido entra uma vez
        linhas.append(
            {
                "id": p["id"],
                "armadilha": p["armadilha"],
                "tem_resposta": p["tem_resposta"],
                "posicao_evidencia": pos,
                "substituido_em": next((i for i, c in enumerate(resultados, 1) if c["status"] != "vigente"), None),
                "desatualizados_top3": sum(c["status"] != "vigente" for c in top),
                "tokens_contexto": metricas.tokens(contextos),
                "top3": [
                    {"doc": c["doc"], "secao": c["secao"], "versao": c["versao"], "status": c["status"],
                     "score": round(c["score"], 4)}
                    for c in top
                ],
            }
        )
    com = [x for x in linhas if x["tem_resposta"]]
    return {
        "colecao": colecao,
        "estrategia": resultados[0]["estrategia"] if resultados else "",
        "filtro_vigente": filtro,
        "chunks": kb_qdrant.contar(colecao),
        "hit3_evidencia": round(sum(bool(x["posicao_evidencia"] and x["posicao_evidencia"] <= K) for x in com) / len(com), 3),
        "mrr": round(statistics.mean(1 / x["posicao_evidencia"] if x["posicao_evidencia"] else 0 for x in com), 3),
        "tokens_por_pergunta": round(statistics.mean(x["tokens_contexto"] for x in linhas)),
        "desatualizados_top3": sum(x["desatualizados_top3"] for x in linhas),
        "perguntas": linhas,
    }


def _celula(x: dict) -> str:
    pos = x["posicao_evidencia"]
    texto = str(pos) if pos else "—"
    if x["substituido_em"] and x["substituido_em"] <= K:
        texto += f" (subst. em {x['substituido_em']})"
    return texto


def markdown(resultados: list[dict], perguntas: list[dict], gerado_em: str) -> str:
    n_com = sum(p["tem_resposta"] for p in perguntas)
    md = [
        "# Comparação de estratégias de chunking",
        "",
        f"Gerado por `python comparar.py` em {gerado_em} · {len(perguntas)} perguntas de "
        f"`perguntas_teste_v2.json` ({n_com} com resposta, {len(perguntas) - n_com} sem) · top-{K} · "
        f"`{config.EMBEDDING_MODEL}`.",
        "",
        f"- **Hit@{K} evidência:** fração das perguntas com resposta em que o texto exigido aparece num dos {K} chunks.",
        f"- **MRR:** média de 1/posição do primeiro chunk com a evidência (até a posição {K_MRR}; ausente = 0).",
        f"- **Tokens/pergunta:** soma dos {K} chunks que iriam para o prompt, ~4 caracteres por token (todas as perguntas).",
        f"- **Desatualizados:** chunks com status diferente de `vigente` no top-{K}, somados em todas as perguntas.",
        "",
        f"| Coleção | Estratégia | Filtro de vigência | Chunks | Hit@{K} evidência | MRR | Tokens/pergunta | Desatualizados no top-{K} |",
        "|---|---|---|---:|---:|---:|---:|---:|",
    ]
    for r in resultados:
        if "erro" in r:
            md.append(f"| `{r['colecao']}` | | {'sim' if r['filtro_vigente'] else 'não'} | | {r['erro']} | | | |")
            continue
        md.append(
            f"| `{r['colecao']}` | {r['estrategia']} | {'sim' if r['filtro_vigente'] else 'não'} | {r['chunks']} | "
            f"{r['hit3_evidencia']:.2f} | {r['mrr']:.3f} | {r['tokens_por_pergunta']} | {r['desatualizados_top3']} |"
        )
    validos = [r for r in resultados if "erro" not in r]
    md += [
        "",
        "## Posição da evidência por pergunta",
        "",
        f"`—` = evidência fora do top-{K_MRR}. `(subst. em N)` = um trecho substituído apareceu na posição N do top-{K}.",
        "",
        "| Pergunta | Armadilha | " + " | ".join(
            f"{r['colecao'].removeprefix('quantum_kb_')} · {'filtro' if r['filtro_vigente'] else 'sem filtro'}" for r in validos
        ) + " |",
        "|---|---|" + "---|" * len(validos),
    ]
    for i, p in enumerate(perguntas):
        if p["tem_resposta"]:
            md.append(f"| {p['id']} | {p['armadilha']} | " + " | ".join(_celula(r["perguntas"][i]) for r in validos) + " |")
    md.append("")
    return "\n".join(md)


def main() -> int:
    parser = argparse.ArgumentParser(description="Compara estratégias de chunking no Qdrant")
    parser.add_argument("--colecoes", nargs="+", help=f"padrão: as que existirem entre {', '.join(PADRAO)}")
    parser.add_argument("--arquivo", type=Path, default=metricas.PERGUNTAS_V2)
    parser.add_argument("--saida", type=Path, default=SAIDA)
    args = parser.parse_args()

    perguntas = metricas.carregar_perguntas(args.arquivo)
    try:
        existentes = [c for c in (args.colecoes or PADRAO) if kb_qdrant.cliente().collection_exists(c)]
    except RuntimeError as erro:
        if "already accessed" in str(erro):
            print("A pasta do Qdrant está em uso (o uvicorn?). Pare o servidor e rode de novo.")
            return 1
        raise
    faltando = [c for c in (args.colecoes or PADRAO) if c not in existentes]
    if args.colecoes and faltando:
        for c in faltando:
            print(f"A coleção {c} não existe. Rode: python indexar.py --estrategia <estratégia> --colecao {c}")
        return 1
    if not existentes:
        print("Nenhuma coleção para comparar. Rode antes, por exemplo:")
        print("  python indexar.py --estrategia fixed --colecao quantum_kb_fixed")
        print("  python indexar.py --estrategia structural --colecao quantum_kb_structural")
        return 1

    dados = executar(existentes, perguntas, args.saida, eco=True)
    print(f"\nGravado em {args.saida.with_suffix('.md')} e {args.saida.with_suffix('.json').name}")
    return 0 if dados else 1


def executar(colecoes: list[str], perguntas: list[dict], saida: Path = SAIDA, eco: bool = False) -> dict:
    """Avalia as coleções com e sem filtro e grava o .md e o .json. Usado pelo CLI e pela página Agente v2."""
    resultados = []
    for colecao in colecoes:
        for filtro in (False, True):
            try:
                r = avaliar(colecao, perguntas, filtro)
            except NotImplementedError as erro:
                if eco:
                    print(f"{colecao} · filtro: ainda não implementado. {erro}")
                resultados.append({"colecao": colecao, "filtro_vigente": filtro, "erro": "filtro ainda é TODO"})
                continue
            resultados.append(r)
            if eco:
                print(f"{colecao:<26} {'com filtro' if filtro else 'sem filtro':<11} Hit@{K} {r['hit3_evidencia']:.2f}"
                      f"  MRR {r['mrr']:.3f}  tokens {r['tokens_por_pergunta']:>4}  desatualizados {r['desatualizados_top3']}")

    dados = {"gerado_em": datetime.now().strftime("%Y-%m-%d %H:%M"), "k": K, "modelo": config.EMBEDDING_MODEL,
             "resultados": resultados}
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.with_suffix(".md").write_text(markdown(resultados, perguntas, dados["gerado_em"]), encoding="utf-8")
    saida.with_suffix(".json").write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
    return dados


if __name__ == "__main__":
    sys.exit(main())
