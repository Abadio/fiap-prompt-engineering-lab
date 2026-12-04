// Chamadas da página "Agente v2" (Aula 03) às rotas /api/lab do backend.
import { useCallback, useEffect, useState } from 'react';
import { API_URL } from '../api/chat';

const TIMEOUT_MS = 120_000; // indexar e comparar carregam o modelo de embeddings na primeira vez

export type StatusPasso = 'ok' | 'todo' | 'pendente' | 'erro';

export interface Passo {
  id: string;
  etapa: string;
  titulo: string;
  status: StatusPasso;
  detalhe: string;
  aba: string;
}

export interface ConfigLab {
  kb_backend: string;
  kb_top_k: number;
  kb_limiar: number;
  colecao: string;
  qdrant: string;
  modelo: string;
}

export interface Progresso {
  config: ConfigLab;
  passos: Passo[];
}

export interface Colecao {
  nome: string;
  pontos: number;
  dimensao: number;
  distancia: string;
  indices: string[];
  estrategias: string[];
  modelo: string | null;
  substituidos: number;
  grupos: { doc: string; versao: string; status: string; pontos: number }[];
}

export interface PontoResumo {
  id: string;
  doc: string;
  secao: string;
  titulo: string;
  versao: string;
  status: string;
  estrategia: string;
  posicao: number;
  palavras: number;
}

export interface Ponto extends PontoResumo {
  payload: Record<string, unknown>;
}

export interface Mapa {
  metodo: string;
  pontos: (PontoResumo & { x: number; y: number; texto: string })[];
  consulta: { x: number; y: number; top: string[] } | null;
}

export interface Qualidade {
  documentos: {
    doc: string;
    arquivo: string;
    versao: string;
    vigencia: string;
    categoria: string;
    status: string;
    status_declarado: boolean;
    secoes: number;
    palavras: number;
    maior_secao: number;
  }[];
  chunks: (PontoResumo & { tem_titulo: boolean })[];
  sem_titulo: number;
  curtos: number;
  limiar_duplicado: number;
  duplicados: { a: PontoResumo; b: PontoResumo; similaridade: number; versoes_diferentes: boolean }[];
}

export interface ChunkAlinhado {
  posicao: number;
  secao: string;
  palavras: number;
  inicio: number;
  fim: number;
  tem_titulo: boolean;
  contem_termo: boolean;
  texto: string;
}

export interface Chunking {
  doc: string;
  versao: string;
  status: string;
  total_palavras: number;
  secoes: { inicio: number; secao: string; titulo: string }[];
  termo: string;
  marcas: number[];
  estrategias: { estrategia: string; erro?: string; chunks: ChunkAlinhado[] }[];
}

export interface ItemBusca {
  doc: string;
  secao: string;
  titulo: string;
  caminho: string;
  versao: string;
  status: string;
  estrategia: string;
  texto: string;
  score: number;
}

export interface Busca {
  limiar: number;
  top_k: number;
  resultados: { colecao: string; itens: ItemBusca[]; erro: string | null }[];
}

export interface Calibracao {
  colecao: string;
  filtro: boolean;
  aviso: string | null;
  itens: {
    id: string;
    pergunta: string;
    armadilha: string;
    tem_resposta: boolean;
    score: number;
    posicao: number | null;
    top1: string;
    top1_substituido: boolean;
  }[];
  limiar_atual: number;
  top_k: number;
  limiar_sugerido: number | null;
  hits: Record<string, number>;
  com_resposta: number;
}

export interface LinhaComparacao {
  colecao: string;
  estrategia?: string;
  filtro_vigente: boolean;
  chunks?: number;
  palavras_por_chunk?: number;
  hit3_evidencia?: number;
  mrr?: number;
  tokens_por_pergunta?: number;
  desatualizados_top3?: number;
  erro?: string;
  perguntas?: { id: string; armadilha: string; tem_resposta: boolean; posicao_evidencia: number | null; substituido_em: number | null }[];
}

export interface Comparacao {
  disponivel: boolean;
  gerado_em?: string;
  k?: number;
  resultados?: LinhaComparacao[];
}

export interface ResultadoIndexar {
  estrategia: string;
  colecao: string;
  chunks: number;
  substituidos: number;
  enviados: number;
  segundos: number;
  antes: number;
  depois: number;
}

export interface RaioX {
  k: number;
  limiar: number;
  trechos: number;
  hit: number;
  com_resposta: number;
  com_substituido: number;
  sem_resposta: number;
  sem_resposta_passam: number;
  linhas: {
    id: string;
    pergunta: string;
    armadilha: string;
    tem_resposta: boolean;
    score: number;
    posicao: number | null;
    substituido_em: number | null;
    passa_limiar: boolean;
    top: { doc: string; secao: string; versao: string; status: string; score: number; texto: string }[];
  }[];
}

export interface Embeddings {
  modelo: string;
  dimensao: number;
  norma: number;
  cosseno_passagens: number;
  cosseno_pergunta: number;
  vetor_a: number[];
  vetor_b: number[];
}

