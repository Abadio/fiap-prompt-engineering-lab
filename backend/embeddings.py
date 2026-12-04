"""Como um texto vira vetor (Aula 03 · abertura do Lab 1). Completo.

Gera o embedding de dois textos com o mesmo modelo do agente (config.EMBEDDING_MODEL) e mostra:
  - a dimensão do vetor e os primeiros números;
  - a norma (1,0 com normalize_embeddings=True: o produto escalar vira o cosseno);
  - o cosseno entre os dois textos, como trecho × trecho ("passage: ") e como pergunta × trecho ("query: ").

Uso:
    python embeddings.py
    python embeddings.py "devolver em até 30 dias" "devolver em até 7 dias"
"""

import argparse
import sys

import config

# Pares que contam a história da aula: parecido não é certo.
EXEMPLOS = [
    ("O cliente pode devolver o produto em até 30 dias corridos.",
     "O cliente pode devolver o produto em até 7 dias corridos."),
    ("Quantos dias tenho para devolver?",
     "O cliente que se arrependeu da compra pode devolver o produto em até 30 dias corridos."),
    ("Quantos dias tenho para devolver?",
     "Vocês aceitam pagamento em criptomoeda?"),
]


def comparar_textos(a: str, b: str) -> dict:
    import numpy as np

    import kb_qdrant

    modelo = kb_qdrant.modelo()
    pa, pb, qa = modelo.encode([f"passage: {a}", f"passage: {b}", f"query: {a}"], normalize_embeddings=True)
    return {
        "modelo": config.EMBEDDING_MODEL,
        "dimensao": int(pa.shape[0]),
        "inicio_a": [round(float(x), 4) for x in pa[:8]],
        "inicio_b": [round(float(x), 4) for x in pb[:8]],
        "vetor_a": [round(float(x), 3) for x in pa],
        "vetor_b": [round(float(x), 3) for x in pb],
        "norma": round(float(np.linalg.norm(pa)), 4),
        "cosseno_passagens": round(float(pa @ pb), 4),
        "cosseno_pergunta": round(float(qa @ pb), 4),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Embeddings e cosseno entre dois textos")
    parser.add_argument("textos", nargs="*", help="dois textos; sem argumentos, roda os exemplos da aula")
    args = parser.parse_args()
    if args.textos and len(args.textos) != 2:
        parser.error("passe exatamente dois textos")
    pares = [tuple(args.textos)] if args.textos else EXEMPLOS
    for a, b in pares:
        r = comparar_textos(a, b)
        print(f"A: {a}\nB: {b}")
        print(f"   vetor de {r['dimensao']} números, norma {r['norma']:.2f}; começo de A: {r['inicio_a'][:4]}...")
        print(f"   cosseno passage × passage: {r['cosseno_passagens']:.3f}   query(A) × passage(B): {r['cosseno_pergunta']:.3f}\n")
    if not args.textos:
        print("Repare: 30 dias × 7 dias são quase o mesmo vetor, e uma pergunta sem relação ainda marca alto.")
        print(f"Com o {config.EMBEDDING_MODEL}, similaridade alta não garante que o trecho responda certo.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
