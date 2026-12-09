"""Rotas da página "Agente v2" do front (Aula 03). Completo: não faz parte dos labs.

A página mostra o que o grupo está construindo: o progresso dos TODOs, as coleções do Qdrant,
o mapa dos embeddings, a qualidade dos chunks, os cortes de cada estratégia, a busca ao vivo,
a calibração do limiar e a comparação das estratégias.

Tudo roda DENTRO do uvicorn. Como o Qdrant local só aceita um processo por vez, a página também
indexa e compara por aqui (POST /api/lab/indexar e /api/lab/comparar), sem parar o servidor.

As dependências da Aula 03 (qdrant-client, numpy, sentence-transformers) são importadas dentro
das funções: sem elas o backend sobe, e as rotas respondem 503 com a instrução de instalação.
"""

import inspect
import json
import threading
from collections import Counter

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import chunkers
import config
import metricas

router = APIRouter(prefix="/api/lab", tags=["agente v2"])

# Uma operação do Qdrant por vez: o cliente local não é feito para acesso concorrente.
_trava = threading.Lock()

RESULTADOS = metricas.BASE_DIR / "results"


# ---------------------------------------------------------------- utilidades


def _qdrant():
    """Importa kb_qdrant e traduz os erros de ambiente em respostas HTTP claras."""
    try:
        import qdrant_client  # noqa: F401

        import kb_qdrant
    except ImportError as erro:
        raise HTTPException(503, f"Dependências da Aula 03 ausentes ({erro.name}). Rode: pip install -r requirements-lab3.txt")
    try:
        kb_qdrant.cliente()
    except RuntimeError as erro:
        if "already accessed" in str(erro):
            raise HTTPException(
                409, "A pasta do Qdrant está em uso por outro processo (um indexar.py ou calibrar.py no terminal?). "
                "Feche-o e recarregue a página."
            )
        raise
    return kb_qdrant


def _todo(funcao) -> bool:
    """A função ainda tem o raise NotImplementedError do TODO da Aula 03?"""
    return 'raise NotImplementedError("Aula 03' in inspect.getsource(funcao)


def _colecoes(kb_qdrant) -> list[str]:
    return sorted(c.name for c in kb_qdrant.cliente().get_collections().collections)


def _exigir_colecao(kb_qdrant, colecao: str) -> None:
    if not kb_qdrant.cliente().collection_exists(colecao):
        raise HTTPException(404, f"A coleção {colecao} não existe. Indexe com o botão Indexar ou com indexar.py.")


def _pontos(kb_qdrant, colecao: str, vetores: bool = False, filtro=None, limite: int = 10_000) -> list:
    pontos, _ = kb_qdrant.cliente().scroll(
        colecao, scroll_filter=filtro, limit=limite, with_payload=True, with_vectors=vetores
    )
    return pontos


def _resumo_ponto(p) -> dict:
    d = p.payload
    return {
        "id": str(p.id),
        **{c: d.get(c) for c in ("doc", "secao", "titulo", "versao", "status", "estrategia", "posicao")},
        "palavras": len(d.get("texto", "").split()),
    }


# ---------------------------------------------------------------- progresso


def _passo(id_: str, etapa: str, titulo: str, status: str, detalhe: str, aba: str) -> dict:
    return {"id": id_, "etapa": etapa, "titulo": titulo, "status": status, "detalhe": detalhe, "aba": aba}


