"""Mostra onde o chunking corta o texto (Aula 03 · Lab 2 · Parte 1). Completo.

Gera os chunks com uma estratégia de chunkers.py (não precisa do Qdrant) e mostra os que
contêm o termo: fronteiras, número de palavras e se o chunk carrega o título da seção onde
o termo aparece. Sem o título, o embedding do chunk perde o assunto da regra.

Uso:
    python inspecionar.py --estrategia fixed --termo "platinum"
    python inspecionar.py --estrategia fixed --overlap 15 --termo "platinum"
    python inspecionar.py --estrategia recursive --termo "Sem o registro"
    python inspecionar.py --estrategia structural --termo "platinum"
"""

import argparse
import re
import sys

import chunkers
import metricas

VIZINHAS = 8  # palavras mostradas de cada lado de uma fronteira


def _marcar(texto: str, termo: str) -> str:
    return re.sub(re.escape(termo), lambda m: f">>{m.group(0)}<<", texto, flags=re.IGNORECASE)


def _ponta(palavras: list[str], inicio: bool) -> str:
    trecho = palavras[:VIZINHAS] if inicio else palavras[-VIZINHAS:]
    return ("" if inicio else "...") + " ".join(trecho) + ("..." if inicio else "")


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspeciona os cortes de uma estratégia de chunking")
    chunkers.adicionar_argumentos(parser)
    parser.add_argument("--termo", required=True, help="trecho de texto a procurar (sem diferenciar maiúsculas)")
    parser.add_argument("--doc", help="limita a um documento, ex.: quantum_faq.md")
    args = parser.parse_args()
    estrategia = chunkers.APELIDOS.get(args.estrategia, args.estrategia)
    termo = metricas.normalizar(args.termo)

    try:
        chunks = chunkers.gerar(estrategia, **chunkers.parametros(args, estrategia))
    except NotImplementedError as erro:
        print(f"Ainda não implementado. {erro}")
        return 1

    # Seções onde o termo aparece, para saber qual título o chunk deveria carregar.
    titulos = {
        (s["doc"], s["versao"]): s["titulo"]
        for s in chunkers.secoes()
        if termo in metricas.normalizar(s["texto"])
    }

    tamanhos = [len(c["texto"].split()) for c in chunks]
    print(f"Estratégia {chunkers.rotulo(estrategia, chunkers.parametros(args, estrategia))}: {len(chunks)} chunks, "
          f"de {min(tamanhos)} a {max(tamanhos)} palavras\n")

    achados = 0
    for i, c in enumerate(chunks):
        if (args.doc and c["doc"] != args.doc) or termo not in metricas.normalizar(c["texto"]):
            continue
        achados += 1
        palavras = c["texto"].split()
        titulo = titulos.get((c["doc"], c["versao"]))
        if titulo:
            leva = "SIM" if metricas.normalizar(titulo) in metricas.normalizar(c["texto"]) else "NÃO"
            leva = f"{leva} ({titulo})"
        else:
            leva = "termo cortado entre seções ou chunks"
        print(f"── {c['doc']} v{c['versao']} ({c['status']}) · chunk {c['posicao']} · começa na seção {c['secao']}")
        print(f"   palavras: {len(palavras)}   carrega o título da seção do termo: {leva}")
        anterior = chunks[i - 1] if i and chunks[i - 1]["doc"] == c["doc"] else None
        seguinte = chunks[i + 1] if i + 1 < len(chunks) and chunks[i + 1]["doc"] == c["doc"] else None
        if anterior:
            print(f"   fronteira de entrada: {_ponta(anterior['texto'].split(), False)} | {_ponta(palavras, True)}")
        if seguinte:
            print(f"   fronteira de saída:   {_ponta(palavras, False)} | {_ponta(seguinte['texto'].split(), True)}")
        print(f"   texto: {_marcar(c['texto'], args.termo)}\n")

    if not achados:
        print(f'Nenhum chunk contém "{args.termo}" inteiro. Ele pode ter sido cortado entre dois chunks:'
              " procure por uma parte do termo.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
