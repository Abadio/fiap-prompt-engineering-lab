"""Cliente de LLM do Quantum Knowledge Agent.

gerar(prompt) recebe o prompt pronto e devolve o texto do modelo,
que deve ser um JSON no formato ChatResponse.

Provedores (LLM_PROVIDER no .env):

    - mock: resposta simulada, sem chave.
    - openai: integração com o FIAP AI Gateway.
    - anthropic: implementação opcional.
    - gemini: implementação opcional.

Lab 2 · Parte 2.
"""

import json
import re
import logging
import time

import config


# ============================================================
# CONFIGURAÇÕES DO CLIENTE LLM
# ============================================================

logger = logging.getLogger("llm_client")


# Tempo limite configurado para a comunicação com o LLM.
TIMEOUT_S = 50.0


# Número de tentativas automáticas adicionais.
MAX_RETRIES = 0


# Limite de tokens gerados na resposta.
# Aula 03: 1500 cortava a resposta do fiap-fast na pergunta que junta pedido e política
# (prompt v2 mais longo + dados do pedido): "interrompida pelo limite de tokens".
MAX_TOKENS = 3000


# Temperatura baixa para respostas mais consistentes.
TEMPERATURE = 0.1


# Identifica as tags dos documentos recuperados da KB.
# Utilizado pelo provedor mock para citar fontes reais.
_DOC = re.compile(
    r'<doc id="(?P<doc>[^"]+)" '
    r'secao="(?P<secao>[^"]+)" '
    r'score="(?P<score>[\d.]+)"[^>]*>'
)


# ============================================================
# PROVEDOR MOCK
# Implementação original do professor
# ============================================================

def _gerar_mock(prompt: str) -> str:

    docs = _DOC.findall(prompt)

    if docs:

        doc, secao, score = docs[0]

        resposta = {
            "answer": (
                f"[mock] Resposta simulada com base "
                f"em {doc}, seção {secao}."
            ),
            "sources": [
                {
                    "doc": doc,
                    "secao": secao,
                    "score": float(score),
                }
            ],
            "needs_human": False,
            "intent": "politica",
        }

    else:

        resposta = {
            "answer": (
                "[mock] Resposta simulada. "
                "Configure LLM_PROVIDER no .env "
                "para usar um modelo real."
            ),
            "sources": [],
            "needs_human": False,
            "intent": "outros",
        }

    return json.dumps(
        resposta,
        ensure_ascii=False,
    )


# ============================================================
# FUNÇÃO AUXILIAR — LIMPAR A RESPOSTA DO LLM
# ============================================================

def _limpar_resposta(texto: str) -> str:
    """Remove cercas Markdown que possam envolver o JSON."""

    if not texto or not texto.strip():

        raise ValueError(
            "O LLM retornou uma resposta vazia."
        )

    texto = texto.strip()

    # Remove a abertura de bloco Markdown.
    texto = re.sub(
        r"^```(?:json)?\s*",
        "",
        texto,
        flags=re.IGNORECASE,
    )

    # Remove o fechamento de bloco Markdown.
    texto = re.sub(
        r"\s*```$",
        "",
        texto,
    )

    texto = texto.strip()

    if not texto:

        raise ValueError(
            "A resposta do LLM ficou vazia após a limpeza."
        )

    return texto


# ============================================================
# PROVEDOR OPENAI
# Integração com o FIAP AI Gateway
# Lab 2 · Parte 2
# ============================================================