@router.get("/progresso")
def progresso() -> dict:
    """As etapas que o grupo desenvolve: ok, todo (ainda lança NotImplementedError), pendente (o código
    está pronto, falta rodar) ou erro."""
    import comparar
    import kb_qdrant as kq  # só stdlib e config no topo: importa mesmo sem qdrant-client

    passos = []

    # Lab 1 · Parte 1: coleção, embeddings, payload, ID estável e upsert
    if _todo(kq.criar_colecao) or _todo(kq.indexar):
        falta = [f for f, fn in (("criar_colecao", kq.criar_colecao), ("indexar", kq.indexar)) if _todo(fn)]
        passos.append(_passo("l1p1", "Lab 1 · Parte 1", "Indexação", "todo", "Falta: kb_qdrant." + ", kb_qdrant.".join(falta), "indexar"))
    else:
        passos.append(_passo("l1p1", "Lab 1 · Parte 1", "Indexação", *_checar(_verificar_indexacao), "indexar"))

    # Lab 1 · Parte 2: busca com filtro integrado
    if _todo(kq.buscar):
        passos.append(_passo("l1p2", "Lab 1 · Parte 2", "Busca com filtro", "todo",
                             "kb_qdrant.buscar(): embedding da pergunta, filtro status = vigente e query_points", "busca"))
    else:
        passos.append(_passo("l1p2", "Lab 1 · Parte 2", "Busca com filtro", *_checar(_verificar_busca), "busca"))

    # Lab 1 · Parte 3: prompt v2 e o agent.py do grupo ligado ao v2
    falta = []
    prompt_v2 = (metricas.BASE_DIR / "prompts" / "agente_v2.md").read_text(encoding="utf-8")
    if "TODO [Aula 03" in prompt_v2 or "vigente" not in prompt_v2:
        falta.append("prompts/agente_v2.md com a regra de vigência")
    falta += _ligacao_agente()
    passos.append(_passo("l1p3", "Lab 1 · Parte 3", "Prompt e agente v2", "todo" if falta else "ok",
                         "Falta: " + "; ".join(falta) if falta else f"KB_BACKEND={config.KB_BACKEND}", "busca"))

    # Lab 1 · Parte 4: perguntas do grupo válidas e calibração registrada
    passos.append(_passo("l1p4", "Lab 1 · Parte 4", "Calibração", *_verificar_calibracao(), "calibracao"))

    # Lab 2 · Parte 2: structural (parent_child é desafio opcional e não entra no stepper)
    opcional = "" if _todo(chunkers.parent_child) else " · desafio parent_child feito"
    try:
        checagens, n = chunkers.verificar_structural()
        falhas = [m for ok, m in checagens if not ok]
        passos.append(_passo("l2p2", "Lab 2 · Parte 2", "Chunking estrutural", "erro" if falhas else "ok",
                             f"Falhou: {falhas[0]}" if falhas else f"{n} chunks, todas as checagens ok{opcional}", "chunking"))
    except NotImplementedError:
        passos.append(_passo("l2p2", "Lab 2 · Parte 2", "Chunking estrutural", "todo", "chunkers.structural()", "chunking"))

    # Lab 2 · Parte 3: métricas e comparação gravada
    arquivo = RESULTADOS / "comparacao_chunking.json"
    erro_medir = None if _todo(comparar.medir) else _verificar_medir(comparar)
    if _todo(comparar.medir):
        passos.append(_passo("l2p3", "Lab 2 · Parte 3", "Comparação", "todo",
                             "comparar.medir(): Hit@3, MRR, tokens e desatualizados de uma pergunta", "comparacao"))
    elif erro_medir:
        passos.append(_passo("l2p3", "Lab 2 · Parte 3", "Comparação", "erro", erro_medir, "comparacao"))
    elif arquivo.exists():
        gerado = json.loads(arquivo.read_text(encoding="utf-8")).get("gerado_em", "")
        passos.append(_passo("l2p3", "Lab 2 · Parte 3", "Comparação", "ok", f"Gerado em {gerado}", "comparacao"))
    else:
        passos.append(_passo("l2p3", "Lab 2 · Parte 3", "Comparação", "pendente",
                             "Rode a varredura (painel Indexar) e depois a comparação", "comparacao"))

    # Lab 2 · Parte 4: respostas avaliadas
    avaliacao = RESULTADOS / "avaliacao_respostas.json"
    if avaliacao.exists():
        d = json.loads(avaliacao.read_text(encoding="utf-8"))
        passos.append(_passo("l2p4", "Lab 2 · Parte 4", "Busca × resposta", "ok",
                             f"{d['respostas_certas']} de {d['total']} respostas certas", "comparacao"))
    else:
        passos.append(_passo("l2p4", "Lab 2 · Parte 4", "Busca × resposta", "pendente",
                             "rodar_teste.py --versao v2 e depois avaliar_respostas.py", "comparacao"))

    return {
        "config": {
            "kb_backend": config.KB_BACKEND,
            "kb_top_k": config.KB_TOP_K,
            "kb_limiar": config.KB_LIMIAR,
            "colecao": config.QDRANT_COLECAO,
            "qdrant": config.QDRANT_URL or "local embutido",
            "modelo": config.EMBEDDING_MODEL,
        },
        "passos": passos,
    }


# ---------------------------------------------------------------- checagens: verde = funciona


def _checar(verificacao) -> tuple[str, str]:
    """Roda uma verificação que usa o Qdrant e traduz exceções em (status, detalhe)."""
    try:
        with _trava:
            return verificacao(_qdrant())
    except HTTPException as erro:
        return "erro", erro.detail
    except NotImplementedError as erro:
        return "todo", str(erro)
    except Exception as erro:  # é o código do grupo: o erro vira a mensagem da etapa
        return "erro", f"{type(erro).__name__}: {erro}"


