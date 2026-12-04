"""Indexa a base de conhecimento no Qdrant (Aula 03 · Lab 1 · Parte 1 e Lab 2 · Parte 2).

Gera os chunks com uma estratégia de chunkers.py e grava na coleção com kb_qdrant.indexar().
Lê dataset/ (base da API) e dataset_lab3/ (fixtures do lab, com versões substituídas).

Uso (pare o uvicorn antes: o Qdrant local só aceita um processo por vez):
    python indexar.py --estrategia secao --colecao quantum_kb               # Lab 1 (corte do v1)
    python indexar.py --estrategia estrutural --colecao quantum_kb --recriar
    python indexar.py --estrategia fixed --colecao quantum_kb_fixed
    python indexar.py --estrategia fixed --overlap 15 --colecao quantum_kb_fixed15
    python indexar.py --estrategia structural --colecao quantum_kb_structural

Rodar duas vezes seguidas não muda a contagem de pontos: o ID de cada ponto é estável e o
upsert sobrescreve o ponto em vez de duplicar.
"""

import argparse
import sys
import time

import chunkers
import config
import kb_qdrant


def main() -> int:
    parser = argparse.ArgumentParser(description="Indexa os chunks da base no Qdrant")
    chunkers.adicionar_argumentos(parser)
    parser.add_argument("--colecao", default=config.QDRANT_COLECAO)
    parser.add_argument("--recriar", action="store_true", help="apaga a coleção antes de indexar")
    parser.add_argument("--sem-fixtures", action="store_true", help="indexa só dataset/, sem dataset_lab3/")
    args = parser.parse_args()
    estrategia = chunkers.APELIDOS.get(args.estrategia, args.estrategia)
    pastas = [config.DATASET_DIR] if args.sem_fixtures else None

    try:
        chunks = chunkers.gerar(estrategia, pastas=pastas, **chunkers.parametros(args, estrategia))
        if not chunks:
            print(f"Nenhum quantum_*.md em {config.DATASET_DIR}. Rode antes: python baixar_kb.py")
            return 1
        kb_qdrant.criar_colecao(args.colecao, recriar=args.recriar)
        antes = kb_qdrant.contar(args.colecao)
        inicio = time.perf_counter()
        enviados = kb_qdrant.indexar(chunks, args.colecao)
        depois = kb_qdrant.contar(args.colecao)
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

    substituidos = sum(c["status"] != "vigente" for c in chunks)
    destino = config.QDRANT_URL or config.QDRANT_PATH
    print(f"Estratégia {chunkers.rotulo(estrategia, chunkers.parametros(args, estrategia))}")
    print(f"  chunks gerados:      {len(chunks)} ({substituidos} de versões substituídas)")
    print(f"  pontos enviados:     {enviados} em {time.perf_counter() - inicio:.1f} s")
    print(f"  pontos na coleção:   {antes} antes -> {depois} depois  ({args.colecao} em {destino})")
    if antes and antes == depois:
        print("  Contagem igual à anterior: o upsert é idempotente.")
    elif depois != len(chunks):
        print(f"  Atenção: a coleção tem {depois} pontos para {len(chunks)} chunks."
              " Mudou a estratégia ou os parâmetros? Use --recriar.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
