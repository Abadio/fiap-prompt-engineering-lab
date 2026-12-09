// O que o grupo faz em cada etapa do stepper (Aula 03). Os trechos de código têm lacunas (...):
// mostram a forma da solução, não a solução pronta.

export interface Guia {
  id: string; // o mesmo id da etapa em /api/lab/progresso
  tempo: string;
  objetivo: string;
  porque: string;
  arquivos: { arquivo: string; oque: string }[];
  passos: string[];
  codigo: { arquivo: string; legenda: string; trecho: string }[];
  teste: { comando: string; espera: string };
  painel: { aba: string; rotulo: string };
}

export const GUIAS: Guia[] = [
  {
    id: 'l1p1',
    tempo: '15 min',
    objetivo: 'Gravar cada trecho da base como um ponto do Qdrant: vetor, metadados e um ID que não muda.',
    porque:
      'O v1 guardava os vetores numa lista em memória, sem metadados. Sem "versao" e "status" no ponto, não há como tirar a regra antiga da busca. Sem um ID estável, rodar a indexação de novo duplica tudo: o uuid5 gera sempre o mesmo ID para o mesmo trecho, e o upsert sobrescreve em vez de duplicar.',
    arquivos: [
      { arquivo: 'backend/kb_qdrant.py', oque: 'criar_colecao(): a coleção e os índices de payload' },
      { arquivo: 'backend/kb_qdrant.py', oque: 'indexar(): embeddings, payload, ID estável e upsert' },
    ],
    passos: [
      'Em criar_colecao(), crie a coleção com 384 dimensões (DIMENSAO) e distância de cosseno.',
      'Ainda em criar_colecao(), crie um índice de payload KEYWORD para cada campo de CAMPOS_INDICE (status, doc, categoria). São os campos que o filtro vai usar.',
      'Em indexar(), gere os embeddings com o prefixo "passage: " e normalize_embeddings=True: o mesmo modelo e o mesmo prefixo do v1.',
      'Para cada chunk, monte o payload com os campos de CAMPOS_PAYLOAD, gere o ID com uuid5 e crie um PointStruct. Depois, um único upsert.',
    ],
    codigo: [
      {
        arquivo: 'backend/kb_qdrant.py · criar_colecao()',
        legenda: 'Troque o raise NotImplementedError por:',
        trecho: `# distância: cosseno (models.Distance)
cl.create_collection(
    collection_name=colecao,
    vectors_config=models.VectorParams(size=DIMENSAO, distance=...),
)
# um índice KEYWORD por campo que o filtro vai usar
for campo in CAMPOS_INDICE:
    cl.create_payload_index(colecao, field_name=campo, field_schema=...)`,
      },
      {
        arquivo: 'backend/kb_qdrant.py · indexar()',
        legenda: 'Troque o raise NotImplementedError por:',
        trecho: `# o texto de cada chunk com o prefixo "passage: "
textos = [... for c in chunks]
vetores = modelo().encode(textos, normalize_embeddings=True)

pontos = []
for c, vetor in zip(chunks, vetores):
    payload = {campo: c.get(campo) for campo in CAMPOS_PAYLOAD}
    payload["modelo_embedding"] = ...
    # doc|versao|secao|estrategia|posicao
    chave = f'{c["doc"]}|{c["versao"]}|...'
    id_ = str(uuid.uuid5(NAMESPACE, chave))
    pontos.append(models.PointStruct(id=id_, vector=..., payload=payload))

cliente().upsert(collection_name=colecao, points=pontos)
return len(pontos)`,
      },
    ],
    teste: {
      comando: `# duas vezes seguidas
python indexar.py --estrategia secao --colecao quantum_kb
python kb_qdrant.py paridade`,
      espera:
        'Na segunda vez: "47 antes -> 47 depois" e "o upsert é idempotente". A paridade mostra o mesmo top-1 do seu v1 na maioria das perguntas. Com o uvicorn no ar, use o botão Indexar do painel.',
    },
    painel: { aba: 'indexar', rotulo: 'Indexar e Banco vetorial' },
  },
  {
    id: 'l1p2',
    tempo: '15 min',
    objetivo: 'Buscar no Qdrant sem nunca devolver um trecho substituído.',
    porque:
      'A versão antiga da política ("7 dias") e a vigente ("30 dias") geram vetores quase iguais (cosseno 0,978), e a antiga vence a busca. Similaridade não sabe de versões: só o metadado resolve. O filtro vai DENTRO do query_points para o Qdrant devolver k trechos vigentes; um pós-filtro (buscar 3 e jogar fora os velhos) devolveria menos de 3, às vezes nenhum.',
    arquivos: [{ arquivo: 'backend/kb_qdrant.py', oque: 'buscar(): embedding da pergunta, filtro e query_points' }],
    passos: [
      'Gere o embedding da pergunta com o prefixo "query: " (as perguntas usam "query: ", os trechos "passage: ").',
      'Com filtro_vigente=True, monte um Filter com a condição status = "vigente". Sem o filtro, use None.',
      'Chame query_points com query_filter=filtro, limit=k e with_payload=True.',
      'Confira o modelo com _conferir_modelo() e devolva os payloads com o "score".',
    ],
    codigo: [
      {
        arquivo: 'backend/kb_qdrant.py · buscar()',
        legenda: 'Troque o raise NotImplementedError por:',
        trecho: `# a pergunta com o prefixo "query: "
q = modelo().encode(..., normalize_embeddings=True)

filtro = None
if filtro_vigente:
    condicao = models.FieldCondition(
        key=..., match=models.MatchValue(value=...)
    )
    filtro = models.Filter(must=[condicao])

resposta = cliente().query_points(
    collection_name=colecao,
    query=q.tolist(),
    query_filter=...,
    limit=k,
    with_payload=True,
)
_conferir_modelo(resposta.points, colecao)
return [{**p.payload, "score": float(p.score)} for p in resposta.points]`,
      },
    ],
    teste: {
      comando: `python kb_qdrant.py buscar --sem-filtro \\
  "Quantos dias eu tenho para devolver um produto por arrependimento?"
python kb_qdrant.py buscar \\
  "Quantos dias eu tenho para devolver um produto por arrependimento?"`,
      espera:
        'Sem filtro, a v2.0 (7 dias) vem em 1º com [SUBSTITUÍDO]. Com filtro, nenhuma linha substituída e a v3.2 · 3.1 em 1º.',
    },
    painel: { aba: 'busca', rotulo: 'Busca e Mapa' },
  },
  {
    id: 'l1p3',
    tempo: '10 min',
    objetivo: 'O agente do grupo passa a usar a busca nova e um prompt que sabe de versões.',
    porque:
      'Até aqui, o agent.py do grupo continua chamando o v1. O kb_backend escolhe entre v1 e v2 pelo KB_BACKEND do .env, sem apagar o v1. O prompt é a segunda barreira: se um trecho antigo escapar do filtro, a regra de vigência manda o modelo ignorá-lo, e o como_xml precisa mandar versao e status para o modelo enxergar isso.',
    arquivos: [
      { arquivo: 'backend/prompts/agente_v2.md', oque: 'cópia do seu agente_v1.md + a regra de vigência' },
      { arquivo: 'backend/agent.py', oque: 'Etapas 2 e 4 pelo kb_backend; versao e status no como_xml' },
      { arquivo: 'backend/.env', oque: 'KB_BACKEND=qdrant' },
    ],
    passos: [
      'Copie todo o seu prompts/agente_v1.md para prompts/agente_v2.md (substitua o comentário TODO). Não edite a v1.',
      'Acrescente uma regra numerada, com as suas palavras: usar só trechos com status "vigente"; se houver versões conflitantes, preferir a mais recente e avisar o cliente. Mantenha as chaves { } dobradas.',
      'No agent.py, troque a busca e o prompt pelos do kb_backend e acrescente versao e status no <doc> do como_xml.',
      'No .env, KB_BACKEND=qdrant, e reinicie o uvicorn.',
    ],
    codigo: [
      {
        arquivo: 'backend/agent.py',
        legenda: 'No topo, nas Etapas 2 e 4:',
        trecho: `# junto dos outros imports
import kb_backend

# Etapa 2 · BUSCAR: no lugar de kb.buscar(req.message, k=3)
trechos = [t for t in kb_backend.buscar(req.message)
           if t["score"] >= LIMIAR]

# Etapa 4 · GERAR: no lugar de PROMPT_PATH.read_text(...)
modelo = kb_backend.prompt_path().read_text(encoding="utf-8")`,
      },
      {
        arquivo: 'backend/agent.py · como_xml()',
        legenda: 'A abertura da tag <doc> ganha dois atributos:',
        trecho: `f'<doc id="{t["doc"]}" secao="{t["secao"]}" score="{t["score"]:.2f}" '
f'versao="{t.get("versao", "")}" status="{t.get("status", "vigente")}">'`,
      },
    ],
    teste: {
      comando: 'No chat: "Quantos dias tenho para devolver por arrependimento?"',
      espera: 'A resposta diz 30 dias e cita quantum_returns.md · 3.1. Esta etapa do progresso fica verde; se não ficar, a linha abaixo diz o que falta.',
    },
    painel: { aba: 'busca', rotulo: 'Busca' },
  },
  {
    id: 'l1p4',
    tempo: '5 min',
    objetivo: 'Escolher KB_TOP_K e KB_LIMIAR com números, para o agente saber dizer "não encontrei".',
    porque:
      'Com o e5, quase tudo marca entre 0,83 e 0,93, inclusive perguntas que a base não responde. O limiar decide o que vai ao LLM e o que vira needs_human. Ele muda com o corte e com o tipo de pergunta: perguntas coloquiais marcam menos.',
    arquivos: [
      { arquivo: 'backend/perguntas_teste_v2.json', oque: 'q14 e q15: uma pergunta do grupo com resposta e uma sem' },
      { arquivo: 'backend/.env', oque: 'KB_TOP_K e KB_LIMIAR escolhidos' },
      { arquivo: 'README.md', oque: 'seção 22: a escolha justificada, com a saída do calibrar.py' },
    ],
    passos: [
      'Preencha q14 e q15. A evidência precisa ser um trecho literal da seção esperada.',
      'Rode o calibrar.py e leia o histograma: as faixas com e sem resposta se misturam?',
      'Escolha o limiar pesando os dois erros: cortar uma pergunta que tem resposta ou deixar passar uma que não tem.',
      'Ponha os valores no .env, reinicie o uvicorn e justifique no README.',
    ],
    codigo: [
      {
        arquivo: 'backend/perguntas_teste_v2.json',
        legenda: 'Formato de uma entrada com resposta:',
        trecho: `{
  "id": "q14",
  "pergunta": "...",
  "tem_resposta": true,
  "doc_esperado": "quantum_....md",
  "secao_esperada": "...",
  "evidencia": "um trecho literal da seção",
  "armadilha": "prazos_parecidos",
  "fato_esperado": ["..."],
  "fato_proibido": [],
  "needs_human_esperado": false
}`,
      },
      { arquivo: 'backend/.env', legenda: 'Depois de calibrar:', trecho: 'KB_TOP_K=3\nKB_LIMIAR=0.xx' },
    ],
    teste: {
      comando: 'python calibrar.py',
      espera:
        'O histograma, o Hit@1/3/5 e o limiar sugerido com os erros que sobram de cada lado. A calibração fica registrada em results/calibracao.json (o painel Calibração também registra) e a etapa fica verde.',
    },
    painel: { aba: 'calibracao', rotulo: 'Calibração' },
  },
  {
    id: 'l2p2',
    tempo: '15 min',
    objetivo: 'Cortar a base respeitando as seções, com o contexto (documento › seção) dentro de cada chunk.',
    porque:
      'O corte fixo de 60 palavras separa a exceção do sujeito: "premium e | platinum têm até 7 dias" fica num chunk que não diz de que são os 7 dias. Pôr o caminho de títulos no texto que vira embedding devolve o assunto ao chunk. Seções longas, como a de 318 palavras do Quantum Care, são divididas sem cortar frases, repetindo o título em cada pedaço.',
    arquivos: [{ arquivo: 'backend/chunkers.py', oque: 'structural(max_palavras=120)' }],
    passos: [
      'Percorra secoes(pastas): cada seção já traz "caminho", ex.: "Garantia Estendida Quantum Care › 3.1 Como acionar...".',
      'Divida o texto da seção com agrupar_frases(s["texto"], max_palavras), que não corta frases.',
      'Para cada pedaço, gere um chunk com o caminho, uma quebra de linha e o pedaço.',
      'Depois do teste, rode a varredura para indexar todas as estratégias que a comparação usa.',
    ],
    codigo: [
      {
        arquivo: 'backend/chunkers.py · structural()',
        legenda: 'Troque o raise NotImplementedError por:',
        trecho: `chunks = []
for s in secoes(pastas):
    for pedaco in agrupar_frases(..., max_palavras):
        # o texto do chunk: o caminho, uma quebra de linha e o pedaço
        chunks.append({**s, "texto": ...})
return chunks`,
      },
    ],
    teste: {
      comando: `python chunkers.py teste
python indexar.py --varredura`,
      espera: '"Tudo certo." com 50 chunks de 47 seções; a seção longa do Quantum Care vira 3 chunks com o mesmo título. A varredura indexa 8 ou 9 coleções.',
    },
    painel: { aba: 'chunking', rotulo: 'Chunking e Qualidade' },
  },
  {
    id: 'l2p3',
    tempo: '15 min',
    objetivo: 'Medir cada estratégia com os mesmos números e escolher pela evidência, não pela intuição.',
    porque:
      'Chunk maior não é sempre melhor: ele pode acertar o mesmo e custar o dobro em tokens. Por isso cada pergunta tem quatro números. Hit@3: a evidência chegou ao prompt? MRR: em que posição? Tokens: quanto custa o contexto? Desatualizados: quantas regras antigas chegariam ao LLM?',
    arquivos: [{ arquivo: 'backend/comparar.py', oque: 'medir(resultados, pergunta): as métricas de uma pergunta' }],
    passos: [
      'posicao: use metricas.posicao(resultados, pergunta) (1, 2, 3... ou None).',
      'hit3: a posição existe e é no máximo K. rr: 1 / posicao, ou 0 sem acerto (a média de rr é o MRR).',
      'tokens: metricas.tokens() dos textos que iriam ao prompt, metricas.contexto(c) dos K primeiros, sem repetir.',
      'desatualizados: quantos dos K primeiros têm status diferente de "vigente" (c.get("status", "vigente")).',
    ],
    codigo: [
      {
        arquivo: 'backend/comparar.py · medir()',
        legenda: 'Troque o raise NotImplementedError por:',
        trecho: `top = resultados[:K]
pos = metricas.posicao(resultados, pergunta)
# metricas.contexto(c) de cada c do top, sem repetir
contextos = list(dict.fromkeys(...))
return {
    "posicao": pos,
    "hit3": ...,
    "rr": ...,
    "tokens": metricas.tokens(contextos),
    "desatualizados": ...,
}`,
      },
    ],
    teste: {
      comando: 'python comparar.py',
      espera: 'Uma linha por configuração, começando pelo seu v1, com palavras por chunk, Hit@3, MRR, tokens e desatualizados. Grava results/comparacao_chunking.md.',
    },
    painel: { aba: 'comparacao', rotulo: 'Comparação' },
  },
  {
    id: 'l2p4',
    tempo: '5 min',
    objetivo: 'Fechar o agente v2 com a estratégia escolhida e medir a resposta, não só a busca.',
    porque:
      'Achar o trecho certo não garante a resposta certa, e um trecho apenas parecido pode virar uma resposta inventada. A tabela busca × resposta mostra em que camada cada erro nasceu: chunking, índice, prompt ou integração.',
    arquivos: [
      { arquivo: 'backend/.env', oque: 'KB_BACKEND=qdrant e o limiar recalibrado' },
      { arquivo: 'README.md', oque: 'seção 22: estratégia escolhida, números e três limitações' },
    ],
    passos: [
      'Reindexe a coleção do agente com a estratégia escolhida e calibre de novo: o limiar muda com o corte.',
      'Com o backend no ar (KB_BACKEND=qdrant), rode o teste do v2 e a avaliação das respostas.',
      'Leia as linhas com "busca certa, resposta errada" e "inventou" e anote a camada que falhou.',
    ],
    codigo: [
      {
        arquivo: 'terminal (backend/)',
        legenda: 'Na ordem:',
        trecho: `python indexar.py --estrategia <a escolhida> --colecao quantum_kb --recriar
python calibrar.py
# com o uvicorn no ar e KB_BACKEND=qdrant:
python rodar_teste.py --versao v2
python avaliar_respostas.py`,
      },
    ],
    teste: { comando: 'python avaliar_respostas.py', espera: '"Respostas certas: N de 15" e a lista do que a busca acertou e a resposta errou.' },
    painel: { aba: 'comparacao', rotulo: 'Comparação' },
  },
];
