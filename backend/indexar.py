"""Indexa a base de conhecimento no Qdrant (Aula 03 · Lab 1 · Parte 1 e Lab 2 · Parte 2).

Gera os chunks com uma estratégia de chunkers.py e grava na coleção com kb_qdrant.indexar().
Lê dataset/ (base da API) e dataset_lab3/ (fixtures do lab, com versões substituídas).

Uso (pare o uvicorn antes: o Qdrant local só aceita um processo por vez):
    python indexar.py --estrategia secao --colecao quantum_kb               # Lab 1 (corte do v1)
    python indexar.py --estrategia estrutural --colecao quantum_kb --recriar
    python indexar.py --estrategia fixed --colecao quantum_kb_fixed
    python indexar.py --estrategia fixed --overlap 15 --colecao quantum_kb_fixed15
    python indexar.py --estrategia structural --colecao quantum_kb_structural

    python indexar.py --varredura                                         # Lab 2 · Parte 2

Rodar duas vezes seguidas não muda a contagem de pontos: o ID de cada ponto é estável e o
upsert sobrescreve o ponto em vez de duplicar.

A --varredura indexa, de uma vez, as coleções que o comparar.py compara: o corte do v1, o fixed com
30, 60, 120 e 240 palavras (e 60 com overlap de 15), o recursive, o structural e o parent_child.
"""

import argparse
import sys
import time

import chunkers
import config
import kb_qdrant


# (estratégia, coleção, parâmetros) da varredura do Lab 2 · Parte 2
VARREDURA = [
    ("secao", "quantum_kb_secao", {}),
    ("fixed", "quantum_kb_fixed30", {"n": 30}),
    ("fixed", "quantum_kb_fixed", {"n": 60}),
    ("fixed", "quantum_kb_fixed120", {"n": 120}),
    ("fixed", "quantum_kb_fixed240", {"n": 240}),
    ("fixed", "quantum_kb_fixed15", {"n": 60, "overlap": 15}),
    ("recursive", "quantum_kb_recursive", {"max_palavras": 120}),
    ("structural", "quantum_kb_structural", {"max_palavras": 120}),
    ("parent_child", "quantum_kb_parent_child", {"max_filho": 40}),
]


def varredura(eco: bool = False) -> list[dict]:
    """Indexa todas as coleções da VARREDURA, recriando cada uma. Estratégias ainda em TODO são puladas."""
    saida = []
    for estrategia, colecao, params in VARREDURA:
        try:
            r = executar(estrategia, colecao, recriar=True, **params)
        except NotImplementedError as erro:
            r = {"estrategia": estrategia, "colecao": colecao, "erro": str(erro)}
        saida.append(r)
        if eco:
            if "erro" in r:
                print(f"  {colecao:<26} pulada: {r['erro']}")
            else:
                print(f"  {colecao:<26} {r['estrategia']:<28} {r['depois']:>3} pontos")
    return saida


def executar(estrategia: str, colecao: str, recriar: bool = False, pastas=None, **params) -> dict:
    """Gera os chunks e grava na coleção. Usado pelo CLI e pelo botão Indexar da página Agente v2."""
    estrategia = chunkers.APELIDOS.get(estrategia, estrategia)
    chunks = chunkers.gerar(estrategia, pastas=pastas, **params)
    if not chunks:
        raise FileNotFoundError(f"Nenhum quantum_*.md em {config.DATASET_DIR}. Rode antes: python baixar_kb.py")
    kb_qdrant.criar_colecao(colecao, recriar=recriar)
    antes = kb_qdrant.contar(colecao)
    inicio = time.perf_counter()
    enviados = kb_qdrant.indexar(chunks, colecao)
    return {
        "estrategia": chunkers.rotulo(estrategia, params),
        "colecao": colecao,
        "chunks": len(chunks),
        "substituidos": sum(c["status"] != "vigente" for c in chunks),
        "enviados": enviados,
        "segundos": round(time.perf_counter() - inicio, 1),
        "antes": antes,
        "depois": kb_qdrant.contar(colecao),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Indexa os chunks da base no Qdrant")
    chunkers.adicionar_argumentos(parser)
    parser.add_argument("--colecao", default=config.QDRANT_COLECAO)
    parser.add_argument("--recriar", action="store_true", help="apaga a coleção antes de indexar")
    parser.add_argument("--sem-fixtures", action="store_true", help="indexa só dataset/, sem dataset_lab3/")
    parser.add_argument("--varredura", action="store_true", help="indexa todas as coleções que o comparar.py usa")
    args = parser.parse_args()
    if args.varredura:
        try:
            print("Varredura (cada coleção é recriada):")
            r = varredura(eco=True)
        except NotImplementedError as erro:
            print(f"Ainda não implementado. {erro}")
            return 1
        except RuntimeError as erro:
            if "already accessed" in str(erro):
                print("A pasta do Qdrant está em uso (o uvicorn?). Pare o servidor ou use o botão da página Agente v2.")
                return 1
            raise
        if not any("erro" not in x for x in r):
            print("\nNada foi indexado: complete os TODOs indicados acima.")
            return 1
        print("\nPróximo passo: python comparar.py")
        return 0
    estrategia = chunkers.APELIDOS.get(args.estrategia, args.estrategia)
    pastas = [config.DATASET_DIR] if args.sem_fixtures else None

    try:
        r = executar(estrategia, args.colecao, args.recriar, pastas, **chunkers.parametros(args, estrategia))
    except FileNotFoundError as erro:
        print(erro)
        return 1
    except NotImplementedError as erro:
        print(f"Ainda não implementado. {erro}")
        if estrategia == "structural":
            print("No Lab 1, indexe com o corte do v1: python indexar.py --estrategia secao --colecao quantum_kb")
        return 1
    except RuntimeError as erro:
        if "already accessed" in str(erro):
            print(f"A pasta {config.QDRANT_PATH} está em uso por outro processo (o uvicorn?).")
            print("Pare o servidor (Ctrl+C) e rode de novo, ou use um servidor Qdrant com QDRANT_URL.")
            return 1
        raise

    destino = config.QDRANT_URL or config.QDRANT_PATH
    print(f"Estratégia {r['estrategia']}")
    print(f"  chunks gerados:      {r['chunks']} ({r['substituidos']} de versões substituídas)")
    print(f"  pontos enviados:     {r['enviados']} em {r['segundos']:.1f} s")
    print(f"  pontos na coleção:   {r['antes']} antes -> {r['depois']} depois  ({args.colecao} em {destino})")
    if r["antes"] and r["antes"] == r["depois"]:
        print("  Contagem igual à anterior: o upsert é idempotente.")
    elif r["depois"] != r["chunks"]:
        print(f"  Atenção: a coleção tem {r['depois']} pontos para {r['chunks']} chunks."
              " Mudou a estratégia ou os parâmetros? Use --recriar.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
