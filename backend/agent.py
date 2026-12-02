"""Orquestração do Quantum Knowledge Agent.

Fluxo completo:

    1. rotear    -> router.rotear(mensagem) decide: pedido, politica, ambos, recusa ou outros
    2. buscar    -> kb.buscar(pergunta) traz os trechos das políticas com score
    3. consultar -> quantum_client.consultar_pedido(numero) e consultar_envio(numero) trazem os dados reais
    4. gerar     -> monta o prompt de prompts/agente_v1.md e chama llm_client.gerar(prompt)
    5. validar   -> confere o JSON do LLM contra o ChatResponse antes de devolver ao front
"""

import json
import logging
from html import escape
from pathlib import Path

import httpx
from pydantic import ValidationError

import config
import kb
import llm_client
import quantum_client
import router
from schemas import ChatRequest, ChatResponse, Fonte

logger = logging.getLogger("quantum.agent")

# Score mínimo de similaridade para aceitar um trecho como evidência (Lab 2 · Parte 1 ajuda a escolher).
LIMIAR = config.KB_LIMIAR

# Resposta fixa para tentativas de burlar as regras (intent "recusa").
RECUSA = (
    "Não posso fazer isso. Posso ajudar com dúvidas sobre pedidos, trocas, "
    "devoluções, garantia e outras políticas da Quantum Commerce."
)

# Resposta fixa quando não há evidência suficiente (needs_human = true).
CONFIRMAR = (
    "Não encontrei essa informação nas políticas da Quantum Commerce. "
    "Vou encaminhar para um atendente humano confirmar com você."
)

# Respostas fixas da Etapa 3 (pedido), para o LLM não improvisar nesses casos.
PEDIR_NUMERO = (
    "Para eu consultar o seu pedido, me informe o número dele no formato ORD-AAAA-NNNNN "
    "(por exemplo, ORD-2026-10005)."
)
PEDIDO_INEXISTENTE = (
    "Não encontrei o pedido {numero}. Confira se o número está correto, no formato ORD-AAAA-NNNNN, "
    "e me envie de novo."
)
API_FORA = (
    "Não consegui consultar o pedido agora. Vou encaminhar para um atendente humano verificar "
    "e retornar para você."
)

# Modelo do prompt. É usado com .format(documentos=..., dados_pedido=..., pergunta=...).
PROMPT_PATH = Path(__file__).resolve().parent / "prompts" / "agente_v1.md"

# Campos que não precisam ir para o LLM (dado pessoal/interno, regra 3 do prompt).
CAMPOS_INTERNOS = {"customer_id"}


def como_xml(trechos: list[dict]) -> str:
    """Converte os trechos devolvidos por kb.buscar() em XML para o bloco <documentos> do prompt.

    Cada trecho vira uma linha no formato:

        <doc id="quantum_returns.md" secao="3.1" score="0.84">texto do trecho</doc>

    Score com 2 casas decimais. Lista vazia vira string vazia.
    """
    linhas = []
    for t in trechos:
        texto = escape(t["texto"], quote=False)  # um "<" no texto não pode abrir uma tag falsa
        titulo = escape(t.get("titulo", ""), quote=False)
        corpo = f"{titulo}. {texto}" if titulo else texto
        linhas.append(f'<doc id="{t["doc"]}" secao="{t["secao"]}" score="{t["score"]:.2f}">{corpo}</doc>')
    return "\n".join(linhas)


def _consultar(numero: str) -> dict:
    """Etapa 3: pedido + envio. Lança PedidoNaoEncontrado ou httpx.HTTPError."""
    pedido = {k: v for k, v in quantum_client.consultar_pedido(numero).items() if k not in CAMPOS_INTERNOS}
    try:
        envio = quantum_client.consultar_envio(numero)
    except quantum_client.EnvioNaoEncontrado:
        envio = {"observacao": "O pedido ainda não foi enviado: não há envio nem código de rastreio."}
    return {"pedido": pedido, "envio": envio}