def _verificar_indexacao(kb_qdrant) -> tuple[str, str]:
    """Coleção 384/cosseno, payload completo, ID uuid5 da chave e o modelo certo em cada ponto."""
    import uuid

    colecao = config.QDRANT_COLECAO
    cl = kb_qdrant.cliente()
    if not cl.collection_exists(colecao) or not kb_qdrant.contar(colecao):
        return "pendente", f"Código pronto. Indexe a coleção {colecao} (painel Indexar ou indexar.py)."
    vetores = cl.get_collection(colecao).config.params.vectors
    distancia = str(getattr(vetores.distance, "value", vetores.distance))
    if vetores.size != kb_qdrant.DIMENSAO or distancia.lower() != "cosine":
        return "erro", f"A coleção tem {vetores.size} dimensões e distância {distancia}: o esperado é {kb_qdrant.DIMENSAO} e cosseno."
    pontos, _ = cl.scroll(colecao, limit=10_000, with_payload=True, with_vectors=False)  # coleções pequenas: confere todos
    for p in pontos:
        faltam = [c for c in kb_qdrant.CAMPOS_PAYLOAD if c not in p.payload]
        if faltam:
            return "erro", f"O payload do ponto {p.id} não tem: {', '.join(faltam)}."
        d = p.payload
        chave = f'{d["doc"]}|{d["versao"]}|{d["secao"]}|{d["estrategia"]}|{d["posicao"]}'
        if str(p.id) != str(uuid.uuid5(kb_qdrant.NAMESPACE, chave)):
            return "erro", "O ID não é o uuid5 da chave doc|versao|secao|estrategia|posicao: reindexar duplicaria os pontos."
        if d.get("modelo_embedding") != config.EMBEDDING_MODEL:
            return "erro", f"O payload diz modelo_embedding={d.get('modelo_embedding')!r}, mas o modelo é {config.EMBEDDING_MODEL}."
    return "ok", f"{kb_qdrant.contar(colecao)} pontos em {colecao}: 384/cosseno, payload completo e ID estável."


def _verificar_busca(kb_qdrant) -> tuple[str, str]:
    """Com filtro: k trechos, todos vigentes, em ordem de score. Sem filtro: a versão antiga aparece."""
    colecao = config.QDRANT_COLECAO
    if not kb_qdrant.cliente().collection_exists(colecao):
        return "pendente", f"Código pronto. Indexe a coleção {colecao} para testar a busca."
    pergunta = "Quantos dias eu tenho para devolver um produto por arrependimento?"
    com = kb_qdrant.buscar(pergunta, k=3, filtro_vigente=True, colecao=colecao)
    if len(com) != 3:
        return "erro", f"Com filtro, a busca devolveu {len(com)} trechos em vez de 3: o filtro está fora do query_points?"
    if any("score" not in t or "status" not in t for t in com):
        return "erro", "Cada item precisa do payload e do \"score\"."
    if any(t["status"] != "vigente" for t in com):
        return "erro", "Com filtro, veio um trecho substituído: o filtro status = vigente não está funcionando."
    if [t["score"] for t in com] != sorted((t["score"] for t in com), reverse=True):
        return "erro", "Os trechos não vêm do maior para o menor score."
    sem = kb_qdrant.buscar(pergunta, k=10, filtro_vigente=False, colecao=colecao)
    if not any(t["status"] != "vigente" for t in sem):
        return "erro", "Com filtro_vigente=False, a versão antiga também sumiu: o filtro deve valer só quando pedido."
    if com[0]["score"] < 0.5:
        return "erro", f"O score do 1º trecho é {com[0]['score']:.2f}: os prefixos query:/passage: ou a normalização estão certos?"
    return "ok", f"Com filtro, 3 trechos vigentes (1º: {com[0]['doc']} v{com[0]['versao']} · {com[0]['secao']}); sem filtro, a versão antiga aparece."


