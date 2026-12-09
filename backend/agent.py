"""Orquestração do Quantum Knowledge Agent.

Fluxo completo:

    1. ROTEAR    -> Identifica a intenção da pergunta.
    2. BUSCAR    -> Recupera evidências da base de conhecimento.
    3. CONSULTAR -> Consulta pedidos e entregas na API Quantum.
    4. GERAR     -> Monta o prompt e consulta o LLM.
    5. VALIDAR   -> Valida a resposta e as fontes utilizadas.
"""

import json
import logging

from pathlib import Path
from xml.sax.saxutils import escape

import httpx

import config
import router
import kb
import kb_backend  # Aula 03: escolhe v1 (memória) ou v2 (Qdrant) pelo KB_BACKEND
import quantum_client
import llm_client

from schemas import ChatRequest, ChatResponse, Fonte


# Configuração dos logs do agente.
logger = logging.getLogger("agent")


# Score mínimo de similaridade para aceitar uma evidência.
LIMIAR = config.KB_LIMIAR


# Resposta fixa para tentativas de burlar as regras.
RECUSA = (
    "Não posso fazer isso. Posso ajudar com dúvidas sobre pedidos, "
    "trocas, devoluções, garantia e outras políticas "
    "da Quantum Commerce."
)


# Resposta fixa quando não há evidências suficientes.
CONFIRMAR = (
    "Não encontrei essa informação nas políticas da Quantum Commerce. "
    "Vou encaminhar para um atendente humano confirmar com você."
)


# Resposta para perguntas fora do escopo.
FORA_ESCOPO = (
    "Posso ajudar com dúvidas sobre pedidos, entregas, pagamentos, "
    "trocas, devoluções e garantias da Quantum Commerce."
)


# Caminho do modelo de prompt utilizado pelo agente.
PROMPT_PATH = (
    Path(__file__).resolve().parent
    / "prompts"
    / "agente_v1.md"
)


# ============================================================
# FUNÇÃO AUXILIAR — CONVERTER TRECHOS PARA XML
# ============================================================

def como_xml(trechos: list[dict]) -> str:
    """Converte os trechos recuperados da KB em XML."""

    documentos = []

    for trecho in trechos:

        doc = escape(
            str(trecho["doc"]),
            {'"': "&quot;"}
        )

        secao = escape(
            str(trecho["secao"]),
            {'"': "&quot;"}
        )

        score = float(trecho["score"])

        # Aula 03: versão e status do trecho (o v1 não tem status; tudo nele é vigente).
        versao = escape(
            str(trecho.get("versao", "")),
            {'"': "&quot;"}
        )

        status = escape(
            str(trecho.get("status", "vigente")),
            {'"': "&quot;"}
        )

        texto = escape(str(trecho["texto"]))

        documentos.append(
            f'<doc id="{doc}" '
            f'secao="{secao}" '
            f'score="{score:.2f}" '
            f'versao="{versao}" '
            f'status="{status}">'
            f'{texto}</doc>'
        )

    return "\n".join(documentos)


# ============================================================
# FUNÇÃO PRINCIPAL — RESPONDER AO CLIENTE
# ============================================================