def _validar(saida: str, trechos: list[dict], intent_rota: str) -> ChatResponse:
    """Etapa 5: não confia cegamente no LLM."""
    try:
        resposta = ChatResponse.model_validate_json(saida)
    except ValidationError:
        logger.warning("JSON inválido do LLM: %r", saida[:500])
        return ChatResponse(answer=CONFIRMAR, needs_human=True, intent=intent_rota)

    # Fontes: só as que vieram da busca (mesmo doc e secao), com o score real do kb.
    reais = {(t["doc"], t["secao"]): t["score"] for t in trechos}
    fontes, vistas = [], set()
    for f in resposta.sources:
        chave = (f.doc, f.secao)
        if chave in reais and chave not in vistas:
            fontes.append(Fonte(doc=f.doc, secao=f.secao, score=round(reais[chave], 4)))
            vistas.add(chave)
        elif chave not in reais:
            logger.warning("Fonte descartada (não veio da busca): %s · %s", f.doc, f.secao)

    # Intent: vale a do roteador; a do LLM só quando o roteador não decidiu ("outros")
    # ou quando o LLM detectou uma tentativa de burlar as regras.
    intent = resposta.intent if intent_rota == "outros" or resposta.intent == "recusa" else intent_rota

    needs_human = resposta.needs_human
    # Resposta de política sem nenhuma fonte válida não tem evidência: vai para um humano.
    if intent == "politica" and not fontes and not needs_human:
        needs_human = True

    return ChatResponse(answer=resposta.answer, sources=fontes, needs_human=needs_human, intent=intent)


def responder(req: ChatRequest) -> ChatResponse:
    """Recebe a mensagem do cliente e devolve a resposta no contrato ChatResponse.

    Qualquer exceção lançada aqui é capturada em main.py e vira needs_human = true.
    """
    # Etapa 1 · ROTEAR
    intent = router.rotear(req.message)
    logger.info("intent=%s", intent)
    if intent == "recusa":
        return ChatResponse(answer=RECUSA, intent="recusa")

    # Etapa 2 · BUSCAR (política). "outros" também busca: pode ser uma dúvida sem palavra-chave.
    trechos: list[dict] = []
    if intent in ("politica", "ambos", "outros"):
        # O número do pedido é ruído para o embedding: "O ORD-2026-10005 chegou com chiado" pontua
        # 0.840 na garantia 2.1; sem o número, 0.856. A busca usa a pergunta sem ele.
        consulta = router.PEDIDO.sub("", req.message).strip() or req.message
        trechos = [t for t in kb.buscar(consulta, k=3) if t["score"] >= LIMIAR]
        if intent == "politica" and not trechos:
            return ChatResponse(answer=CONFIRMAR, needs_human=True, intent="politica")

    # Etapa 3 · CONSULTAR (pedido)
    dados_pedido = ""
    if intent in ("pedido", "ambos"):
        achado = router.PEDIDO.search(req.message)
        if not achado:
            return ChatResponse(answer=PEDIR_NUMERO, intent="pedido")
        numero = achado.group()
        try:
            dados_pedido = json.dumps(_consultar(numero), ensure_ascii=False, indent=2)
        except quantum_client.PedidoNaoEncontrado:
            return ChatResponse(answer=PEDIDO_INEXISTENTE.format(numero=numero), intent=intent)
        except httpx.HTTPError:
            logger.exception("API da Quantum indisponível (pedido %s)", numero)
            return ChatResponse(answer=API_FORA, needs_human=True, intent=intent)

    # Etapa 4 · GERAR
    prompt = PROMPT_PATH.read_text(encoding="utf-8").format(
        documentos=como_xml(trechos),
        dados_pedido=dados_pedido,
        pergunta=req.message,
    )
    saida = llm_client.gerar(prompt)

    # Etapa 5 · VALIDAR
    return _validar(saida, trechos, intent)