def _verificar_calibracao() -> tuple[str, str]:
    """As perguntas do grupo (q14, q15) estão completas e a calibração foi rodada na coleção do agente."""
    import chunkers

    perguntas = {p["id"]: p for p in json.loads(metricas.PERGUNTAS_V2.read_text(encoding="utf-8"))}
    secoes = chunkers.secoes()
    problemas = []
    for id_ in ("q14", "q15"):
        p = perguntas.get(id_, {})
        if not p.get("pergunta", "").strip():
            problemas.append(f"{id_} em branco")
        elif p.get("tem_resposta"):
            ok = any(s["doc"] == p.get("doc_esperado") and s["secao"] == p.get("secao_esperada")
                     and metricas.normalizar(p.get("evidencia", "")) in metricas.normalizar(s["texto"])
                     for s in secoes) and p.get("evidencia", "").strip()
            if not ok:
                problemas.append(f"{id_}: a evidência não está, literal, em {p.get('doc_esperado')} · {p.get('secao_esperada')}")
    if problemas:
        return "pendente", "Perguntas do grupo: " + "; ".join(problemas) + "."
    registro = RESULTADOS / "calibracao.json"
    if not registro.exists():
        return "pendente", "Rode a calibração (python calibrar.py ou o painel Calibração) e escolha KB_TOP_K e KB_LIMIAR no .env."
    r = json.loads(registro.read_text(encoding="utf-8"))
    return "ok", (f"Calibrado em {r['gerado_em']} ({r['colecao']}): sugerido {r['limiar_sugerido']}, "
                  f"escolhido no .env KB_LIMIAR={config.KB_LIMIAR:.2f}, KB_TOP_K={config.KB_TOP_K}. Justifique no README.")


def _verificar_medir(comparar) -> str | None:
    """Roda o medir() do grupo num caso de teste com resposta conhecida. None = certo."""
    pergunta = {"id": "t", "tem_resposta": True, "doc_esperado": "a.md", "secao_esperada": "1.1",
                "evidencia": "trinta dias", "armadilha": "versao"}
    resultados = [
        {"doc": "a.md", "secao": "1.1", "texto": "O prazo é de sete dias.", "status": "substituido", "score": 0.9},
        {"doc": "a.md", "secao": "1.1", "texto": "O prazo é de trinta dias corridos.", "status": "vigente", "score": 0.8},
        {"doc": "b.md", "secao": "2.1", "texto": "Outro assunto.", "status": "vigente", "score": 0.7},
        {"doc": "b.md", "secao": "2.2", "texto": "Fora do top-3.", "status": "vigente", "score": 0.6},
    ]
    esperado = {"posicao": 2, "hit3": True, "rr": 0.5,
                "tokens": metricas.tokens([r["texto"] for r in resultados[:3]]), "desatualizados": 1}
    try:
        obtido = comparar.medir(resultados, pergunta)
    except Exception as erro:
        return f"medir() falhou no caso de teste: {type(erro).__name__}: {erro}"
    errados = [f"{k}={obtido.get(k)!r} (esperado {v!r})" for k, v in esperado.items()
               if not (obtido.get(k) == v or (isinstance(v, float) and abs(float(obtido.get(k) or 0) - v) < 1e-9))]
    if errados:
        return ("Caso de teste: evidência na 2ª posição, 1 substituído no top-3. medir() devolveu " + ", ".join(errados) + ".")
    return None


def _ligacao_agente() -> list[str]:
    """O que falta para o agent.py do grupo usar o v2 (lista vazia = ligado)."""
    try:
        import agent

        fonte = inspect.getsource(agent)
    except Exception as erro:  # o agent.py é do grupo: qualquer erro vira mensagem
        return [f"não consegui ler o agent.py ({erro})"]
    faltando = [f"kb_backend.{f} no agent.py" for f in ("buscar", "prompt_path") if f"kb_backend.{f}" not in fonte]
    try:
        xml = agent.como_xml([{"doc": "d.md", "secao": "1.1", "titulo": "t", "versao": "9.9",
                               "status": "substituido", "texto": "x", "score": 0.5}])
        if 'versao="9.9"' not in xml or 'status="substituido"' not in xml:
            faltando.append("versao e status no como_xml")
    except Exception:
        faltando.append("como_xml")
    return faltando


# ---------------------------------------------------------------- banco vetorial


@router.get("/colecoes")
def colecoes() -> list[dict]:
    with _trava:
        kb_qdrant = _qdrant()
        saida = []
        for nome in _colecoes(kb_qdrant):
            info = kb_qdrant.cliente().get_collection(nome)
            vetores = info.config.params.vectors
            pontos = _pontos(kb_qdrant, nome)
            grupos = Counter((p.payload.get("doc"), p.payload.get("versao"), p.payload.get("status")) for p in pontos)
            saida.append(
                {
                    "nome": nome,
                    "pontos": len(pontos),
                    "dimensao": vetores.size,
                    "distancia": str(vetores.distance.value if hasattr(vetores.distance, "value") else vetores.distance),
                    "indices": sorted(info.payload_schema) or list(kb_qdrant.CAMPOS_INDICE),
                    "estrategias": sorted({str(p.payload.get("estrategia")) for p in pontos}),
                    "modelo": next((p.payload.get("modelo_embedding") for p in pontos), None),
                    "substituidos": sum(p.payload.get("status") != "vigente" for p in pontos),
                    "grupos": [{"doc": d, "versao": v, "status": s, "pontos": n} for (d, v, s), n in sorted(grupos.items())],
                }
            )
        return saida


