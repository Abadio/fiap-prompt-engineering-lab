# Aula 03 · Diagnóstico da base de conhecimento

Passo 0 dos labs da Aula 03. Feito com `python baixar_kb.py`, `GET /api/v1/kb/documents` e
`GET /api/v1/kb/chunks` em 04/12/2026 (base `2026.09`).

## 1. A base em números

| Documento | Título | Categoria | Versão | Vigência | Seções | Palavras | Maior seção |
|---|---|---|---|---|---:|---:|---|
| `quantum_damage.md` | Política de Avarias e Extravios | `avaria` | 1.4 | 2026-03-01 | 7 | 347 | 2.1 (64) |
| `quantum_faq.md` | Perguntas Frequentes | `faq` | 4.0 | 2026-07-01 | 7 | 233 | 1.6 (46) |
| `quantum_returns.md` | Política de Trocas e Devoluções | `devolucao` | 3.2 | 2026-01-01 | 9 | 485 | 3.1 (71) |
| `quantum_security.md` | Segurança e Conduta do Atendimento | `seguranca` | 1.1 | 2026-02-01 | 6 | 262 | 1.2 (54) |
| `quantum_shipping.md` | Política de Entregas | `entrega` | 2.0 | 2026-01-01 | 7 | 288 | 2.2 (67) |
| `quantum_warranty.md` | Política de Garantia | `garantia` | 2.1 | 2026-01-01 | 6 | 330 | 2.1 (74) |
| **Total** | | | | | **42** | **1.945** | |

- Cada documento tem **uma versão só**, e todas estão vigentes. A API não tem campo de status.
- As seções são curtas: de 12 palavras (`quantum_faq.md` 1.7) a 74 (`quantum_warranty.md` 2.1). A
  mediana é 46,5.
- O `/kb/chunks` devolve os mesmos 42 trechos que o `kb.trechos()` do v1, com `doc` e `secao` iguais.

## 2. Seções longas e tabelas

| Item | Na base real | Consequência para os labs |
|---|---|---|
| Seções com mais de 300 palavras | **Nenhuma** na API (a maior tem 74). | Sem seção longa, o structural empata com o corte por seção e "chunk maior não é sempre melhor" não aparece. Por isso a fixture `quantum_care.md` traz a 3.1, com 318 palavras. |
| Seções com mais de 120 palavras (o `max_palavras` do `structural`) | **Nenhuma** na API. | Nas fixtures: `quantum_care.md` 3.1 (318, vira 3 chunks) e `quantum_returns_v2.md` 3.3 (142, vira 2). |
| Tabelas markdown | **Nenhuma** na API. | A fixture `quantum_care.md` 2.1 traz uma tabela de planos. A lista de países da `quantum_returns.md` 6.1 continua como tabela em prosa. |
| Dados tabulares em prosa | `quantum_returns.md` 6.1 (país → prazo de arrependimento) e `quantum_shipping.md` 2.2 (status → significado) | O valor certo fica no meio de uma lista com valores parecidos. |

## 3. Exceções longe da regra

| Onde | Exceção | Regra ou sujeito a que ela se refere | O que acontece com o `fixed` de 60 palavras |
|---|---|---|---|
| `quantum_faq.md` 1.3 | "Clientes dos segmentos premium e platinum têm até 7 dias" | Cobertura de preço em até 48 horas, no início da mesma seção | **Corta no meio da frase:** "...premium e \| platinum têm até 7 dias". O chunk 2 começa em "platinum", sem o título e sem o assunto. |
| `quantum_warranty.md` 1.2 | "Sem o registro, vale apenas a garantia legal de 90 dias" | "Eletrônicos da marca QuantumTech têm garantia estendida de 12 meses" | O chunk 1 começa em "ativar a garantia estendida...". O título "Garantia estendida QuantumTech" fica no chunk 0. |
| `quantum_returns.md` 3.3 | Fones intra-auriculares e lacre de software violado não voltam por arrependimento | Prazo de 30 dias da 3.1, duas seções antes | O chunk 4 junta o fim da 3.2 com a 3.3, que é cortada antes de "Esses itens continuam cobertos pela garantia". |
| `quantum_damage.md` 3.2 | "Atrasos superiores a 10 dias úteis após a data prevista são tratados como extravio" | Regra de extravio da 3.1 | O chunk 5 junta a 3.2 com a 4.1. |
| `quantum_damage.md` 2.3 | "deve registrar a avaria em até 7 dias corridos, conforme o item 2.2" | Prazo da 2.1 e procedimento da 2.2 | Referência cruzada: o chunk não leva o item citado. |
| `quantum_returns.md` 5.2 e 6.1 | "Exceções às regras desta política..." e "salvo regra local mais favorável" | A política inteira | Exceções genéricas, sem sujeito explícito. |
| `quantum_warranty.md` 3.1 | "baterias após 12 meses" no meio da lista de exclusões | Garantia legal de 90 dias da 1.1 | O fim da lista ("ou consertados por terceiros") vira um chunk de 6 palavras. |

