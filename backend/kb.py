"""Base de conhecimento das políticas da Quantum Commerce (Lab 2 · Parte 1).

Os documentos vêm da Quantum Commerce API (/api/v1/kb). Baixe para dataset/ com:
    python baixar_kb.py

Pipeline:
    trechos(pasta)  -> lê cada quantum_*.md e divide por "## seção"
    indexar()       -> gera os embeddings dos trechos e grava kb_index/vetores.npy e kb_index/meta.json
    buscar(p, k=3)  -> gera o embedding da pergunta e devolve o top-k por similaridade de cosseno

CLI:
    python kb.py indexar
    python kb.py buscar "Quantos dias tenho para devolver?"

Lembretes para o modelo intfloat/multilingual-e5-small (config.EMBEDDING_MODEL):
  - Trechos da base recebem o prefixo "passage: "; perguntas recebem "query: ".
  - Use normalize_embeddings=True em model.encode(): assim o produto escalar é o cosseno.
  - Use o MESMO modelo na indexação e na busca. Trocou o modelo? Rode indexar de novo.

Dependências: pip install -r requirements-lab2.txt
Importe numpy e sentence_transformers DENTRO das funções, para o backend subir sem elas.
"""

import argparse
import json
import re
import sys
from functools import lru_cache
from pathlib import Path

import config

VETORES_PATH = config.KB_INDEX_DIR / "vetores.npy"
META_PATH = config.KB_INDEX_DIR / "meta.json"

# "## 3.1 Direito de arrependimento: prazo para devolver" -> secao "3.1", titulo "Direito de ..."
_SECAO = re.compile(r"^##\s+(?P<secao>\d+(?:\.\d+)*)\s+(?P<titulo>.+?)\s*$")
# "- Versão: 3.2" e "- Vigência: 2026-01-01" no cabeçalho de cada documento
_CABECALHO = re.compile(r"^-\s*(?P<campo>Versão|Vigência):\s*(?P<valor>.+?)\s*$")


@lru_cache(maxsize=1)
def _modelo():
    """Carrega o modelo de embeddings uma vez só (a primeira carga baixa ~500 MB)."""
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(config.EMBEDDING_MODEL)


@lru_cache(maxsize=1)
def _indice():
    """Carrega vetores.npy e meta.json uma vez só. Rode `python kb.py indexar` se não existirem."""
    import numpy as np

    vetores = np.load(VETORES_PATH)
    with open(META_PATH, encoding="utf-8") as f:
        meta = json.load(f)
    return vetores, meta


def _texto_para_embedding(trecho: dict) -> str:
    # O título da seção entra junto: ele resume o assunto e melhora a busca.
    return f"passage: {trecho['titulo']}. {trecho['texto']}"


def trechos(pasta: Path | str = config.DATASET_DIR) -> list[dict]:
    """Lê os arquivos quantum_*.md da pasta e divide cada um por seção "## ".

    Devolve uma lista de dicionários, um por seção:
        {
            "doc": "quantum_returns.md",
            "secao": "3.1",              # número/título da seção, como aparece no "## "
            "versao": "2.0",             # do cabeçalho do documento
            "vigencia": "2026-01-01",    # do cabeçalho do documento
            "texto": "...conteúdo da seção...",
        }
    """
    resultado = []
    for arquivo in sorted(Path(pasta).glob("quantum_*.md")):
        cabecalho = {"Versão": "", "Vigência": ""}
        atual = None  # seção que está sendo lida

        for linha in arquivo.read_text(encoding="utf-8").splitlines():
            m_secao = _SECAO.match(linha)
            if m_secao:
                atual = {
                    "doc": arquivo.name,
                    "secao": m_secao["secao"],
                    "titulo": m_secao["titulo"],
                    "versao": cabecalho["Versão"],
                    "vigencia": cabecalho["Vigência"],
                    "linhas": [],
                }
                resultado.append(atual)
            elif atual is None:
                m_cab = _CABECALHO.match(linha)  # antes da 1ª seção: cabeçalho do documento
                if m_cab:
                    cabecalho[m_cab["campo"]] = m_cab["valor"]
            else:
                atual["linhas"].append(linha)

    for t in resultado:
        t["texto"] = "\n".join(t.pop("linhas")).strip()
    return resultado


def indexar() -> None:
    """Gera os embeddings de todos os trechos e grava o índice em kb_index/.

    Arquivos gerados:
        kb_index/vetores.npy  -> matriz (n_trechos, dim) com embeddings normalizados
        kb_index/meta.json    -> lista de trechos na mesma ordem das linhas da matriz
    """
    import numpy as np

    ts = trechos()
    if not ts:
        raise FileNotFoundError(f"Nenhum quantum_*.md em {config.DATASET_DIR}. Rode: python baixar_kb.py")

    vetores = _modelo().encode([_texto_para_embedding(t) for t in ts], normalize_embeddings=True)

    config.KB_INDEX_DIR.mkdir(exist_ok=True)
    np.save(VETORES_PATH, vetores.astype("float32"))
    with open(META_PATH, "w", encoding="utf-8") as f:
        json.dump(ts, f, ensure_ascii=False, indent=2)
    _indice.cache_clear()  # o próximo buscar() lê o índice novo
    print(f"{len(ts)} trechos indexados · dimensão {vetores.shape[1]}")


def buscar(pergunta: str, k: int = 3) -> list[dict]:
    """Devolve os k trechos mais parecidos com a pergunta, do maior para o menor score.

    Cada item é o dicionário de meta.json acrescido de "score" (float, cosseno de 0 a 1):
        {"doc": "...", "secao": "...", "versao": "...", "vigencia": "...", "texto": "...", "score": 0.84}
    """
    import numpy as np

    vetores, meta = _indice()
    q = _modelo().encode("query: " + pergunta, normalize_embeddings=True)
    scores = vetores @ q  # vetores normalizados: produto escalar = cosseno

    melhores = np.argsort(-scores)[:k]
    return [{**meta[i], "score": float(scores[i])} for i in melhores]


def _cli() -> int:
    parser = argparse.ArgumentParser(description="Base de conhecimento da Quantum Commerce")
    sub = parser.add_subparsers(dest="comando", required=True)
    sub.add_parser("indexar", help=f"indexa os quantum_*.md de {config.DATASET_DIR}")
    p_buscar = sub.add_parser("buscar", help="busca os trechos mais parecidos com a pergunta")
    p_buscar.add_argument("pergunta")
    p_buscar.add_argument("-k", type=int, default=3)
    args = parser.parse_args()

    try:
        if args.comando == "indexar":
            indexar()
            print(f"Índice gravado em {config.KB_INDEX_DIR} (modelo {config.EMBEDDING_MODEL})")
        else:
            for pos, t in enumerate(buscar(args.pergunta, args.k), start=1):
                marca = "ok " if t["score"] >= config.KB_LIMIAR else "   "
                print(f"{pos}. {marca}{t['score']:.3f}  {t['doc']} · {t['secao']}")
                print(f"   {t['texto'][:160].strip()}...")
            print(f"\n(limiar atual: {config.KB_LIMIAR:.2f})")
    except NotImplementedError as erro:
        print(f"Ainda não implementado. {erro}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(_cli())
