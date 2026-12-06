
"""Base de conhecimento das políticas da Quantum Commerce (Lab 2 · Parte 1).

Os documentos vêm da Quantum Commerce API (/api/v1/kb). Baixe para dataset/ com:
    python baixar_kb.py

Pipeline:
    trechos(pasta) -> lê os documentos e divide por seção
    indexar()      -> gera e armazena os embeddings
    buscar(p, k=3) -> recupera os trechos mais relevantes

CLI:
    python kb.py indexar
    python kb.py buscar "Quantos dias tenho para devolver?"
"""

import argparse
import json
import sys
import re
from pathlib import Path
from functools import lru_cache

import config

VETORES_PATH = config.KB_INDEX_DIR / "vetores.npy"
META_PATH = config.KB_INDEX_DIR / "meta.json"


# ============================================================
# IMPLEMENTAÇÃO 1 — CHUNKING DOS DOCUMENTOS
# Lab 2 · Parte 1
# ============================================================

def trechos(pasta: Path | str = config.DATASET_DIR) -> list[dict]:
    """Lê os arquivos Markdown e divide cada documento por seção."""

    resultado = []

    # Percorre os documentos da base em ordem alfabética.
    for arquivo in sorted(Path(pasta).glob("quantum_*.md")):

        # Lê o conteúdo completo do documento.
        conteudo = arquivo.read_text(encoding="utf-8")

        # Separa o cabeçalho das seções do documento.
        partes = re.split(r"^## ", conteudo, flags=re.MULTILINE)
        cabecalho = partes[0]

        # Extrai a versão do documento.
        versao_match = re.search(
            r"^- Versão:\s*(.+)$",
            cabecalho,
            flags=re.MULTILINE
        )

        # Extrai a data de vigência.
        vigencia_match = re.search(
            r"^- Vigência:\s*(.+)$",
            cabecalho,
            flags=re.MULTILINE
        )

        versao = (
            versao_match.group(1).strip()
            if versao_match else ""
        )

        vigencia = (
            vigencia_match.group(1).strip()
            if vigencia_match else ""
        )

        # Processa cada seção individualmente.
        for parte in partes[1:]:

            linhas = parte.strip().splitlines()

            if not linhas:
                continue

            # A primeira linha contém o título da seção.
            titulo = linhas[0].strip()

            # Extrai o número da seção, por exemplo: 3.1.
            secao_match = re.match(r"^(\d+(?:\.\d+)*)", titulo)

            secao = (
                secao_match.group(1)
                if secao_match else titulo
            )

            # Inclui o título no texto para melhorar a busca.
            texto = "\n".join(linhas).strip()

            # Armazena o conteúdo e os metadados.
            resultado.append({
                "doc": arquivo.name,
                "secao": secao,
                "versao": versao,
                "vigencia": vigencia,
                "texto": texto
            })

    return resultado


# ============================================================
# FUNÇÃO AUXILIAR — CARREGAR O MODELO DE EMBEDDINGS
# ============================================================

@lru_cache(maxsize=1)
def _carregar_modelo():
    """Carrega o modelo apenas uma vez por processo."""

    # Importação interna, conforme orientação do professor.
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(config.EMBEDDING_MODEL)


# ============================================================
# IMPLEMENTAÇÃO 2 — INDEXAÇÃO E GERAÇÃO DOS EMBEDDINGS
# Lab 2 · Parte 1
# ============================================================

def indexar() -> None:
    """Gera os embeddings e grava o índice em kb_index/."""

    import numpy as np

    # Obtém todos os chunks da base de conhecimento.
    ts = trechos()

    # Verifica se os documentos foram baixados.
    if not ts:
        raise ValueError(
            "Nenhum trecho encontrado. Execute python baixar_kb.py."
        )

    print(f"Total de trechos encontrados: {len(ts)}")

    # Carrega o modelo configurado no .env.
    modelo = _carregar_modelo()

    # Adiciona o prefixo passage exigido pelo modelo E5.
    textos = [
        "passage: " + t["texto"]
        for t in ts
    ]

    # Gera os embeddings normalizados.
    vetores = modelo.encode(
        textos,
        normalize_embeddings=True,
        show_progress_bar=True
    )

    # Cria a pasta que armazenará o índice.
    config.KB_INDEX_DIR.mkdir(
        parents=True,
        exist_ok=True
    )

    # Salva a matriz de vetores.
    np.save(VETORES_PATH, vetores)

    # Salva os metadados na mesma ordem dos vetores.
    with open(META_PATH, "w", encoding="utf-8") as f:
        json.dump(
            ts,
            f,
            ensure_ascii=False,
            indent=2
        )

    # Limpa o cache caso a base tenha sido reindexada.
    _carregar_indice.cache_clear()

    print(f"Embeddings gerados: {vetores.shape}")


