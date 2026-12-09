"""API do Quantum Knowledge Agent.

Rodar:  uvicorn main:app --reload --port 8000
"""

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import agent
import config
import lab_api
from schemas import ChatRequest, ChatResponse

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("quantum")

app = FastAPI(title="Quantum Knowledge Agent", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.FRONT_ORIGENS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

# Página "Agente v2" do front (Aula 03): rotas só de leitura, mais indexar e comparar.
app.include_router(lab_api.router)


@app.get("/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/chat", response_model=ChatResponse)
def chat(req: ChatRequest) -> ChatResponse:
    try:
        return agent.responder(req)
    except Exception:
        # A rota nunca quebra: qualquer falha do agente vira atendimento humano.
        logger.exception("Falha ao responder (session_id=%s)", req.session_id)
        return ChatResponse(
            answer="Tive um problema para responder. Um atendente vai assumir.",
            needs_human=True,
        )