## 4. As quatro armadilhas

| Armadilha | Caso | Onde | Na base real? | Perguntas |
|---|---|---|---|---|
| **(A) Versão** | 30 dias e frete pago pela Quantum (vigente) × 7 dias e frete pago pelo cliente (substituída) | `quantum_returns.md` 3.1 v3.2 × fixture 3.1 v2.0 | **Não.** Fixture. | q01 |
| **(A) Versão** | Fone intra-auricular aberto não volta (vigente) × volta (substituída) | `quantum_returns.md` 3.3 v3.2 × fixture 3.3 v2.0 | **Não.** Fixture. | q02 |
| **(B) Exceção distante** | "premium e \| platinum têm até 7 dias" | `quantum_faq.md` 1.3 | Sim | q03 |
| **(B) Exceção distante** | "Sem o registro, vale apenas a garantia legal de 90 dias" | `quantum_warranty.md` 1.2 | Sim | q04 |
| **(C) Sem resposta** | Criptomoeda; prazo de arrependimento no Japão; garantia contra roubo | nenhuma seção (vizinhos: `security` 1.1, `returns` 6.1, `warranty` 3.1) | Sim | q08, q09, q10 |
| **(B) Exceção distante** | Seller sem o selo Certificado não recebe o Quantum Care: última frase de uma seção de 318 palavras | `quantum_care.md` 3.1 | **Não.** Fixture. | q12 |
| **(D) Tabela** | Colômbia, 15 dias corridos, no meio da lista de países | `quantum_returns.md` 6.1 | Sim, em prosa | q05 |
| **(D) Tabela** | Franquia do Quantum Care Plus (R$ 150,00) numa tabela markdown | `quantum_care.md` 2.1 | **Não.** Fixture. | q11 |
| Prazos parecidos | 15 dias para acionar o Quantum Care, no meio da seção longa | `quantum_care.md` 3.1 | **Não.** Fixture. | q13 |

Na versão dos alunos, as 13 perguntas preenchidas ficam em `backend/perguntas_teste_v2.json`
(q01 a q13), mais 2 entradas em branco (q14 e q15) para o grupo. As 10 perguntas que o grupo
escreveu na Aula 02 (`perguntas_teste.json`) entram na avaliação ao lado delas.

**Por que q09 e q10 são difíceis.** Elas não têm resposta, mas o melhor trecho marca 0,893 e 0,888.
Esses scores ficam acima de várias perguntas que têm resposta. O limiar sozinho não separa os dois
grupos, e é isso que o `calibrar.py` precisa mostrar.

## 5. Fixtures criadas

Duas, em `dataset_lab3/`. A pasta `dataset/` não foi alterada. As duas têm a nota "conteúdo
fictício para o lab da Aula 03" no cabeçalho.

### 5.1 `quantum_care.md` · garantia estendida nova (vigente)

| Campo | Valor |
|---|---|
| Documento / versão / vigência | `quantum_care.md` / 1.0 / 2026-06-01, `Status: vigente` declarado |
| 1.1 | O que é o Quantum Care (43 palavras) |
| 2.1 | **Tabela markdown** com três planos: prazo, queda, líquidos e franquia (80 palavras) |
| 3.1 | **318 palavras** sobre acionamento e exclusões. O prazo de 15 dias fica no começo e a **exceção do seller Certificado** é a última frase |

Por que existe: a base da API não tem seção longa nem tabela. Sem elas, o structural empata com o
corte por seção, a curva de tamanhos não mostra nada e o caso do slide (air fryer de seller
Certificado) não tem equivalente. Com o fixed de 60 palavras, a exceção do seller cai num chunk de
44 palavras sem o título, e a linha do Quantum Care Plus fica num chunk sem o começo do cabeçalho.

### 5.2 `quantum_returns_v2.md` · versão antiga da política de devolução (substituída)

