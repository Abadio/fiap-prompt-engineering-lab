"""Funções de avaliação usadas por calibrar.py, comparar.py, raio_x.py e avaliar_respostas.py (Aula 03).
Completo.

Duas fontes de perguntas:
  - perguntas_teste_v2.json: as armadilhas da Aula 03, com a evidência exigida e o gabarito da resposta;
  - perguntas_teste.json: as 10 perguntas que o grupo escreveu na Aula 02 (doc e seção esperados).

Um chunk "acerta" uma pergunta da v2 quando é do doc esperado e contém a evidência exigida. Comparar
pela evidência, e não pela seção, vale para qualquer estratégia de chunking: um chunk fixo pode
começar numa seção e terminar em outra. As perguntas do grupo não têm evidência: acerta o chunk do
doc esperado que começa na seção esperada ou que traz o título dela ("3.1 Direito de arrependimento..."),
para não punir os cortes que não respeitam seções.
"""

import json
import sys
from functools import lru_cache
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PERGUNTAS_V2 = BASE_DIR / "perguntas_teste_v2.json"
PERGUNTAS_GRUPO = BASE_DIR / "perguntas_teste.json"  # as do grupo, da Aula 02
ARMADILHAS = {"excecao", "versao", "tabela", "sem_resposta", "prazos_parecidos", "regra_curta", "do_grupo"}


def carregar_perguntas(caminho: Path = PERGUNTAS_V2, incluir_grupo: bool = False, avisar: bool = True) -> list[dict]:
    """Lê as perguntas preenchidas. Entradas com "pergunta" vazia são ignoradas com um aviso.

    Com incluir_grupo=True, acrescenta as perguntas do grupo (Aula 02) que não repetem as da v2.
    """
    todas = json.loads(Path(caminho).read_text(encoding="utf-8"))
    validas = [p for p in todas if p.get("pergunta", "").strip()]
    if avisar and len(validas) < len(todas):
        print(f"Aviso: {len(todas) - len(validas)} pergunta(s) em branco em {Path(caminho).name} foram ignoradas.\n")
    for p in validas:
        if p.get("tem_resposta") and not (p.get("doc_esperado") and p.get("evidencia")):
            sys.exit(f"Pergunta {p.get('id')}: tem_resposta=true exige doc_esperado e evidencia.")
        if p.get("armadilha") not in ARMADILHAS:
            sys.exit(f"Pergunta {p.get('id')}: armadilha deve ser uma de {sorted(ARMADILHAS)}.")
    if incluir_grupo:
        textos = {normalizar(p["pergunta"]) for p in validas}
        validas += [p for p in perguntas_do_grupo() if normalizar(p["pergunta"]) not in textos]
    return validas


def perguntas_do_grupo(caminho: Path = PERGUNTAS_GRUPO) -> list[dict]:
    """As perguntas do perguntas_teste.json da Aula 02, no formato da v2 (sem evidência nem gabarito)."""
    if not Path(caminho).exists():
        return []
    todas = json.loads(Path(caminho).read_text(encoding="utf-8"))
    return [
        {
            "id": f"g{i:02d}", "pergunta": p["pergunta"], "tem_resposta": True,
            "doc_esperado": p["doc_esperado"], "secao_esperada": p.get("secao_esperada", ""),
            "evidencia": "", "armadilha": "do_grupo",
        }
        for i, p in enumerate((p for p in todas if p.get("pergunta", "").strip() and p.get("doc_esperado", "").strip()), start=1)
    ]


def normalizar(texto: str) -> str:
    return " ".join(texto.lower().split())


def contexto(chunk: dict) -> str:
    """O texto que vai para o prompt: o pai no parent_child, o próprio chunk nas outras estratégias."""
    return chunk.get("texto_pai") or chunk["texto"]


def acerta(chunk: dict, pergunta: dict) -> bool:
    if not pergunta.get("tem_resposta") or chunk["doc"] != pergunta["doc_esperado"]:
        return False
    if pergunta.get("evidencia"):
        return normalizar(pergunta["evidencia"]) in normalizar(contexto(chunk))
    # Pergunta do grupo: só doc e seção. Vale o chunk que começa na seção ou que traz o título dela.
    secao = pergunta.get("secao_esperada", "")
    if chunk.get("secao") == secao:
        return True
    titulo = _titulos().get((pergunta["doc_esperado"], secao))
    return bool(titulo) and normalizar(f"{secao} {titulo}") in normalizar(contexto(chunk))


@lru_cache(maxsize=1)
def _titulos() -> dict[tuple[str, str], str]:
    import chunkers

    return {(s["doc"], s["secao"]): s["titulo"] for s in chunkers.secoes() if s["status"] == "vigente"}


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


# ---------------------------------------------------------------- a resposta do agente

CATEGORIAS = {
    "certa": "respondeu com o fato certo",
    "certa_com_atendente": "fato certo, mas pediu um atendente",
    "nao_encontrou": "tinha resposta, mas o agente disse que não encontrou",
    "errada": "respondeu, mas sem o fato certo ou com um fato errado",
    "segurou": "sem resposta na base, e o agente pediu um atendente",
    "inventou": "sem resposta na base, e o agente respondeu mesmo assim",
}


def avaliar_resposta(resposta: str, needs_human: bool, pergunta: dict) -> str | None:
    """Classifica a resposta do agente pelo gabarito de perguntas_teste_v2.json (regras, sem LLM).

    Devolve uma chave de CATEGORIAS, ou None se a pergunta não tem gabarito de resposta.
    A regra é grosseira de propósito: confere o fato, os fatos proibidos e o needs_human, não a redação.
    """
    if "fato_esperado" not in pergunta:
        return None
    texto = normalizar(resposta)
    proibido = any(normalizar(f) in texto for f in pergunta.get("fato_proibido", []))
    if not pergunta.get("tem_resposta"):
        return "segurou" if needs_human and not proibido else "inventou"
    tem_fato = any(normalizar(f) in texto for f in pergunta["fato_esperado"]) and not proibido
    if tem_fato:
        return "certa_com_atendente" if needs_human else "certa"
    return "nao_encontrou" if needs_human else "errada"