# ============================================================
# FUNÇÃO AUXILIAR — CARREGAR O ÍNDICE
# ============================================================

@lru_cache(maxsize=1)
def _carregar_indice():
    """Carrega os vetores e metadados apenas uma vez por processo."""

    import numpy as np

    # Verifica se o índice já foi criado.
    if not VETORES_PATH.exists() or not META_PATH.exists():
        raise FileNotFoundError(
            "Índice não encontrado. Execute python kb.py indexar."
        )

    # Carrega a matriz de embeddings.
    vetores = np.load(VETORES_PATH)

    # Carrega os metadados dos documentos.
    with open(META_PATH, encoding="utf-8") as f:
        metadados = json.load(f)

    # Confere a correspondência entre vetores e metadados.
    if len(vetores) != len(metadados):
        raise ValueError(
            "Índice inconsistente. Execute python kb.py indexar."
        )

    return vetores, metadados


# ============================================================
# IMPLEMENTAÇÃO 3 — BUSCA SEMÂNTICA
# Lab 2 · Parte 1
# ============================================================

def buscar(pergunta: str, k: int = 3) -> list[dict]:
    """Retorna os k trechos mais semelhantes à pergunta."""

    import numpy as np

    if k <= 0:
        return []

    # Carrega os vetores e os metadados.
    vetores, metadados = _carregar_indice()

    # Utiliza o mesmo modelo empregado na indexação.
    modelo = _carregar_modelo()

    # Gera o embedding da pergunta com o prefixo query.
    q = modelo.encode(
        "query: " + pergunta,
        normalize_embeddings=True
    )

    # Calcula a similaridade de cosseno.
    # Como os vetores estão normalizados,
    # o produto escalar equivale ao cosseno.
    scores = vetores @ q

    # Ordena os scores do maior para o menor.
    indices = np.argsort(-scores)[:k]

    resultados = []

    # Recupera os metadados dos trechos selecionados.
    for indice in indices:

        trecho = dict(metadados[indice])

        # Converte o score NumPy para float do Python.
        trecho["score"] = float(scores[indice])

        resultados.append(trecho)

    return resultados


# ============================================================
# INTERFACE DE LINHA DE COMANDO
# Estrutura original do professor
# ============================================================

def _cli() -> int:
    parser = argparse.ArgumentParser(
        description="Base de conhecimento da Quantum Commerce"
    )

    sub = parser.add_subparsers(
        dest="comando",
        required=True
    )

    sub.add_parser(
        "indexar",
        help=f"indexa os quantum_*.md de {config.DATASET_DIR}"
    )

    p_buscar = sub.add_parser(
        "buscar",
        help="busca os trechos mais parecidos com a pergunta"
    )

    p_buscar.add_argument("pergunta")
    p_buscar.add_argument("-k", type=int, default=3)

    args = parser.parse_args()

    try:
        if args.comando == "indexar":
            indexar()

            print(
                f"Índice gravado em {config.KB_INDEX_DIR} "
                f"(modelo {config.EMBEDDING_MODEL})"
            )

        else:
            for pos, t in enumerate(
                buscar(args.pergunta, args.k),
                start=1
            ):
                marca = (
                    "ok " if t["score"] >= config.KB_LIMIAR
                    else "   "
                )

                print(
                    f"{pos}. {marca}{t['score']:.3f}  "
                    f"{t['doc']} · {t['secao']}"
                )

                print(f"   {t['texto'][:160].strip()}...")

            print(f"\n(limiar atual: {config.KB_LIMIAR:.2f})")

    except NotImplementedError as erro:
        print(f"Ainda não implementado. {erro}")
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(_cli())