@router.get("/pontos")
def pontos(colecao: str, doc: str | None = None, status: str | None = None, limite: int = 500) -> list[dict]:
    with _trava:
        kb_qdrant = _qdrant()
        _exigir_colecao(kb_qdrant, colecao)
        from qdrant_client import models

        condicoes = [models.FieldCondition(key=k, match=models.MatchValue(value=v))
                     for k, v in (("doc", doc), ("status", status)) if v]
        filtro = models.Filter(must=condicoes) if condicoes else None
        lista = _pontos(kb_qdrant, colecao, filtro=filtro, limite=limite)
    return sorted(
        ({**_resumo_ponto(p), "payload": p.payload} for p in lista),
        key=lambda x: (x["doc"] or "", x["versao"] or "", x["posicao"] or 0),
    )


# ---------------------------------------------------------------- mapa dos embeddings


@router.get("/mapa")
def mapa(colecao: str, pergunta: str = "") -> dict:
    """Projeção 2D (t-SNE, distância cosseno) dos vetores da coleção.

    O t-SNE preserva vizinhanças: chunks quase iguais (como duas versões da mesma seção) ficam
    juntos. Distâncias longas no mapa não têm significado. Com pergunta, o vetor da consulta entra
    na projeção e o top-3 da busca é marcado.
    """
    import numpy as np
    from sklearn.manifold import TSNE

    with _trava:
        kb_qdrant = _qdrant()
        _exigir_colecao(kb_qdrant, colecao)
        lista = _pontos(kb_qdrant, colecao, vetores=True)
        if len(lista) < 5:
            raise HTTPException(422, "A coleção precisa de pelo menos 5 pontos para o mapa.")
        consulta = None
        if pergunta.strip():
            q = kb_qdrant.modelo().encode("query: " + pergunta, normalize_embeddings=True)
            top = kb_qdrant.cliente().query_points(colecao, query=q.tolist(), limit=3, with_payload=False).points
            consulta = (q, [str(p.id) for p in top])

    matriz = np.array([p.vector for p in lista] + ([consulta[0]] if consulta else []), dtype=float)
    perplexidade = max(2.0, min(12.0, (len(matriz) - 1) / 4))
    coordenadas = TSNE(
        n_components=2, metric="cosine", perplexity=perplexidade, init="pca", random_state=0
    ).fit_transform(matriz)

    resposta = {
        "metodo": f"t-SNE (cosseno, perplexidade {perplexidade:.0f})",
        "pontos": [
            {**_resumo_ponto(p), "x": round(float(x), 4), "y": round(float(y), 4),
             "texto": p.payload.get("texto", "")[:240]}
            for p, (x, y) in zip(lista, coordenadas)
        ],
        "consulta": None,
    }
    if consulta:
        x, y = coordenadas[-1]
        resposta["consulta"] = {"x": round(float(x), 4), "y": round(float(y), 4), "top": consulta[1]}
    return resposta


# ---------------------------------------------------------------- qualidade dos dados


@router.get("/qualidade")
def qualidade(colecao: str, limiar_duplicado: float = 0.95) -> dict:
    import numpy as np

    documentos = []
    secoes = chunkers.secoes()
    for d in chunkers.documentos():
        dele = [s for s in secoes if (s["doc"], s["versao"]) == (d["doc"], d["versao"])]
        tamanhos = [len(s["texto"].split()) for s in dele]
        documentos.append(
            {
                "doc": d["doc"], "arquivo": d["arquivo"].name, "versao": d["versao"], "vigencia": d["vigencia"],
                "categoria": d["categoria"], "status": d["status"],
                "status_declarado": "- Status:" in d["arquivo"].read_text(encoding="utf-8"),
                "secoes": len(dele), "palavras": sum(tamanhos), "maior_secao": max(tamanhos, default=0),
            }
        )

    with _trava:
        kb_qdrant = _qdrant()
        _exigir_colecao(kb_qdrant, colecao)
        lista = _pontos(kb_qdrant, colecao, vetores=True)

    titulos = {(s["doc"], s["versao"], s["secao"]): s["titulo"] for s in secoes}
    chunks = []
    for p in lista:
        r = _resumo_ponto(p)
        titulo = titulos.get((r["doc"], r["versao"], r["secao"]), r["titulo"] or "")
        r["tem_titulo"] = bool(titulo) and metricas.normalizar(titulo) in metricas.normalizar(p.payload.get("texto", ""))
        chunks.append(r)

    duplicados = []
    if len(lista) > 1:
        matriz = np.array([p.vector for p in lista], dtype=float)
        sim = matriz @ matriz.T
        i, j = np.where(np.triu(sim, k=1) >= limiar_duplicado)
        for a, b in sorted(zip(i, j), key=lambda par: -sim[par])[:20]:
            pa, pb = chunks[a], chunks[b]
            duplicados.append(
                {
                    "a": pa, "b": pb, "similaridade": round(float(sim[a, b]), 4),
                    "versoes_diferentes": pa["doc"] == pb["doc"] and pa["versao"] != pb["versao"],
                }
            )

    return {
        "documentos": documentos,
        "chunks": chunks,
        "sem_titulo": sum(not c["tem_titulo"] for c in chunks),
        "curtos": sum(c["palavras"] < 20 for c in chunks),
        "limiar_duplicado": limiar_duplicado,
        "duplicados": duplicados,
    }


