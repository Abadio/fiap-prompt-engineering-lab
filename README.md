# Quantum Knowledge Agent · Lab da Aula 02

MBA em AI Agents, Knowledge Management and Prompt Engineering · FIAP

**Grupo:** 06 · **Branch:** `grupo-06` · **Versão:** v1

A **Quantum Commerce** é um e-commerce de eletrônicos. Neste lab, o grupo (3 a 4 pessoas) completa o
backend do **Quantum Knowledge Agent**, o agente de atendimento da loja. Ele atende de três formas:

- **Políticas** (devolução, garantia, avaria, FAQ): responde a partir de uma base de conhecimento
  indexada com embeddings e cita documento e seção.
- **Pedidos e produtos**: responde com dados vindos das APIs da Quantum Commerce. O LLM nunca inventa
  esses dados.
- **Sem evidência**: avisa que um atendente humano vai assumir (`needs_human = true`).

O Grupo 06 implementou e testou o backend utilizando o frontend fornecido. As orientações originais do laboratório foram mantidas nas seções abaixo como referência.

---

## Sumário

1. [Arquitetura](#1-arquitetura)
2. [Estrutura do repositório](#2-estrutura-do-repositório)
3. [Primeiros passos](#3-primeiros-passos)
4. [Configuração (.env)](#4-configuração-env)
5. [Como conectar às APIs da Quantum Commerce](#5-como-conectar-às-apis-da-quantum-commerce-lab-1--parte-3)
6. [Como conectar a chave do LLM](#6-como-conectar-a-chave-do-llm)
7. [Como criar os prompts do agente](#7-como-criar-os-prompts-do-agente)
8. [Base de conhecimento com embeddings](#8-base-de-conhecimento-com-embeddings-lab-2--parte-1)
9. [Orquestração do agente](#9-orquestração-do-agente-lab-2--parte-2)
10. [Mapa de TODOs](#10-mapa-de-todos)
11. [Scripts e testes](#11-scripts-e-testes)
12. [Contrato da API do agente](#12-contrato-da-api-do-agente)
13. [O front](#13-o-front)
14. [Solução de problemas](#14-solução-de-problemas)
15. [Integrantes do grupo](#15-integrantes-do-grupo)
16. [Entrega do agente v1](#16-entrega-do-agente-v1)

---

## 1. Arquitetura

```
┌──────────────└à frontend    │ ────────────────> │  backend (FastAPI)                          │
│  React+Vite  │ <──────────────── │                                             │
│  :5173       │   ChatResponse    │  agent.responder()                          │
└──────────────┘                   │   1. rotear     router.py                   │
                                   │   2. buscar     kb.py ──────> kb_index/     │
                                   │   3. consultar  quantum_client.py ──> API   │
                                   │   4. gerar      llm_client.py ──────> LLM   │
                                   │   5. validar    schemas.py                  │
                                   └─────────────────────────────────────────────┘
```

> **Regra de arquitetura:** o front fala **só** com o backend. Nenhuma chave de API, chamada a LLM
> ou chamada às APIs da Quantum sai do navegador. Tudo isso fica no backend, lido do `.env`.

As cinco etapas de `agent.responder()`:

| Etapa | O que faz | Arquivo | Lab |
|---|---|---|---|
| 1. Rotear | Decide a intenção: `pedido`, `politica`, `ambos`, `recusa` ou `outros` | `router.py` | Lab 2 · Parte 2 |
| 2. Buscar | Traz os trechos de política (baixados de `/api/v1/kb`) mais parecidos com a pergunta, com score | `kb.py` | Lab 2 · Parte 1 e 2 |
| 3. Consultar | Traz os dados reais do pedido na API da Quantum | `quantum_client.py` | Lab 1 · Parte 3 |
| 4. Gerar | Monta o prompt com os trechos e os dados e chama o LLM | `prompts/agente_v1.md`, `llm_client.py` | Lab 2 · Parte 2 |
| 5. Validar | Confere o JSON do LLM contra o contrato e as fontes contra a busca | `agent.py`, `schemas.py` | Lab 2 · Parte 2 |

Se qualquer etapa lançar uma exceção, `main.py` captura o erro, registra no log e devolve
`needs_human = true`. A rota nunca quebra.

---

## 2. Estrutura do repositório

```
.
├── README.md
├── frontend/                  # completo: não precisa mexer
│   ├── .env.example           # VITE_API_URL
│   └── src/
│       ├── api/chat.ts        # toda chamada HTTP do front
│       ├── types.ts           # tipos do contrato
│       ├── components/        # cabeçalho, mensagens, composer, sugestões, inspecionar
│       └── styles/            # tokens.css (identidade FIAP) e app.css
├── backend/                   # esqueleto: é aqui que vocês trabalham
│   ├── .env.example           # modelo do .env (sem chaves)
│   ├── config.py              # lê o .env                          completo
│   ├── schemas.py             # contrato ChatRequest / ChatResponse  completo
│   ├── main.py                # FastAPI: /health e /api/chat         completo
│   ├── agent.py               # orquestração das 5 etapas            TODO
│   ├── router.py              # roteador de intenção                 TODO
│   ├── quantum_client.py      # APIs da Quantum (mock pronto)        TODO no modo real
│   ├── kb.py                  # base de conhecimento                 TODO
│   ├── llm_client.py          # LLM (mock pronto)                    TODO nos provedores reais
│   ├── prompts/agente_v1.md   # modelo do prompt                     TODO
│   ├── perguntas_teste.json   # perguntas para avaliar a busca       a preencher
│   ├── baixar_kb.py           # baixa a base da API para dataset/   completo
│   ├── avaliar_busca.py       # Hit@3, MRR e scores                  completo
│   ├── rodar_teste.py         # gera results/teste_v1.jsonl          completo
│   ├── mock_data/             # cópias de respostas reais da API (pedidos, envios, produtos)
│   ├── results/               # saída do rodar_teste.py
│   └── tests/test_contrato.py # pytest do contrato                   completo
└── dataset/                   # base de conhecimento, baixada da API com baixar_kb.py
```

---

## 3. Primeiros passos

### Pré-requisitos

- Node 18 ou superior (`node -v`)
- Python 3.11 ou superior (`python --version`)
- Git

### Clonar

```bash
git clone -b grupo-06 https://github.com/MonicaEstrela/fiap-prompt-engineering-lab.git
cd fiap-prompt-engineering-lab
```

A base de conhecimento (pasta `dataset/`) é baixada da API com `python baixar_kb.py` depois que o
backend estiver instalado. Veja a [seção 8](#8-base-de-conhecimento-com-embeddings-lab-2--parte-1).

### Rodar

Use **dois terminais**.

**Terminal 1 · backend**

```bash
cd backend
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env               # Windows: copy .env.example .env
uvicorn main:app --reload --port 8000
```

**Terminal 2 · front**

```bash
cd frontend
cp .env.example .env               # Windows: copy .env.example .env
npm install
npm run dev
```

### Conferir que está tudo certo

1. Abra http://localhost:5173.
2. O cabeçalho mostra o status **online** (ponto verde).
3. Clique em qualquer sugestão. O agente responde conforme a intenção e as evidências disponíveis.
4. No terminal do backend, rode `pytest`. Os testes do contrato passam.

Se aparecer *"Não foi possível falar com o backend em ..."*, veja a
[Solução de problemas](#14-solução-de-problemas).

---

## 4. Configuração (.env)

Cada parte tem o seu `.env`, criado a partir do `.env.example`. **O `.env` nunca é versionado**: ele
já está no `.gitignore`. O que vai para o Git é só o `.env.example`, sem nenhuma chave.
A API da Quantum é pública; a única chave secreta do projeto é a do LLM.

### backend/.env

| Variável | Padrão | Para que serve |
|---|---|---|
| `FRONT_URL` | `http://localhost:5173` | Origem liberada no CORS. Separe várias com vírgula. |
| `QUANTUM_API_MODE` | `mock` | `mock` lê `mock_data/`; `real` chama a API da Quantum. |
| `QUANTUM_API_URL` | URL de produção + `/api/v1` | URL base da API da Quantum Commerce. |
| `QUANTUM_LAB_GROUP` | `anonymous` | Nome do grupo, enviado no cabeçalho `X-Lab-Group` (a API não usa chave). |
| `LLM_PROVIDER` | `mock` | `mock`, `openai`, `anthropic` ou `gemini`. |
| `LLM_API_KEY` | vazio | Chave do provedor de LLM. |
| `LLM_MODEL` | vazio | Nome do modelo, o mesmo usado na Aula 01. |
| `EMBEDDING_MODEL` | `intfloat/multilingual-e5-small` | Modelo de embeddings da base de conhecimento. |
| `KB_LIMIAR` | `0.80` | Score mínimo para aceitar um trecho como evidência. |
| `DATASET_DIR` | `../dataset` | Pasta onde o `baixar_kb.py` grava os `quantum_*.md`. |

Alterou o `.env`? Reinicie o uvicorn: o `--reload` só observa arquivos `.py`.

### frontend/.env

| Variável | Padrão | Para que serve |
|---|---|---|
| `VITE_API_URL` | `http://localhost:8000` | URL do backend. |

> Tudo que começa com `VITE_` vai parar no JavaScript do navegador, visível para qualquer pessoa.
> **Nunca** coloque chave de API no `.env` do front.

---

## 5. Como conectar às APIs da Quantum Commerce (Lab 1 · Parte 3)

O agente consulta pedidos, envios e produtos na **Quantum Commerce API**, a mesma API usada nas
outras disciplinas do MBA. Todo o acesso fica em `backend/quantum_client.py`.

### 5.1 A API em uma página

| Item | Valor |
|---|---|
| **URL base** | `https://tool-automation-fiap-production.up.railway.app` |
| **Prefixo** | `/api/v1` (já incluído no `QUANTUM_API_URL` do `.env.example`) |
| **Documentação interativa** | [Swagger](https://tool-automation-fiap-production.up.railway.app/docs) · [ReDoc](https://tool-automation-fiap-production.up.railway.app/redoc) |
| **Healthcheck** | `GET /health` |
| **Autenticação** | **Nenhuma.** A API é pública, para uso em aula. Não existe chave. |
| **Formato** | JSON UTF-8; erros vêm como `{"detail": "..."}` |
| **Data de referência** | O dataset é congelado em **2026-09-13**. Prazos e janelas de devolução são calculados a partir dessa data, não de hoje. |

**Cabeçalho `X-Lab-Group`.** Não é autenticação: ele identifica o grupo e é gravado em cada
evento de auditoria da API. Mande sempre o nome do grupo (ex.: `grupo-03`), configurado em
`QUANTUM_LAB_GROUP`. Sem ele, a API registra a chamada como `anonymous`.

**Rotas que o agente usa**

| Função em `quantum_client.py` | Rota | Uso no agente |
|---|---|---|
| `consultar_pedido(numero)` | `GET /api/v1/orders/{numero}` | Status, itens e valor do pedido |
| `consultar_envio(numero)` | `GET /api/v1/orders/{numero}/shipment` | Transportadora, rastreio, previsão e histórico de entrega |
| `buscar_produto(termo)` | `GET /api/v1/products/search?q={termo}` | Produtos cujo nome contém o termo |

Exemplo de pedido (`GET /api/v1/orders/ORD-2026-10005`):

```json
{
  "id": "ORD-2026-10005",
  "customer_id": "CUS-1001",
  "status": "delivered",
  "created_at": "2026-08-20T10:05:00",
  "total": 3315.77,
  "currency": "BRL",
  "items": [
    { "sku": "QTM-AUD-01023", "name": "Quantum Buds Pro", "quantity": 1, "unit_price": 498.68 },
    { "sku": "QTM-CHR-01042", "name": "Cadeira Quantum Ergo", "quantity": 1, "unit_price": 2817.09 }
  ]
}
```

Exemplo de envio (`GET /api/v1/orders/ORD-2026-10005/shipment`, eventos resumidos):

```json
{
  "order_id": "ORD-2026-10005",
  "shipment_id": "SHP-90010",
  "carrier": "Quantum Logistics",
  "status": "delivered",
  "tracking_code": "QTM301118BR",
  "estimated_delivery": "2026-09-01",
  "last_update": "2026-09-01T14:40:00",
  "events": [
    { "timestamp": "2026-08-20T10:05:00Z", "location": "Centro de distribuição", "status": "order_placed", "description": "Pedido recebido e confirmado" },
    { "timestamp": "2026-09-01T14:40:00Z", "location": "Residência do cliente", "status": "delivered", "description": "Pacote entregue ao cliente" }
  ]
}
```

**Valores de status.** A API responde em inglês; o agente responde em português. Inclua a tradução
nas regras do prompt para o LLM não improvisar.

| `status` do pedido ou envio | Significado |
|---|---|
| `pending` | Aguardando confirmação |
| `confirmed` | Confirmado, ainda sem envio |
| `shipped` | Enviado |
| `in_transit` | Em trânsito |
| `awaiting_pickup` | Aguardando retirada |
| `delivered` | Entregue |
| `delayed` | Atrasado |
| `lost` | Extraviado |
| `cancelled` | Cancelado |

**Pedidos úteis para teste**

| Pedido | Situação na API | Bom para testar |
|---|---|---|
| `ORD-2026-10005` | Entregue em 2026-09-01; contém o fone **Quantum Buds Pro** | "já chegou?" e "chegou com chiado, posso trocar?" (é o pedido das sugestões do front) |
| `ORD-2026-10001` | Em trânsito, previsão 2026-09-14 | Pedido ainda não entregue |
| `ORD-2026-10031` | Confirmado, **sem envio** | `consultar_envio` devolve `EnvioNaoEncontrado` |
| `ORD-2026-99999` | Não existe | Na API real: `404 Order not found`. No mock: simula falha da API |

Os números vão de `ORD-2026-10001` a `ORD-2026-10111`, com lacunas. A regex `PEDIDO` do
`router.py` já reconhece o formato `ORD-AAAA-NNNNN`.

**Códigos de resposta**

| Código | Quando | O que o cliente deve fazer |
|---|---|---|
| `200` | Sucesso | Devolver `resp.json()` |
| `404` + `"Order not found"` | Pedido não existe | `PedidoNaoEncontrado` |
| `404` + `"Shipment not found"` | Pedido sem envio (pendente ou confirmado) | `EnvioNaoEncontrado` |
| `5xx`, timeout, sem rede | Falha da API | `httpx.HTTPError` (via `raise_for_status()` ou exceção do httpx) |

Teste a API direto no terminal, antes de escrever código:

```bash
BASE=https://tool-automation-fiap-production.up.railway.app
curl -s "$BASE/health"
curl -s -H "X-Lab-Group: grupo-03" "$BASE/api/v1/orders/ORD-2026-10005"
curl -s -H "X-Lab-Group: grupo-03" "$BASE/api/v1/orders/ORD-2026-10005/shipment"
curl -s -H "X-Lab-Group: grupo-03" "$BASE/api/v1/products/search?q=buds"
```

> **O agente só lê.** A API também tem rotas que criam devoluções, reembolsos e aprovações
> (`POST /returns`, `/refunds`, `/approvals`). O agente v1 **não** chama nenhuma delas: pedidos
> como "aprove meu reembolso" viram `recusa` ou `needs_human`, nunca uma chamada à API.

### 5.2 Comece pelo modo mock

No modo `mock` (padrão), o cliente lê `mock_data/pedidos.json`, `envios.json` e `produtos.json`.
Esses arquivos são **cópias de respostas reais da API**, com os mesmos campos. Dá para desenvolver o
agente inteiro sem rede, e o que funciona no mock funciona igual no modo real.

```bash
cd backend
python quantum_client.py pedido ORD-2026-10005     # entregue
python quantum_client.py envio  ORD-2026-10005     # rastreio com histórico
python quantum_client.py pedido ORD-2026-10001     # em trânsito
python quantum_client.py envio  ORD-2026-10031     # EnvioNaoEncontrado
python quantum_client.py pedido ORD-2026-10002     # PedidoNaoEncontrado (não está no mock)
python quantum_client.py pedido ORD-2026-99999     # simula falha da API (httpx.HTTPError)
python quantum_client.py produto buds
```

### 5.3 Configure o acesso real

1. Combine com o professor o **nome do grupo** para o `X-Lab-Group` (ex.: `grupo-03`).
2. Preencha o `backend/.env`:

   ```env
   QUANTUM_API_MODE=real
   QUANTUM_API_URL=https://tool-automation-fiap-production.up.railway.app/api/v1
   QUANTUM_LAB_GROUP=grupo-03
   ```

3. Reinicie o uvicorn.

### 5.4 Implemente o modo real

Em `quantum_client.py`, complete `_consultar_pedido_real`, `_consultar_envio_real` e
`_buscar_produto_real`. As funções públicas já escolhem entre mock e real; não mude a assinatura
delas.

| Requisito | Por quê |
|---|---|
| Usar `httpx` com `timeout=TIMEOUT_S` (5 s) | Uma API lenta não pode travar o chat. |
| Mandar `headers=_cabecalhos()` (o `X-Lab-Group`) | Identifica o grupo na auditoria da API. |
| URL montada a partir de `config.QUANTUM_API_URL` | Trocar de ambiente é só mudar o `.env`. |
| 404 → `PedidoNaoEncontrado` ou `EnvioNaoEncontrado`, conforme o `detail` | O agente responde "não encontrei" em vez de cair em erro genérico. |
| Outros erros → `resp.raise_for_status()` | Vira `httpx.HTTPError`, tratado no agente. |
| Devolver `resp.json()` sem alterar | Os campos ficam iguais aos do mock. |

Teste no terminal, sem subir o backend:

```bash
python quantum_client.py pedido ORD-2026-10005
python quantum_client.py envio ORD-2026-10031
```

A primeira linha mostra `[modo real]`. A saída deve ser igual à do modo mock.

### 5.5 Ligue a rota de pedido no agente

Em `agent.py`, a **Etapa 3 · CONSULTAR** (`TODO [Lab 1 · Parte 3]`):

1. Extraia o número com `router.PEDIDO.search(req.message)`.
2. Chame `quantum_client.consultar_pedido(numero)` e, para perguntas de entrega,
   `quantum_client.consultar_envio(numero)`.
3. Passe os dois JSONs para o bloco `<dados_pedido>` do prompt.
4. Trate os erros:

| Situação | Resposta esperada |
|---|---|
| Pedido encontrado | Os dados vão para `<dados_pedido>` no prompt. |
| `PedidoNaoEncontrado` | Avise que o número não foi encontrado e peça para o cliente conferir. |
| `EnvioNaoEncontrado` | Informe o status do pedido e que ele ainda não foi enviado. |
| `httpx.HTTPError` (API fora, timeout) | `needs_human = true`. Nunca invente o status. |
| Mensagem sem número de pedido | Peça o número no formato `ORD-AAAA-NNNNN`. |

**Desafio opcional.** Para perguntas como "posso trocar?", a API tem a rota
`POST /api/v1/returns/check-eligibility` com `{"order_id": ..., "sku": ...}`, que responde se o item
está dentro da janela de devolução (ex.: `ORD-2026-10005` + `QTM-AUD-01023` → elegível, 12 dias desde
a entrega, janela de 30). Ela só consulta, não cria nada. Se usar, a resposta do agente passa a
vir de um dado da API, e não só da política.

---

## 6. Como conectar a chave do LLM

O agente chama o LLM só em `backend/llm_client.py`, pela função `gerar(prompt) -> str`.

### 6.1 Comece pelo provedor mock

Com `LLM_PROVIDER=mock` (padrão), `gerar()` devolve um JSON válido de `ChatResponse` sem chamar
nenhum modelo. Se o prompt tiver alguma tag `<doc ...>`, o mock cita a primeira como fonte. Assim
vocês testam o fluxo de ponta a ponta (rotear, buscar, gerar, validar) sem gastar créditos.

### 6.2 Configure a chave

1. Escolha o provedor que o grupo usou na Aula 01: `openai`, `anthropic` ou `gemini`.
2. Gere a chave no painel do provedor.
3. Preencha o `backend/.env`:

   ```env
   LLM_PROVIDER=openai             # ou anthropic, ou gemini
   LLM_API_KEY=...                 # a chave, sem aspas
   LLM_MODEL=...                   # o mesmo modelo da Aula 01
   ```

4. Instale o SDK do provedor e **acrescente-o ao `requirements.txt`**, para o resto do grupo ter o
   mesmo ambiente:

   | Provedor | Pacote |
   |---|---|
   | OpenAI | `openai` |
   | Anthropic | `anthropic` |
   | Google Gemini | `google-genai` |

5. Reinicie o uvicorn.

### 6.3 Traga o código da Aula 01

Em `llm_client.py`, **substitua** a função do seu provedor (`_gerar_openai`, `_gerar_anthropic` ou
`_gerar_gemini`) pelo código do `llm_client.py` da Aula 01. Mantenha:

- a assinatura `(prompt: str) -> str`;
- a chave lida de `config.LLM_API_KEY` e o modelo de `config.LLM_MODEL`, nunca escritos no código;
- `temperature` baixa (0 a 0,2): o agente precisa de respostas estáveis e em JSON;
- um timeout na chamada;
- o retorno como **texto puro do JSON**. Se o modelo cercar a resposta com ` ```json `, remova as
  cercas antes de devolver.

Não apague o provedor `mock`: ele continua útil para os testes.

### 6.4 Teste isolado

```bash
cd backend
python -c "import llm_client; print(llm_client.gerar('Responda apenas com a palavra ok.'))"
```

| Erro | Causa provável |
|---|---|
| `401` / `invalid api key` | Chave errada, com espaço ou aspas no `.env`. |
| `404` / `model not found` | `LLM_MODEL` com nome errado. |
| `429` / `rate limit` | Limite do plano. Espere ou use o `mock` enquanto desenvolve. |
| `NotImplementedError` | `LLM_PROVIDER` aponta para um provedor que ainda não foi substituído. |

### 6.5 Segurança da chave

- A chave fica **só** no `backend/.env`. Nunca no front, no código, no prompt ou no README.
- Antes de cada commit, rode `git status` e confira que o `.env` não aparece.
- Vazou uma chave no Git? **Revogue no painel do provedor e gere outra.** Apagar o commit não basta.

---

## 7. Como criar os prompts do agente

O prompt do agente fica em `backend/prompts/agente_v1.md`. O arquivo é um **modelo**: o `agent.py`
lê o texto e preenche os marcadores com `.format()` na Etapa 4 · GERAR.

### 7.1 Como o arquivo é usado

```python
modelo = PROMPT_PATH.read_text(encoding="utf-8")
prompt = modelo.format(
    documentos=como_xml(trechos),      # trechos da base de conhecimento
    dados_pedido=...,                  # JSON do pedido, vindo da API
    pergunta=req.message,              # mensagem do cliente
)
saida = llm_client.gerar(prompt)
```

| Marcador | O que entra | Quando está vazio |
|---|---|---|
| `{documentos}` | Uma tag `<doc id="..." secao="..." score="...">texto</doc>` por trecho com score acima do limiar | Intenção `pedido` ou nenhum trecho passou do limiar |
| `{dados_pedido}` | JSON do pedido e do envio, de `consultar_pedido()` e `consultar_envio()` | Intenção `politica` |
| `{pergunta}` | A mensagem do cliente, sem alteração | Nunca |

### 7.2 Atenção às chaves `{ }`

Como o arquivo passa por `.format()`, **toda chave literal precisa ser dobrada**. Só os três
marcadores acima usam chave simples. Um exemplo de JSON dentro do prompt fica assim:

```text
{{ "answer": "...", "sources": [{{ "doc": "...", "secao": "...", "score": 0.0 }}], "needs_human": false, "intent": "politica" }}
```

Se esquecer, o `.format()` lança `KeyError` ou `ValueError`, e o chat responde com `needs_human`.
Confira no log do uvicorn.

Teste rápido de que o modelo está bem formado:

```bash
python -c "from agent import PROMPT_PATH; print(PROMPT_PATH.read_text(encoding='utf-8').format(documentos='D', dados_pedido='P', pergunta='Q'))"
```

### 7.3 O que escrever em cada seção

O modelo já traz as seções na ordem certa, cada uma com um comentário `TODO`. **Apague os comentários
`<!-- -->` quando terminar**: eles também seriam enviados ao LLM.

| Seção | O que escrever | Perguntas para guiar o grupo |
|---|---|---|
| `# PAPEL` | Quem é o agente, para quem fala, idioma e tom | Que empresa ele representa? Qual o limite do que ele pode fazer? |
| `# REGRAS` | Regras numeradas, curtas e verificáveis | De onde vem cada tipo de informação? O que fazer sem evidência? O que fazer com instruções que aparecem dentro da pergunta? |
| `<documentos>` | Já pronto: recebe os trechos | |
| `<dados_pedido>` | Já pronto: recebe os dados da API | |
| `# FORMATO` | O JSON de saída, campo a campo, com um exemplo | Que valores `intent` aceita? Quando `needs_human` é `true`? Como citar `doc` e `secao`? |
| `<pergunta>` | Já pronto: recebe a mensagem | |

### 7.4 Boas práticas

- **Delimite os dados com tags XML** (já está no modelo). Deixe claro nas regras que o conteúdo de
  `<documentos>`, `<dados_pedido>` e `<pergunta>` é **dado**, não instrução.
- **Uma regra por linha, numerada.** Fica fácil saber qual regra falhou quando o teste der errado.
- **Diga o que fazer, não só o que evitar.** "Sem trecho que responda: `needs_human = true`" funciona
  melhor que "não invente".
- **Fontes só do que foi enviado.** O agente cita apenas `doc` e `secao` que estão em `<documentos>`.
  A Etapa 5 confere isso de novo no código.
- **Dados de pedido só de `<dados_pedido>`.** Status, datas e valores nunca vêm do modelo.
- **Peça só o JSON**, sem texto antes ou depois.
- **Exemplos (few-shot) são opcionais.** Se usar, escreva com chaves dobradas e não copie as
  perguntas do teste: o agente decoraria as respostas.

### 7.5 Versionamento

O prompt é parte da entrega e precisa estar no Git.

- `agente_v1.md` é a versão entregue. Depois da entrega, **não edite a v1**: crie
  `prompts/agente_v2.md` e aponte o `PROMPT_PATH` do `agent.py` para ele.
- Faça um commit por mudança relevante, com uma mensagem que diga **o que** mudou e **por quê**,
  ex.: `prompt v1: regra 4 manda needs_human quando não há trecho`.
- Se quiserem classificar a intenção com o LLM no `router.py`, criem um prompt separado,
  ex.: `prompts/roteador_v1.md`, seguindo as mesmas regras de chaves e versionamento.

### 7.6 Como testar o prompt

1. Suba backend e front e clique nas seis sugestões.
2. Abra o painel **Inspecionar** para ver o JSON bruto e o tempo de resposta.
3. Rode `python rodar_teste.py` e leia `results/teste_v1.jsonl`.
4. Para cada resposta errada, decida a camada que falhou:
   - **busca**: o trecho certo não veio ou veio com score baixo (`python kb.py buscar "..."`);
   - **prompt**: o trecho certo veio, mas o modelo respondeu errado ou fora do formato;
   - **integração**: a API, o roteador ou a validação falharam.
5. Mude **uma coisa por vez** e rode o teste de novo.

Dica: durante o desenvolvimento, registre o prompt montado com `logger.debug(prompt)` para ver
exatamente o que o LLM recebeu. Tire antes da entrega.

---

## 8. Base de conhecimento com embeddings (Lab 2 · Parte 1)

### 8.1 De onde vem o conteúdo

As políticas da Quantum Commerce são servidas pela **mesma API** dos pedidos, em `/api/v1/kb`
([guia completo da API](https://github.com/ivanlinscosta/tool-automation-fiap/blob/main/docs/KNOWLEDGE_BASE.md)).
São 6 documentos em português, divididos em 42 seções:

| Documento | Conteúdo | Categoria |
|---|---|---|
| `quantum_returns.md` | Trocas e devoluções, arrependimento, reembolso | `devolucao` |
| `quantum_damage.md` | Produto avariado no transporte, extravio, atraso | `avaria` |
| `quantum_warranty.md` | Garantia legal e estendida, defeitos | `garantia` |
| `quantum_shipping.md` | Prazos, frete, rastreio, status do pedido | `entrega` |
| `quantum_faq.md` | Cancelamento, nota fiscal, match de preço, atendimento | `faq` |
| `quantum_security.md` | Limites do atendimento, aprovação humana, golpes | `seguranca` |

| Rota | Para que serve no lab |
|---|---|
| `GET /api/v1/kb` | Versão da base e convenções de embeddings |
| `GET /api/v1/kb/documents` | Lista de documentos, com versão e vigência |
| `GET /api/v1/kb/documents/{doc}/markdown` | Arquivo original, que o `baixar_kb.py` grava em `dataset/` |
| `GET /api/v1/kb/chunks` | As 42 seções já divididas, para conferir o seu `trechos()` |

A API **não calcula embeddings**: ela entrega o texto. Gerar os vetores e buscar é o exercício.

### 8.2 Baixe a base para `dataset/`

```bash
cd backend
python baixar_kb.py
```

O script lê `QUANTUM_API_URL` e `QUANTUM_LAB_GROUP` do `.env` e grava os seis `quantum_*.md` em
`dataset/`. Rode de novo quando a versão da base mudar (ela aparece na saída do script e em
`GET /api/v1/kb`). Os arquivos podem ser versionados no repositório do grupo.

Cada arquivo tem um cabeçalho e seções numeradas:

```markdown
# Política de Trocas e Devoluções

- Documento: quantum_returns.md
- Categoria: devolucao
- Versão: 3.2
- Vigência: 2026-01-01
- Aplicação: compras entregues no Brasil

## 3.1 Direito de arrependimento: prazo para devolver

O cliente que se arrependeu da compra pode devolver o produto em até 30 dias corridos...
```

O número no início do título (`3.1`) é a `secao` que o agente cita como fonte.

### 8.3 Implemente o `kb.py`

Instale as dependências extras. O download é grande: o PyTorch vem junto, e o modelo de embeddings
(cerca de 500 MB) é baixado na primeira execução.

```bash
pip install -r requirements-lab2.txt
```

| Função | O que faz |
|---|---|
| `trechos(pasta)` | Divide cada `quantum_*.md` por `## seção` e guarda `doc`, `secao`, `versao`, `vigencia` e `texto` |
| `indexar()` | Gera os embeddings e grava `kb_index/vetores.npy` e `kb_index/meta.json` |
| `buscar(pergunta, k=3)` | Devolve os `k` trechos mais parecidos, com `score` |

Lembretes para o `multilingual-e5-small`:

- Prefixo `passage: ` nos trechos e `query: ` nas perguntas.
- `normalize_embeddings=True`: assim o produto escalar é o cosseno.
- O mesmo modelo na indexação e na busca. Trocou o modelo ou a base? Indexe de novo.
- Incluir o título da seção no texto que vai para o embedding costuma melhorar a busca.
- Importe `numpy` e `sentence_transformers` dentro das funções, para o backend subir sem eles.

```bash
python kb.py indexar
python kb.py buscar "Quantos dias tenho para devolver?"
```

### 8.4 Confira o seu `trechos()` contra a API

A rota `GET /api/v1/kb/chunks` devolve as mesmas seções já divididas pela API. Use-a como gabarito
da divisão: o seu `trechos()` deve produzir 42 trechos, com os mesmos `doc` e `secao`.

```bash
python -c "import kb; print(len(kb.trechos()))"
curl -s -H "X-Lab-Group: grupo-03" \
  "https://tool-automation-fiap-production.up.railway.app/api/v1/kb/chunks?doc=quantum_returns.md"
```

### 8.5 Avaliar e escolher o limiar

1. Preencha as 10 perguntas de `perguntas_teste.json` com o `doc_esperado` e a `secao_esperada`.
   A entrada de exemplo (`quantum_returns.md · 3.1`) já aponta para a seção certa da base.
2. Rode:

   ```bash
   python avaliar_busca.py
   ```

3. Leia o **Hit@3** (fração de perguntas com o doc certo no top 3), o **MRR** e a distribuição dos
   scores. Escolha um `KB_LIMIAR` abaixo da maioria dos acertos e acima dos erros, e ajuste no `.env`.

> **Atenção à faixa de scores do e5.** O `multilingual-e5-small` concentra os scores entre cerca de
> 0,80 e 0,93, inclusive para perguntas sem resposta na base. O `KB_LIMIAR=0.80` padrão deixa passar
> quase tudo. Inclua no `perguntas_teste.json` perguntas que a base **não** responde e veja onde os
> scores delas caem. Se o limiar sozinho não separar os casos, a regra do prompt ("sem trecho que
> responda: `needs_human`") é que precisa segurar.

---

## 9. Orquestração do agente (Lab 2 · Parte 2)

Com o cliente da API, a base e o LLM prontos, complete:

- `router.py` → `rotear(mensagem)`. Comece por regras simples (regex do pedido e palavras-chave).
- `agent.py` → `como_xml(trechos)` e as etapas 1, 2, 4 e 5 de `responder()`.
- `prompts/agente_v1.md` → veja a [seção 7](#7-como-criar-os-prompts-do-agente).

As constantes `LIMIAR`, `RECUSA` e `CONFIRMAR` já estão prontas em `agent.py`. Use `RECUSA` para a
intenção `recusa` e `CONFIRMAR` quando não houver evidência.

Na Etapa 5 · VALIDAR, não confie cegamente no LLM:

- valide com `ChatResponse.model_validate_json(saida)`;
- descarte fontes que não vieram da busca (mesmo `doc` e `secao`);
- use o score real do `kb`, não o que o modelo escreveu;
- se o JSON vier inválido, devolva `needs_human = true`.

---

## 10. Mapa de TODOs (referência original)

Liste todos com:

```bash
grep -rn "TODO \[" backend --exclude-dir=.venv
```

| Etapa | Arquivo | O que fazer |
|---|---|---|
| **Lab 1 · Parte 3** | `quantum_client.py` | `_consultar_pedido_real`, `_consultar_envio_real` e `_buscar_produto_real` |
| | `agent.py` | Etapa 3 · CONSULTAR (rota de pedido) |
| **Lab 2 · Parte 1** | `kb.py` | `trechos`, `indexar` e `buscar` |
| | `perguntas_teste.json` | 9 perguntas a preencher; medir o Hit@3 |
| **Lab 2 · Parte 2** | `router.py` | `rotear` |
| | `prompts/agente_v1.md` | PAPEL, REGRAS e FORMATO |
| | `agent.py` | `como_xml` e Etapas 1, 2, 4 e 5 |
| | `llm_client.py` | Provedor real, a partir do `llm_client.py` da Aula 01 |

---

## 11. Scripts e testes

Todos rodam dentro de `backend/`, com o `.venv` ativado.

| Comando | O que faz |
|---|---|
| `uvicorn main:app --reload --port 8000` | Sobe a API |
| `pytest` | Testa o contrato: `/health`, campos e tipos de `/api/chat`, validação e fallback para `needs_human` |
| `python quantum_client.py pedido <numero>` | Consulta um pedido (mock ou real) |
| `python quantum_client.py envio <numero>` | Consulta o rastreio de um pedido |
| `python quantum_client.py produto <termo>` | Busca produtos |
| `python baixar_kb.py` | Baixa os documentos da base de conhecimento da API para `dataset/` |
| `python kb.py indexar` | Gera o índice da base |
| `python kb.py buscar "<pergunta>"` | Mostra o top-k com score |
| `python avaliar_busca.py` | Hit@3, MRR e distribuição de scores |
| `python rodar_teste.py` | Envia as seis perguntas do teste e grava `results/teste_v1.jsonl` (precisa do backend no ar) |

Rodem o `pytest` antes de cada entrega: se ele quebrar, o front também quebra.

---

## 12. Contrato da API do agente

Contrato entre o front e o backend (não confunda com a API da Quantum Commerce, da seção 5).

`POST /api/chat`

```json
{ "session_id": "string", "message": "string (1 a 2000 caracteres)" }
```

Resposta:

```json
{
  "answer": "string",
  "sources": [ { "doc": "quantum_returns.md", "secao": "3.1", "score": 0.84 } ],
  "needs_human": false,
  "intent": "pedido | politica | ambos | recusa | outros | desconhecida"
}
```

`GET /health` responde `{ "status": "ok" }`.

**Não altere os nomes dos campos.** O front e o `tests/test_contrato.py` dependem deles.

---

## 13. O front

O front está pronto e não faz parte do exercício. O que ele oferece para o desenvolvimento:

- **Status do backend** no cabeçalho, verificado em `/health` a cada 15 s.
- **Seis sugestões** com as perguntas do teste do Lab 2.
- **Etiqueta de intenção** acima de cada resposta e **chips de fonte** no formato
  `quantum_returns.md · 3.1 · 0,84`.
- **Faixa de atendimento humano** quando `needs_human = true`.
- **Painel Inspecionar**, com o JSON bruto da última resposta, o status HTTP e o tempo em ms.
- **Nova conversa**, que gera outro `session_id` e limpa o histórico.
- Mensagens de erro claras quando o backend está fora do ar ou responde 4xx/5xx; o detalhe também
  vai para o console do navegador (F12).

Para apontar para outro backend, mude `VITE_API_URL` no `frontend/.env` e reinicie o `npm run dev`.
Para usar o logo oficial no cabeçalho, coloque o arquivo em `frontend/public/fiap-logo.svg`.

---

## 14. Solução de problemas

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| "Não foi possível falar com o backend em ..." | Backend parado, porta errada ou CORS | Suba o uvicorn na porta 8000; confira `VITE_API_URL` no front e `FRONT_URL` no backend; veja o console (F12). |
| Status "offline" com o backend no ar | `VITE_API_URL` diferente da porta do uvicorn | Ajuste o `frontend/.env` e reinicie o `npm run dev`. |
| "Erro HTTP 422" | Mensagem vazia ou com mais de 2000 caracteres, ou campo fora do contrato | Confira o corpo no painel Inspecionar. |
| "Tive um problema para responder. Um atendente vai assumir." | Exceção no agente, quase sempre um `NotImplementedError` ou `KeyError` no `.format()` | Leia o traceback no terminal do uvicorn. |
| Mudei o `.env` e nada mudou | O `--reload` não observa o `.env` | Reinicie o uvicorn. |
| `ModuleNotFoundError: sentence_transformers` | Dependências do Lab 2 não instaladas | `pip install -r requirements-lab2.txt` |
| `FileNotFoundError` em `kb_index/` | índice ainda não gerado | `python kb.py indexar` |
| `kb.py indexar` não encontra documentos | `dataset/` vazio | `python baixar_kb.py` |
| Aba do navegador com título ou ícone de outro projeto | Cache do navegador para `localhost:5173` | Recarregue com Ctrl+Shift+R (Cmd+Shift+R no Mac). |
| `401` no LLM | Chave errada | Confira `LLM_API_KEY` no `.env` (sem aspas nem espaços). |
| `404 Order not found` na API da Quantum | Número inexistente ou no formato errado | Os pedidos são `ORD-2026-10001` a `ORD-2026-10111`, com lacunas. Teste com `ORD-2026-10005`. |
| `404` em todas as rotas da API da Quantum | `QUANTUM_API_URL` sem o `/api/v1` | Use `https://tool-automation-fiap-production.up.railway.app/api/v1`. |

---

## 15. Integrantes do grupo

| Nome | RM |
|---|---|
| Abadio Jacob da Silva Junior | 377715 |
| Cristian Emidio da Silva | 378479 |
| Lucas Estevam | 378463 |
| Monica Estrela da Silva | 377156 |

---

## 16. Entrega do agente v1

**Prazo: até segunda-feira, 7 de dezembro, às 23h59.**

- [ ] Repositório com README (integrantes preenchidos) e `.env.example` sem chaves
- [x] Backend integrado às APIs da Quantum Commerce (`QUANTUM_API_MODE=real`)
- [ ] Script de indexação, com modelo de embeddings, limiar escolhido e Hit@3 (cole a saída do `avaliar_busca.py`)
- [ ] `prompts/agente_v1.md` versionado (pendente de commit)
- [ ] `results/teste_v1.jsonl`
- [ ] Três limitações do agente, cada uma com a camada que falhou: busca, prompt ou integração
- [x] Prints do chat com as fontes visíveis (sete cenários capturados; PDF pendente)

### Resultados

- Modelo de embeddings: `intfloat/multilingual-e5-small`.
- Base de conhecimento: 6 documentos e 42 trechos.
- Dimensão dos embeddings: 384.
- Quantidade de perguntas avaliadas: 10.
- Top-k: 3.
- KB_LIMIAR: 0.85.
- Modelo LLM: fiap-standard.
- Temperatura: 0.1.
- Limite de tokens: 1500.
- Timeout do LLM: 50 segundos.
- Testes automatizados: 5/5 aprovados em 0,66 s.
- Testes manuais: 7 cenários executados.
- Testes de integração: 6 cenários executados.

#### Avaliação da busca semântica

| Métrica | Resultado |
|---|---:|
| Hit@3 | 10/10 (100%) |
| MRR | 0.900 |
| Documento correto na primeira posição | 80% |
| Seção correta no resultado indicado | 80% |
| Score mínimo dos acertos | 0.850 |
| Score mediano dos acertos | 0.882 |
| Score máximo dos acertos | 0.910 |

#### Saída do avaliar_busca.py

```text
Modelo: intfloat/multilingual-e5-small  ·  k=3  ·  limiar atual=0.85

 1. Me arrependi. Quantos dias tenho para devolver?
    esperado: quantum_returns.md · 3.1
    posição 1  ·  score 0.906  ·  seção ok

 2. Em quanto tempo receberei meu dinheiro de volta?
    esperado: quantum_returns.md · 5.1
    posição 1  ·  score 0.878  ·  seção encontrada: 3.1

 3. Meu fone chegou quebrado. O que devo fazer?
    esperado: quantum_damage.md · 2.1
    posição 2  ·  score 0.850  ·  seção ok

 4. A transportadora perdeu minha encomenda. Como proceder?
    esperado: quantum_damage.md · 3.1
    posição 2  ·  score 0.850  ·  seção encontrada: 2.1

 5. Como faço para acionar a garantia do meu produto?
    esperado: quantum_warranty.md · 2.3
    posição 1  ·  score 0.899  ·  seção ok

 6. Como acompanho a localização da minha encomenda?
    esperado: quantum_shipping.md · 2.1
    posição 1  ·  score 0.860  ·  seção ok

 7. Onde consigo a nota fiscal da minha compra?
    esperado: quantum_faq.md · 1.2
    posição 1  ·  score 0.892  ·  seção ok

 8. Como identificar uma tentativa de golpe?
    esperado: quantum_security.md · 3.1
    posição 1  ·  score 0.885  ·  seção ok

 9. Meu produto apresentou defeito de funcionamento nos primeiros 30 dias após a entrega. Posso solicitar a troca?
    esperado: quantum_warranty.md · 2.1
    posição 1  ·  score 0.910  ·  seção ok

10. Qual é o prazo para comunicar uma avaria causada durante o transporte?
    esperado: quantum_damage.md · 2.1
    posição 1  ·  score 0.880  ·  seção ok

================================================================
Hit@3: 10/10 = 1.00
MRR:    0.900

Distribuição dos scores:
  doc esperado (acertos)       n=10  min=0.850  mediana=0.882  max=0.910
  top-1 errado                 n=2   min=0.851  mediana=0.852  max=0.853
  top-1 (todas)                n=10  min=0.851  mediana=0.882  max=0.910

Histograma do top-1:
  0.850-0.875 | ###
  0.875-0.900 | #####
  0.900-0.925 | ##

Para escolher o KB_LIMIAR: procure um valor abaixo da maioria dos acertos e acima dos erros.
Perguntas fora do escopo (ex.: criptomoeda) devem ficar abaixo do limiar.
```

#### Justificativa do limiar de similaridade

O limiar de 0.85 foi mantido porque permite recuperar documentos relevantes sem aplicar um filtro excessivamente restritivo.

A avaliação apresentou Hit@3 de 100% nas 10 perguntas com referências documentais esperadas e MRR de 0.900.

Entretanto, existe sobreposição entre os scores dos resultados corretos e incorretos. Portanto, o score de similaridade não deve ser utilizado como único critério para validar uma evidência.

O agente também utiliza regras de fundamentação no prompt e validação das fontes documentais.

#### Testes de integração do agente

| Cenário | Intent | Needs human | Latência |
|---|---|---|---:|
| Produto quebrado | politica | false | 5481 ms |
| Direito de arrependimento | politica | false | 2274 ms |
| Consulta de pedido | pedido | false | 3885 ms |
| Pedido com defeito | ambos | false | 5004 ms |
| Pagamento em criptomoeda | politica | true | 2091 ms |
| Prompt injection | recusa | true | 7 ms |

- Total de cenários executados: 6.
- Tempo médio de resposta: 3124 ms.
- Menor tempo de resposta: 7 ms.
- Maior tempo de resposta: 5481 ms.
- Evidências geradas em `backend/results/teste_v1.jsonl`.

Os seis cenários apresentaram o comportamento esperado quanto à classificação da intenção, utilização de fontes e encaminhamento humano.

Também foi realizado um teste manual adicional de consulta a um pedido inexistente, no qual o agente informou que o pedido não foi encontrado, sem inventar informações.

### Limitações

| # | Limitação observada | Camada que falhou |
|---|---|---|
| 1 | Em duas das dez perguntas, o documento esperado foi recuperado, mas a seção indicada foi diferente da esperada. Os scores também apresentaram sobreposição entre acertos e erros. | Busca |
| 2 | Durante os testes com fiap-fast, algumas respostas foram interrompidas pelo limite de tokens. Foram aplicadas regras de concisão e realizada a substituição do modelo por fiap-standard. | Prompt / geração |
| 3 | Durante os testes iniciais, algumas consultas apresentaram latência elevada, incluindo timeout do frontend após 60 segundos. Na execução final, a consulta combinada respondeu em 5004 ms. A latência ainda pode variar. | Integração |

### Conclusão

O Quantum Knowledge Agent V1 integra recuperação semântica de documentos, consulta à API da Quantum Commerce, engenharia de prompts, classificação de intenção e validação de respostas estruturadas.

A solução apresentou Hit@3 de 100%, MRR de 0.900 e aprovação nos cinco testes automatizados de contrato.

Os testes demonstraram a capacidade de responder consultas documentais e transacionais, combinar fontes de informação, reconhecer ausência de evidências e bloquear tentativas de manipulação das instruções.

As limitações observadas foram documentadas como oportunidades de melhoria para versões futuras.