export interface Respostas {
  disponivel: boolean;
  colecao?: string;
  fonte_da_busca?: string;
  total?: number;
  respostas_certas?: number;
  categorias?: Record<string, number>;
  busca_certa_resposta_errada?: string[];
  linhas?: {
    id: string;
    armadilha: string;
    pergunta: string;
    tem_resposta: boolean;
    busca_ok: boolean | null;
    busca: string;
    categoria: string;
    resposta_ok: boolean;
    needs_human: boolean;
    answer: string;
  }[];
}

export interface Pergunta {
  id: string;
  pergunta: string;
  armadilha: string;
  tem_resposta: boolean;
}

export interface Documento {
  doc: string;
  versao: string;
  status: string;
  titulo: string;
}

/** Erro devolvido pela rota, com a mensagem do backend (ex.: o NotImplementedError do TODO). */
export class ErroLab extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
  ) {
    super(message);
    this.name = 'ErroLab';
  }
}

async function pedir<T>(caminho: string, init?: RequestInit): Promise<T> {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), TIMEOUT_MS);
  let resp: Response;
  try {
    resp = await fetch(`${API_URL}/api/lab${caminho}`, {
      ...init,
      headers: { 'Content-Type': 'application/json' },
      signal: controle.signal,
    });
  } catch {
    throw new ErroLab(`Não foi possível falar com o backend em ${API_URL}. Ele está rodando?`, null);
  } finally {
    clearTimeout(timer);
  }
  const corpo = await resp.text();
  if (!resp.ok) {
    let detalhe = corpo;
    try {
      const json = JSON.parse(corpo) as { detail?: unknown };
      detalhe = typeof json.detail === 'string' ? json.detail : JSON.stringify(json.detail ?? json);
    } catch {
      /* corpo não é JSON */
    }
    if (resp.status === 404 && !detalhe.includes('coleção') && !detalhe.includes('Documento')) {
      detalhe = 'Rotas /api/lab não encontradas. Atualize o backend com a branch aula03 e reinicie o uvicorn.';
    }
    throw new ErroLab(detalhe || `Erro HTTP ${resp.status}`, resp.status);
  }
  return JSON.parse(corpo) as T;
}

const qs = (params: Record<string, string | number | boolean | undefined>) =>
  '?' +
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');

const post = <T,>(caminho: string, corpo: unknown) => pedir<T>(caminho, { method: 'POST', body: JSON.stringify(corpo) });

export const lab = {
  progresso: () => pedir<Progresso>('/progresso'),
  colecoes: () => pedir<Colecao[]>('/colecoes'),
  pontos: (colecao: string, doc?: string, status?: string) => pedir<Ponto[]>(`/pontos${qs({ colecao, doc, status })}`),
  mapa: (colecao: string, pergunta?: string) => pedir<Mapa>(`/mapa${qs({ colecao, pergunta })}`),
  qualidade: (colecao: string) => pedir<Qualidade>(`/qualidade${qs({ colecao })}`),
  documentos: () => pedir<Documento[]>('/documentos'),
  chunking: (corpo: Record<string, unknown>) => post<Chunking>('/chunking', corpo),
  busca: (corpo: { pergunta: string; colecoes: string[]; k: number; filtro: boolean }) => post<Busca>('/busca', corpo),
  calibracao: (colecao: string) => pedir<Calibracao>(`/calibracao${qs({ colecao })}`),
  comparacao: () => pedir<Comparacao>('/comparacao'),
  comparar: (colecoes?: string[]) => post<Comparacao>('/comparar', { colecoes: colecoes ?? null }),
  indexar: (corpo: Record<string, unknown>) => post<ResultadoIndexar>('/indexar', corpo),
  perguntas: () => pedir<Pergunta[]>('/perguntas'),
  varredura: () => post<(ResultadoIndexar | { estrategia: string; colecao: string; erro: string })[]>('/varredura', {}),
  raioX: () => pedir<RaioX>('/raio-x'),
  exemplosEmbeddings: () => pedir<{ a: string; b: string }[]>('/embeddings/exemplos'),
  embeddings: (a: string, b: string) => post<Embeddings>('/embeddings', { a, b }),
  respostas: () => pedir<Respostas>('/respostas'),
  avaliarRespostas: () => post<Respostas>('/respostas', {}),
};

export interface Carga<T> {
  dados: T | null;
  erro: ErroLab | null;
  carregando: boolean;
  recarregar: () => void;
}

/** Carrega dados de uma rota quando as dependências mudam. `ativo = false` adia a carga. */
export function useCarga<T>(buscar: () => Promise<T>, deps: unknown[], ativo = true): Carga<T> {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<ErroLab | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    setCarregando(true);
    setErro(null);
    buscar()
      .then((d) => vivo && setDados(d))
      .catch((e: unknown) => vivo && setErro(e instanceof ErroLab ? e : new ErroLab(String(e), null)))
      .finally(() => vivo && setCarregando(false));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, versao, ativo]);

  const recarregar = useCallback(() => setVersao((v) => v + 1), []);
  return { dados, erro, carregando, recarregar };
}