| Campo | Valor |
|---|---|
| Documento | `quantum_returns.md` (o mesmo `doc` da versão vigente) |
| Versão / vigência | 2.0 / 2025-03-01 |
| Status | `substituido` |
| Nota no cabeçalho | "conteúdo fictício para o lab da Aula 03. Não faz parte da base da API." |
| Seção 3.1 | Quase igual à 3.1 vigente, com a regra oposta: **7 dias** e **frete pago pelo cliente** |
| Seção 3.3 | 142 palavras. A regra oposta está no fim: fones intra-auriculares e produtos com lacre de software aberto **podem** voltar por arrependimento. |

Por que a 3.3 é longa: ela exercita a subdivisão do `structural()` (vira 2 chunks com o mesmo
caminho de títulos) e põe a regra oposta longe do título, como um documento antigo mal estruturado.

O `kb.trechos()` do v1 só lê `dataset/`, então a fixture não entra no agente v1. Ela entra no v2
pelo `chunkers.secoes()`, que faz o mesmo corte por seção (conferido contra o `/kb/chunks`: 42 de
42 iguais), lê `dataset/` e `DATASET_LAB3_DIR` e usa o `Documento:` e o `Status:` do cabeçalho.
O `chunkers.py` não importa o `kb.py`, para funcionar com o v1 de qualquer grupo.

Sem o filtro de vigência, a fixture vence a versão vigente nas duas perguntas de versão:

| Pergunta | 1º lugar sem filtro (structural) | 2º lugar |
|---|---|---|
| q01 · quantos dias para devolver | `quantum_returns.md` v2.0 · 3.1 **substituído** · 0,926 | v3.2 · 3.1 vigente · 0,919 |
| q02 · fone intra-auricular aberto | `quantum_returns.md` v2.0 · 3.3 **substituído** · 0,914 | v3.2 · 3.3 vigente · 0,892 |

## 6. Exemplos dos slides → casos desta base

Os slides usam outro dataset. Os equivalentes nesta base:

| Exemplo do slide | Caso equivalente nesta base (doc · seção) | Pergunta |
|---|---|---|
| Air fryer de seller Certificado, com exceção na §8.3 da política de garantia | `quantum_care.md` · 3.1 (fixture): produtos de sellers parceiros só recebem o Quantum Care quando o seller tem o selo Certificado, na última frase de uma seção de 318 palavras. Na base da API, o caso mais próximo é `quantum_warranty.md` · 1.2 ("Sem o registro, vale apenas a garantia legal de 90 dias") | q12, q04 |
| Documento "Comercial" (filtro por metadado) | Não existe categoria "comercial". O campo `categoria` tem `devolucao`, `avaria`, `garantia`, `entrega`, `faq` e `seguranca`. O conteúdo comercial mais próximo é `quantum_faq.md` · 1.3 (cobertura de preço), com o filtro `categoria = faq` | q03 |
| Lacre aberto: v2.0 substituída × v3.0 vigente | `dataset_lab3/quantum_returns_v2.md` v2.0 · 3.3 (aceita fone e lacre de software abertos) × `quantum_returns.md` v3.2 · 3.3 (não aceita) | q02 |
| Ticket TK-0041 (criptomoeda) | Nenhuma seção responde. Vizinho mais próximo: `quantum_security.md` · 1.1 (0,847). É a mesma pergunta do teste do v1 | q08 |
| FAQ desatualizado | A base real não tem FAQ antigo (`quantum_faq.md` v4.0 é o documento mais recente). Equivalente: `dataset_lab3/quantum_returns_v2.md` v2.0 · 3.1 (7 dias) × `quantum_returns.md` v3.2 · 3.1 (30 dias) | q01 |

## 7. Outras observações

- **Faixa de scores do e5.** Com o `structural`, o melhor trecho fica entre 0,836 e 0,935 em todas
  as perguntas, com ou sem resposta. Perguntas coloquiais do v1 ("O fone veio quebrado, dá pra
  trocar?", 0,859; "O ORD-2026-10005 chegou com chiado. Posso trocar?", 0,836) marcam menos que as
  perguntas bem escritas do conjunto v2. Um limiar calibrado só com perguntas bem escritas corta
  essas duas (veja `aula03_resultados_referencia.md`).
- **O caminho de títulos baixa um pouco o score de perguntas coloquiais.** "O fone veio quebrado"
  marca 0,868 no v1 (título da seção) e 0,859 no `structural` (título do documento + seção).
- **Prazos parecidos.** A base tem muitos "7 dias" e "30 dias" com sentidos diferentes: avaria (7
  dias corridos), reembolso (7 dias úteis), cobertura de preço premium (7 dias), arrependimento (30
  dias), troca direta na garantia (30 dias), registro da garantia estendida (30 dias). O LLM
  precisa do trecho certo, não de um trecho parecido.