# ---------------------------------------------------------------- chunking lado a lado


def _corpo(chunk: dict) -> list[str]:
    """As palavras do chunk que vieram do documento, sem o título ou caminho que a estratégia acrescentou."""
    texto = chunk["texto"]
    if chunk["estrategia"] in ("structural", "parent_child") and texto.startswith(chunk["caminho"] + "\n"):
        texto = texto[len(chunk["caminho"]) + 1 :]
    elif chunk["estrategia"] == "secao" and texto.startswith(f'{chunk["titulo"]}. '):
        texto = texto[len(chunk["titulo"]) + 2 :]
    return texto.split()


def _alinhar(corpus: list[str], palavras: list[str], cursor: int) -> int:
    """Primeira posição >= cursor em que o chunk começa no documento (ou -1)."""
    cabeca = palavras[: min(6, len(palavras))]
    for i in range(cursor, len(corpus) - len(cabeca) + 1):
        if corpus[i : i + len(cabeca)] == cabeca:
            return i
    return -1


class ParametrosChunking(BaseModel):
    doc: str = "quantum_faq.md"
    versao: str | None = None
    termo: str = ""
    estrategias: list[str] = ["fixed", "structural"]
    n: int = Field(60, ge=10, le=400)
    overlap: int = Field(0, ge=0, le=200)
    max_palavras: int = Field(120, ge=20, le=500)
    max_filho: int = Field(40, ge=10, le=200)


@router.get("/documentos")
def documentos() -> list[dict]:
    return [{"doc": d["doc"], "versao": d["versao"], "status": d["status"], "titulo": d["titulo_doc"]}
            for d in chunkers.documentos()]


@router.post("/chunking")
def chunking(p: ParametrosChunking) -> dict:
    """Os cortes de cada estratégia sobre um documento, alinhados às palavras do documento."""
    docs = [d for d in chunkers.documentos() if d["doc"] == p.doc and (p.versao is None or d["versao"] == p.versao)]
    if not docs:
        raise HTTPException(404, f"Documento {p.doc} não encontrado em dataset/ nem em dataset_lab3/.")
    d = sorted(docs, key=lambda x: x["status"] != "vigente")[0]
    palavras = chunkers._palavras(d)
    corpus = [w for w, _, _ in palavras]
    secoes = [{"inicio": i, "secao": s, "titulo": t}
              for i, (w, s, t) in enumerate(palavras) if i == 0 or palavras[i - 1][1] != s]
    termo = metricas.normalizar(p.termo)
    corpus_norm = [w.lower() for w in corpus]
    marcas = []
    if termo:
        alvo = termo.split()
        marcas = [i for i in range(len(corpus_norm) - len(alvo) + 1) if corpus_norm[i : i + len(alvo)] == alvo]

    params = {"fixed": {"n": p.n, "overlap": p.overlap}, "recursive": {"max_palavras": p.max_palavras},
              "structural": {"max_palavras": p.max_palavras}, "parent_child": {"max_filho": p.max_filho}}
    titulos = {(s["secao"]): s["titulo"] for s in chunkers.secoes() if (s["doc"], s["versao"]) == (d["doc"], d["versao"])}
    resultado = []
    for nome in p.estrategias:
        nome = chunkers.APELIDOS.get(nome, nome)
        try:
            todos = chunkers.gerar(nome, **params.get(nome, {}))
        except NotImplementedError as erro:
            resultado.append({"estrategia": nome, "erro": str(erro), "chunks": []})
            continue
        except (KeyError, ValueError) as erro:
            raise HTTPException(422, f"Estratégia {nome}: {erro}")
        cursor = 0
        lista = []
        for c in (c for c in todos if (c["doc"], c["versao"]) == (d["doc"], d["versao"])):
            corpo = _corpo(c)
            inicio = _alinhar(corpus, corpo, cursor)
            if inicio >= 0:
                cursor = inicio + 1
            titulo = titulos.get(c["secao"], "")
            lista.append(
                {
                    "posicao": c["posicao"], "secao": c["secao"], "palavras": len(c["texto"].split()),
                    "inicio": inicio, "fim": inicio + len(corpo) if inicio >= 0 else -1,
                    "tem_titulo": bool(titulo) and metricas.normalizar(titulo) in metricas.normalizar(c["texto"]),
                    "contem_termo": bool(termo) and termo in metricas.normalizar(c["texto"]),
                    "texto": c["texto"],
                }
            )
        resultado.append({"estrategia": chunkers.rotulo(nome, params.get(nome, {})), "chunks": lista})

    return {"doc": d["doc"], "versao": d["versao"], "status": d["status"], "total_palavras": len(corpus),
            "secoes": secoes, "termo": p.termo, "marcas": marcas, "estrategias": resultado}


