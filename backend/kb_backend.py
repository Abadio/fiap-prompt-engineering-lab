"""Ponte entre o agent.py do grupo e o agente v2 (Aula 03 · Lab 1 · Parte 2). Completo.

O agent.py é de cada grupo (Aula 02), por isso a Aula 03 não mexe nele. Para ligar o v2, o
grupo troca duas chamadas no próprio agent.py (veja a seção 18 do README):

    Etapa 2:  kb.buscar(req.message, k=3)       ->  kb_backend.buscar(req.message)
    Etapa 4:  PROMPT_PATH.read_text(...)         ->  kb_backend.prompt_path().read_text(...)

Quem decide entre v1 e v2 é o KB_BACKEND do .env:

| KB_BACKEND | buscar()                                          | prompt_path()          |
|------------|---------------------------------------------------|------------------------|
| memoria    | kb.buscar(pergunta, k=3), o v1 do grupo           | prompts/agente_v1.md   |
| qdrant     | kb_qdrant.buscar(pergunta, KB_TOP_K, só vigentes) | prompts/agente_v2.md   |
"""

from pathlib import Path

import config

PROMPTS = Path(__file__).resolve().parent / "prompts"
PROMPT_V1 = PROMPTS / "agente_v1.md"
PROMPT_V2 = PROMPTS / "agente_v2.md"


def buscar(pergunta: str) -> list[dict]:
    """Etapa 2 do agente: v1 em memória ou v2 no Qdrant, conforme o KB_BACKEND."""
    if config.KB_BACKEND == "qdrant":
        import kb_qdrant  # só o v2 precisa do qdrant-client

        return kb_qdrant.buscar(pergunta, k=config.KB_TOP_K, filtro_vigente=True)
    import kb

    return kb.buscar(pergunta, k=3)


def prompt_path() -> Path:
    """Etapa 4 do agente: o prompt v1 ou o v2, conforme o KB_BACKEND."""
    if config.KB_BACKEND != "qdrant":
        return PROMPT_V1
    if "TODO [Aula 03" in PROMPT_V2.read_text(encoding="utf-8"):
        raise NotImplementedError(
            "Aula 03 · Lab 1 · Parte 2: copie o seu agente_v1.md para prompts/agente_v2.md e escreva a regra de vigência"
        )
    return PROMPT_V2
