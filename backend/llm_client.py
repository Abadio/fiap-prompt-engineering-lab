"""Cliente de LLM do agente.

gerar(prompt) recebe o prompt pronto e devolve o texto do modelo, que deve ser um JSON
no formato ChatResponse (o formato é pedido na seção # FORMATO de prompts/agente_v1.md).

Provedores (LLM_PROVIDER no .env):
  - mock: já funciona, sem chave. Devolve um JSON válido para testar o fluxo de ponta a ponta.
  - openai | anthropic | gemini: substitua pelo llm_client.py da Aula 01.
"""

import json
import re

import config

# Lê as tags <doc ...> que como_xml() coloca no prompt, para o mock citar uma fonte de verdade.
_DOC = re.compile(r'<doc id="(?P<doc>[^"]+)" secao="(?P<secao>[^"]+)" score="(?P<score>[\d.]+)"[^>]*>')


def _gerar_mock(prompt: str) -> str:
    docs = _DOC.findall(prompt)
    if docs:
        doc, secao, score = docs[0]
        resposta = {
            "answer": f"[mock] Resposta simulada com base em {doc}, seção {secao}.",
            "sources": [{"doc": doc, "secao": secao, "score": float(score)}],
            "needs_human": False,
            "intent": "politica",
        }
    else:
        resposta = {
            "answer": "[mock] Resposta simulada. Configure LLM_PROVIDER no .env para usar um modelo real.",
            "sources": [],
            "needs_human": False,
            "intent": "outros",
        }
    return json.dumps(resposta, ensure_ascii=False)


# TODO [Lab 2 · Parte 2] Substitua pelo llm_client.py da Aula 01.
# Dica: mantenha a assinatura gerar(prompt) -> str, use config.LLM_API_KEY e config.LLM_MODEL e peça JSON
# (temperature baixa). Se o modelo cercar o JSON com ```json, remova as cercas antes de devolver.
def _gerar_openai(prompt: str) -> str:
    raise NotImplementedError("Lab 2 · Parte 2: substitua pelo llm_client.py da Aula 01 (openai)")


def _gerar_anthropic(prompt: str) -> str:
    raise NotImplementedError("Lab 2 · Parte 2: substitua pelo llm_client.py da Aula 01 (anthropic)")


def _gerar_gemini(prompt: str) -> str:
    raise NotImplementedError("Lab 2 · Parte 2: substitua pelo llm_client.py da Aula 01 (gemini)")


_PROVEDORES = {
    "mock": _gerar_mock,
    "openai": _gerar_openai,
    "anthropic": _gerar_anthropic,
    "gemini": _gerar_gemini,
}


def gerar(prompt: str) -> str:
    """Envia o prompt ao provedor configurado e devolve o texto da resposta."""
    return _PROVEDORES[config.LLM_PROVIDER](prompt)