# ---------------------------------------------------------------- busca ao vivo


class ParametrosBusca(BaseModel):
    pergunta: str = Field(min_length=1, max_length=500)
    colecoes: list[str] = Field(min_length=1, max_length=3)
    k: int = Field(5, ge=1, le=10)
    filtro: bool = True


@router.post("/busca")
def busca(p: ParametrosBusca) -> dict:
    saida = []
    with _trava:
        kb_qdrant = _qdrant()
        for colecao in p.colecoes:
            item = {"colecao": colecao, "itens": [], "erro": None}
            try:
                _exigir_colecao(kb_qdrant, colecao)
                item["itens"] = [
                    {k: r.get(k) for k in ("doc", "secao", "titulo", "caminho", "versao", "status", "estrategia", "texto")}
                    | {"score": round(r["score"], 4)}
                    for r in kb_qdrant.buscar(p.pergunta, k=p.k, filtro_vigente=p.filtro, colecao=colecao)
                ]
            except NotImplementedError as erro:
                item["erro"] = str(erro)
            except HTTPException as erro:
                item["erro"] = erro.detail
            saida.append(item)
    return {"limiar": config.KB_LIMIAR, "top_k": config.KB_TOP_K, "resultados": saida}


# ---------------------------------------------------------------- calibração


@router.get("/calibracao")
def calibracao(colecao: str = config.QDRANT_COLECAO) -> dict:
    import calibrar

    perguntas = metricas.carregar_perguntas(incluir_grupo=True, avisar=False)
    aviso = None
    with _trava:
        kb_qdrant = _qdrant()
        _exigir_colecao(kb_qdrant, colecao)
        filtro = True
        if _todo(kb_qdrant.buscar):
            raise HTTPException(501, "Aula 03 · Lab 1 · Parte 2: a calibração usa a sua busca. Implemente kb_qdrant.buscar().")
        itens = []
        for q in perguntas:
            res = kb_qdrant.buscar(q["pergunta"], k=5, filtro_vigente=filtro, colecao=colecao)
            if not res:
                raise HTTPException(422, f"A coleção {colecao} está vazia.")
            itens.append(
                {
                    "id": q["id"], "pergunta": q["pergunta"], "armadilha": q["armadilha"],
                    "tem_resposta": bool(q["tem_resposta"]), "score": round(res[0]["score"], 4),
                    "posicao": metricas.posicao(res, q),
                    "top1": f'{res[0]["doc"]} · {res[0]["secao"]}',
                    "top1_substituido": res[0]["status"] != "vigente",
                }
            )
    com = [i["score"] for i in itens if i["tem_resposta"]]
    sem = [i["score"] for i in itens if not i["tem_resposta"]]
    hits = {k: sum(1 for i in itens if i["tem_resposta"] and i["posicao"] and i["posicao"] <= k) for k in (1, 3, 5)}
    if com and sem and colecao == config.QDRANT_COLECAO:
        calibrar.registrar(colecao, filtro, com, sem, hits, calibrar.melhor_limiar(com, sem))
    return {
        "colecao": colecao, "filtro": filtro, "aviso": aviso, "itens": itens,
        "limiar_atual": config.KB_LIMIAR, "top_k": config.KB_TOP_K,
        "limiar_sugerido": round(calibrar.melhor_limiar(com, sem), 3) if com and sem else None,
        "hits": hits, "com_resposta": len(com),
    }


# ---------------------------------------------------------------- comparação e ações


@router.get("/comparacao")
def comparacao() -> dict:
    arquivo = RESULTADOS / "comparacao_chunking.json"
    if not arquivo.exists():
        return {"disponivel": False}
    return {"disponivel": True, **json.loads(arquivo.read_text(encoding="utf-8"))}