def _gerar_openai(prompt: str) -> str:

    # Importa o SDK somente quando necessário.
    from openai import (
        OpenAI,
        APITimeoutError,
        APIConnectionError,
        APIStatusError,
    )

    # ========================================================
    # ETAPA 1 — VALIDAR CONFIGURAÇÕES
    # ========================================================

    if not config.LLM_API_KEY:

        raise ValueError(
            "LLM_API_KEY não configurada no .env."
        )

    if not config.LLM_MODEL:

        raise ValueError(
            "LLM_MODEL não configurado no .env."
        )

    if not config.LLM_BASE_URL:

        raise ValueError(
            "LLM_BASE_URL não configurada no .env."
        )

    # ========================================================
    # ETAPA 2 — REGISTRAR INFORMAÇÕES DA REQUISIÇÃO
    # ========================================================

    logger.info(
        "Iniciando comunicação com o FIAP AI Gateway."
    )

    logger.info(
        "Modelo utilizado: %s",
        config.LLM_MODEL,
    )

    logger.info(
        "Timeout configurado: %.1f segundos",
        TIMEOUT_S,
    )

    logger.info(
        "Máximo de tokens da resposta: %s",
        MAX_TOKENS,
    )

    logger.info(
        "Tamanho do prompt enviado: %s caracteres",
        len(prompt),
    )

    # Inicia a medição do tempo de processamento.
    inicio = time.perf_counter()

    # ========================================================
    # ETAPA 3 — INICIALIZAR O CLIENTE E CONSULTAR O LLM
    # ========================================================

    try:

        # O gerenciador de contexto fecha a conexão
        # automaticamente ao finalizar a operação.
        with OpenAI(
            api_key=config.LLM_API_KEY,
            base_url=config.LLM_BASE_URL,
            timeout=TIMEOUT_S,
            max_retries=MAX_RETRIES,
        ) as cliente:

            # Envia o prompt ao modelo configurado.
            resposta = cliente.chat.completions.create(

                model=config.LLM_MODEL,

                messages=[
                    {
                        "role": "user",
                        "content": prompt,
                    }
                ],

                temperature=TEMPERATURE,

                max_tokens=MAX_TOKENS,

                # Define também o timeout da requisição.
                timeout=TIMEOUT_S,
            )

        # Calcula o tempo gasto na comunicação.
        tempo_total = time.perf_counter() - inicio

        logger.info(
            "Resposta recebida do Gateway em %.2f segundos.",
            tempo_total,
        )

        # ====================================================
        # ETAPA 4 — EXTRAIR E VALIDAR O CONTEÚDO
        # ====================================================

        if not resposta.choices:

            raise ValueError(
                "O LLM não retornou nenhuma resposta."
            )

        escolha = resposta.choices[0]

        texto = escolha.message.content

        logger.info(
            "Motivo de finalização: %s",
            escolha.finish_reason,
        )

        # Evita processar respostas interrompidas
        # pelo limite de tokens.
        if escolha.finish_reason == "length":

            raise ValueError(
                "A resposta do LLM foi interrompida "
                "pelo limite de tokens."
            )

        # Remove Markdown, caso esteja presente.
        texto = _limpar_resposta(texto)

        logger.info(
            "Tamanho da resposta: %s caracteres",
            len(texto),
        )

        # ====================================================
        # ETAPA 5 — REGISTRAR CONSUMO DE TOKENS
        # ====================================================

        uso = getattr(resposta, "usage", None)

        if uso:

            logger.info(
                "Tokens de entrada: %s",
                uso.prompt_tokens,
            )

            logger.info(
                "Tokens de saída: %s",
                uso.completion_tokens,
            )

            logger.info(
                "Total de tokens: %s",
                uso.total_tokens,
            )

        # Retorna o conteúdo para validação no agent.py.
        return texto

    # ========================================================
    # TRATAMENTO DE ERROS — TIMEOUT
    # ========================================================

    except APITimeoutError:

        tempo_total = time.perf_counter() - inicio

        logger.error(
            "Timeout na comunicação com o FIAP AI Gateway. "
            "Tempo decorrido: %.2f segundos.",
            tempo_total,
        )

        # Propaga a exceção para o tratamento do backend.
        raise

    # ========================================================
    # TRATAMENTO DE ERROS — CONEXÃO
    # ========================================================

    except APIConnectionError:

        tempo_total = time.perf_counter() - inicio

        logger.error(
            "Falha de conexão com o FIAP AI Gateway. "
            "Tempo decorrido: %.2f segundos.",
            tempo_total,
        )

        raise

    # ========================================================
    # TRATAMENTO DE ERROS — STATUS HTTP
    # ========================================================

    except APIStatusError as erro:

        logger.error(
            "Erro HTTP retornado pelo FIAP AI Gateway: %s",
            erro.status_code,
        )

        raise


# ============================================================
# PROVEDOR ANTHROPIC
# Implementação opcional
# ============================================================

def _gerar_anthropic(prompt: str) -> str:

    raise NotImplementedError(
        "Lab 2 · Parte 2: implemente o provedor Anthropic."
    )


# ============================================================
# PROVEDOR GEMINI
# Implementação opcional
# ============================================================

def _gerar_gemini(prompt: str) -> str:

    raise NotImplementedError(
        "Lab 2 · Parte 2: implemente o provedor Gemini."
    )


# ============================================================
# SELEÇÃO DO PROVEDOR
# ============================================================

_PROVEDORES = {

    "mock": _gerar_mock,

    "openai": _gerar_openai,

    "anthropic": _gerar_anthropic,

    "gemini": _gerar_gemini,
}


# ============================================================
# INTERFACE PÚBLICA
# ============================================================

def gerar(prompt: str) -> str:
    """Envia o prompt ao provedor configurado no .env."""

    logger.info(
        "Provedor LLM selecionado: %s",
        config.LLM_PROVIDER,
    )

    return _PROVEDORES[config.LLM_PROVIDER](prompt)