def responder(req: ChatRequest) -> ChatResponse:
    """Orquestra o atendimento e retorna um ChatResponse."""

    # Inicializa as variáveis utilizadas durante o fluxo.
    trechos = []
    dados_pedido = {}

    # ========================================================
    # ETAPA 1 — ROTEAR
    # ========================================================
    # Identifica a intenção da mensagem original do cliente.

    intent = router.rotear(req.message)

    logger.info(
        "Intenção identificada: %s",
        intent
    )

    # Interrompe tentativas de manipulação das instruções.
    if intent == "recusa":

        return ChatResponse(
            answer=RECUSA,
            sources=[],
            needs_human=True,
            intent="recusa",
        )

    # Aula 03 (v2): o roteador por palavras-chave não conhece termos novos da base
    # (ex.: "Quantum Care", "seller", "recondicionado") e mandava essas perguntas para
    # "outros", sem buscar. No v2, "outros" consulta a base antes de desistir: se algum
    # trecho vigente passa do limiar, a pergunta segue como "politica".
    if intent == "outros" and config.KB_BACKEND == "qdrant":

        if any(
            trecho["score"] >= LIMIAR
            for trecho in kb_backend.buscar(req.message)
        ):
            logger.info(
                "Roteador disse 'outros', mas a base tem evidência: segue como 'politica'."
            )
            intent = "politica"

    # Trata mensagens fora do escopo do atendimento.
    if intent == "outros":

        return ChatResponse(
            answer=FORA_ESCOPO,
            sources=[],
            needs_human=False,
            intent="outros",
        )

    # ========================================================
    # ETAPA 2 — BUSCAR
    # ========================================================
    # Recupera evidências da base de conhecimento quando
    # a pergunta envolve políticas comerciais.

    if intent in ("politica", "ambos"):

        # Utiliza inicialmente a mensagem original.
        pergunta_kb = req.message

        # ----------------------------------------------------
        # QUERY REWRITING — MELHORIA DA BUSCA SEMÂNTICA
        # ----------------------------------------------------
        # Quando a intenção é "ambos", substitui o número
        # do pedido pela palavra "produto".
        #
        # Exemplo:
        # Original:
        # O ORD-2026-10005 chegou com chiado. Posso trocar?
        #
        # Consulta à KB:
        # O produto chegou com chiado. Posso trocar?
        #
        # O identificador do pedido não contribui para
        # encontrar políticas comerciais e pode reduzir
        # o score de similaridade.
        #
        # A mensagem original permanece preservada para
        # consultar a API e gerar a resposta final.

        if intent == "ambos":

            pergunta_kb = router.PEDIDO.sub(
                "produto",
                pergunta_kb,
            )

        logger.info(
            "Pergunta original: %s",
            req.message,
        )

        logger.info(
            "Pergunta utilizada na KB: %s",
            pergunta_kb,
        )

        # Recupera os trechos mais relevantes: v1 (kb.buscar, k=3) ou v2 (Qdrant,
        # KB_TOP_K, só vigentes), conforme o KB_BACKEND do .env.
        resultados = kb_backend.buscar(
            pergunta_kb,
        )

        # Filtra os trechos pelo limiar de similaridade.
        trechos = [
            trecho
            for trecho in resultados
            if trecho["score"] >= LIMIAR
        ]

        logger.info(
            "Trechos aceitos: %s de %s",
            len(trechos),
            len(resultados),
        )

        # Registra os documentos e scores recuperados.
        for trecho in resultados:

            logger.info(
                "Documento: %s | Seção: %s | Score: %.4f",
                trecho["doc"],
                trecho["secao"],
                trecho["score"],
            )

        # Sem evidências suficientes, não consulta o LLM.
        if not trechos:

            return ChatResponse(
                answer=CONFIRMAR,
                sources=[],
                needs_human=True,
                intent=intent,
            )

    # ========================================================
    # ETAPA 3 — CONSULTAR
    # ========================================================
    # Consulta a API Quantum Commerce quando a pergunta
    # envolve um pedido ou uma combinação de pedido e política.

    if intent in ("pedido", "ambos"):

        # Extrai o número do pedido da mensagem original.
        numero_encontrado = router.PEDIDO.search(
            req.message
        )

        if not numero_encontrado:

            return ChatResponse(
                answer=(
                    "Para consultar seu pedido, preciso "
                    "que você informe o número do pedido."
                ),
                sources=[],
                needs_human=False,
                intent=intent,
            )

        numero = numero_encontrado.group()

        logger.info(
            "Consultando pedido: %s",
            numero,
        )

        try:

            # Consulta os dados do pedido.
            pedido = quantum_client.consultar_pedido(
                numero
            )

            # Consulta os dados de envio.
            try:

                envio = quantum_client.consultar_envio(
                    numero
                )

            except quantum_client.EnvioNaoEncontrado:

                # Um pedido pode existir sem possuir envio.
                envio = None

                logger.info(
                    "Pedido %s ainda não possui envio.",
                    numero,
                )

            # Organiza os dados transacionais para o prompt.
            dados_pedido = {
                "pedido": pedido,
                "envio": envio,
            }

            logger.info(
                "Consulta à API Quantum realizada com sucesso."
            )

        except quantum_client.PedidoNaoEncontrado:

            logger.warning(
                "Pedido não encontrado: %s",
                numero,
            )

            return ChatResponse(
                answer=(
                    f"Não encontrei o pedido {numero}. "
                    "Verifique se o número informado está correto."
                ),
                sources=[],
                needs_human=False,
                intent=intent,
            )

        except (httpx.HTTPError, LookupError):

            logger.exception(
                "Falha ao consultar o pedido %s",
                numero,
            )

            return ChatResponse(
                answer=(
                    "Não consegui consultar os dados "
                    "do seu pedido neste momento. "
                    "Vou encaminhar sua solicitação "
                    "para um atendente humano."
                ),
                sources=[],
                needs_human=True,
                intent=intent,
            )

    # ========================================================
    # ETAPA 4 — GERAR
    # ========================================================
    # Monta o prompt com os documentos recuperados,
    # os dados da API e a pergunta original do cliente.

    # agente_v1.md ou agente_v2.md, conforme o KB_BACKEND do .env.
    modelo_prompt = kb_backend.prompt_path().read_text(
        encoding="utf-8"
    )

    prompt = modelo_prompt.format(

        documentos=como_xml(trechos),

        dados_pedido=escape(
            json.dumps(
                dados_pedido,
                ensure_ascii=False,
            )
        ),

        pergunta=escape(req.message),
    )

    logger.info(
        "Enviando prompt ao LLM."
    )

    # Consulta o modelo de linguagem configurado no .env.
    saida_llm = llm_client.gerar(prompt)

    logger.info(
        "Resposta recebida do LLM."
    )

    # Registra informações retornadas pelo modelo
    # para facilitar a análise durante os testes.

    try:

        resposta_json = json.loads(saida_llm)

        if isinstance(resposta_json, dict):

            logger.info(
                "Fontes retornadas pelo LLM: %s",
                resposta_json.get("sources"),
            )

            logger.info(
                "Intenção retornada pelo LLM: %s",
                resposta_json.get("intent"),
            )

            logger.info(
                "Needs_human retornado pelo LLM: %s",
                resposta_json.get("needs_human"),
            )

    except json.JSONDecodeError:

        logger.warning(
            "O LLM retornou um JSON inválido."
        )

    # ========================================================
    # ETAPA 5 — VALIDAR
    # ========================================================
    # Valida o JSON retornado pelo LLM de acordo com
    # o contrato ChatResponse definido em schemas.py.

    resposta = ChatResponse.model_validate_json(
        saida_llm
    )

    # Cria um mapa das evidências realmente recuperadas.
    evidencias = {
        (
            trecho["doc"],
            trecho["secao"],
        ): float(trecho["score"])

        for trecho in trechos
    }

    fontes_validadas = []

    # Verifica se cada documento e seção citados pelo
    # LLM realmente estão presentes nas evidências.

    for fonte in resposta.sources:

        chave = (
            fonte.doc,
            fonte.secao,
        )

        # Impede a utilização de fontes inventadas.
        if chave not in evidencias:

            logger.warning(
                "Fonte inválida retornada pelo LLM: %s | %s",
                fonte.doc,
                fonte.secao,
            )

            return ChatResponse(
                answer=CONFIRMAR,
                sources=[],
                needs_human=True,
                intent=intent,
            )

        # Utiliza o score real calculado pela KB,
        # nunca o score informado pelo LLM.
        fontes_validadas.append(

            Fonte(
                doc=fonte.doc,
                secao=fonte.secao,
                score=evidencias[chave],
            )
        )

    # Perguntas sobre políticas devem possuir fontes
    # verificáveis, salvo quando encaminhadas a um humano.

    if intent in ("politica", "ambos"):

        if not fontes_validadas and not resposta.needs_human:

            logger.warning(
                "Resposta de política sem fontes válidas."
            )

            return ChatResponse(
                answer=CONFIRMAR,
                sources=[],
                needs_human=True,
                intent=intent,
            )

    # Consultas exclusivamente transacionais não possuem
    # referências documentais da base de conhecimento.

    if intent == "pedido":

        fontes_validadas = []

    # Substitui as fontes do LLM pelas fontes verificadas.
    resposta.sources = fontes_validadas

    # Preserva a intenção determinada pelo roteador.
    resposta.intent = intent

    logger.info(
        "Resposta validada com sucesso."
    )

    logger.info(
        "Intenção final: %s | Fontes: %s | Needs_human: %s",
        resposta.intent,
        len(resposta.sources),
        resposta.needs_human,
    )

    return resposta