class ParametrosComparar(BaseModel):
    colecoes: list[str] | None = None


@router.post("/comparar")
def comparar_agora(p: ParametrosComparar) -> dict:
    import comparar

    with _trava:
        kb_qdrant = _qdrant()
        existentes = set(_colecoes(kb_qdrant))
        alvo = [c for c in dict.fromkeys(p.colecoes or comparar.PADRAO) if c in existentes]
        if not alvo:
            raise HTTPException(404, "Nenhuma coleção para comparar. Indexe, por exemplo, quantum_kb_fixed e quantum_kb_structural.")
        dados = comparar.executar(alvo, metricas.carregar_perguntas(incluir_grupo=True, avisar=False))
    return {"disponivel": True, **dados}


class ParametrosIndexar(BaseModel):
    estrategia: str = "structural"
    colecao: str = Field(config.QDRANT_COLECAO, pattern=r"^[A-Za-z0-9_\-]{1,64}$")
    recriar: bool = False
    n: int | None = Field(None, ge=10, le=400)
    overlap: int | None = Field(None, ge=0, le=200)
    max_palavras: int | None = Field(None, ge=20, le=500)
    max_filho: int | None = Field(None, ge=10, le=200)


@router.post("/indexar")
def indexar_agora(p: ParametrosIndexar) -> dict:
    import indexar

    estrategia = chunkers.APELIDOS.get(p.estrategia, p.estrategia)
    if estrategia not in chunkers.ESTRATEGIAS:
        raise HTTPException(422, f"Estratégia desconhecida: {p.estrategia}")
    params = {k: v for k, v in p.model_dump().items()
              if k in chunkers.parametros_aceitos(estrategia) and v is not None}
    with _trava:
        _qdrant()
        try:
            return indexar.executar(estrategia, p.colecao, p.recriar, **params)
        except NotImplementedError as erro:
            raise HTTPException(501, str(erro))
        except (FileNotFoundError, ValueError) as erro:
            raise HTTPException(422, str(erro))


@router.get("/perguntas")
def perguntas() -> list[dict]:
    return [{k: q[k] for k in ("id", "pergunta", "armadilha", "tem_resposta")}
            for q in metricas.carregar_perguntas(incluir_grupo=True, avisar=False)]


@router.post("/varredura")
def varredura_agora() -> list[dict]:
    """Indexa todas as coleções que a comparação usa (indexar.py --varredura)."""
    import indexar

    with _trava:
        _qdrant()
        return indexar.varredura()


# ---------------------------------------------------------------- abertura: Raio-X do v1 e embeddings


@router.get("/raio-x")
def raio_x_do_v1() -> dict:
    """O v1 do grupo (kb.trechos da Aula 02) sobre a base atualizada, em memória e sem filtro."""
    try:
        import raio_x
    except ImportError as erro:
        raise HTTPException(503, f"Dependências ausentes ({erro.name}). Rode: pip install -r requirements-lab3.txt")
    try:
        return raio_x.raio_x(metricas.carregar_perguntas(incluir_grupo=True, avisar=False))
    except NotImplementedError as erro:
        raise HTTPException(501, f"O v1 do grupo ainda não está completo ({erro}). O Raio-X usa o kb.trechos() da Aula 02.")
    except FileNotFoundError as erro:
        raise HTTPException(422, str(erro))


class ParametrosEmbeddings(BaseModel):
    a: str = Field(min_length=1, max_length=1000)
    b: str = Field(min_length=1, max_length=1000)


@router.get("/embeddings/exemplos")
def exemplos_embeddings() -> list[dict]:
    import embeddings

    return [{"a": a, "b": b} for a, b in embeddings.EXEMPLOS]


@router.post("/embeddings")
def comparar_embeddings(p: ParametrosEmbeddings) -> dict:
    try:
        import embeddings

        return embeddings.comparar_textos(p.a, p.b)
    except ImportError as erro:
        raise HTTPException(503, f"Dependências ausentes ({erro.name}). Rode: pip install -r requirements-lab2.txt")


# ---------------------------------------------------------------- busca × resposta


@router.get("/respostas")
def respostas() -> dict:
    arquivo = RESULTADOS / "avaliacao_respostas.json"
    if not arquivo.exists():
        return {"disponivel": False}
    return {"disponivel": True, **json.loads(arquivo.read_text(encoding="utf-8"))}


@router.post("/respostas")
def avaliar_respostas_agora() -> dict:
    import avaliar_respostas

    try:
        return {"disponivel": True, **avaliar_respostas.executar()}
    except (FileNotFoundError, ValueError) as erro:
        raise HTTPException(422, str(erro))
