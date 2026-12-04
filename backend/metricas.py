"""Funções de avaliação usadas por calibrar.py e comparar.py (Aula 03). Completo.

Um chunk "acerta" uma pergunta quando é do doc esperado e contém a evidência exigida
(perguntas_teste_v2.json). Comparar pela evidência, e não pela seção, vale para qualquer
estratégia de chunking: um chunk fixo pode começar numa seção e terminar em outra.
"""

import json
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PERGUNTAS_V2 = BASE_DIR / "perguntas_teste_v2.json"
ARMADILHAS = {"excecao", "versao", "tabela", "sem_resposta", "prazos_parecidos", "regra_curta"}


def carregar_perguntas(caminho: Path = PERGUNTAS_V2) -> list[dict]:
    """Lê as perguntas preenchidas. Entradas com "pergunta" vazia são ignoradas com um aviso."""
    todas = json.loads(Path(caminho).read_text(encoding="utf-8"))
    validas = [p for p in todas if p.get("pergunta", "").strip()]
    if len(validas) < len(todas):
        print(f"Aviso: {len(todas) - len(validas)} pergunta(s) em branco em {Path(caminho).name} foram ignoradas.\n")
    for p in validas:
        if p.get("tem_resposta") and not (p.get("doc_esperado") and p.get("evidencia")):
            sys.exit(f"Pergunta {p.get('id')}: tem_resposta=true exige doc_esperado e evidencia.")
        if p.get("armadilha") not in ARMADILHAS:
            sys.exit(f"Pergunta {p.get('id')}: armadilha deve ser uma de {sorted(ARMADILHAS)}.")
    return validas


def normalizar(texto: str) -> str:
    return " ".join(texto.lower().split())


def contexto(chunk: dict) -> str:
    """O texto que vai para o prompt: o pai no parent_child, o próprio chunk nas outras estratégias."""
    return chunk.get("texto_pai") or chunk["texto"]


def acerta(chunk: dict, pergunta: dict) -> bool:
    return (
        bool(pergunta.get("tem_resposta"))
        and chunk["doc"] == pergunta["doc_esperado"]
        and normalizar(pergunta["evidencia"]) in normalizar(contexto(chunk))
    )


def posicao(resultados: list[dict], pergunta: dict) -> int | None:
    """Posição (1, 2, 3...) do primeiro chunk que acerta a pergunta, ou None."""
    return next((i for i, c in enumerate(resultados, start=1) if acerta(c, pergunta)), None)


def tokens(textos: list[str]) -> int:
    """Estimativa de tokens: cerca de 4 caracteres por token."""
    return round(sum(len(t) for t in textos) / 4)


def histograma(grupos: dict[str, list[float]], marcas: str = "#o", passo: float = 0.01) -> list[str]:
    """Histograma ASCII lado a lado: uma linha por faixa de score, uma marca por grupo."""
    todos = [v for valores in grupos.values() for v in valores]
    if not todos:
        return []
    linhas = []
    faixa = int(min(todos) / passo) * passo
    while faixa <= max(todos) + 1e-9:
        barras = []
        for marca, valores in zip(marcas, grupos.values()):
            qtd = sum(1 for v in valores if faixa - 1e-9 <= v < faixa + passo - 1e-9)
            barras.append(f"{marca * qtd:<10}")
        linhas.append(f"  {faixa:.2f} | " + " | ".join(barras))
        faixa += passo
    return linhas
