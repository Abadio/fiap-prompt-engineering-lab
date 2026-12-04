// Peças comuns aos painéis da página Agente v2.
import { useState, type ReactNode } from 'react';
import type { Carga, Colecao, ErroLab, StatusPasso } from './api';

/** Cores dos gráficos: azul e laranja da paleta validada para o fundo escuro (dataviz). */
export const COR = {
  serie1: '#3987e5',
  serie2: '#d95926',
  neutro: '#6a6a74',
  neutroClaro: '#3a3a42',
  neutroEscuro: '#2a2a30',
  destaque: '#ed145b', // rosa FIAP: o termo procurado e a pergunta no mapa
  ok: '#3cdc96',
  alerta: '#f5b841',
  critico: '#ff5c5c',
  grade: '#26262b',
  texto: '#e6e6ea',
  textoSec: '#b7b7be',
};

const ICONE: Record<StatusPasso, string> = { ok: '✓', todo: '○', pendente: '…', erro: '!' };
const ROTULO: Record<StatusPasso, string> = { ok: 'feito', todo: 'TODO', pendente: 'falta rodar', erro: 'erro' };

export function Selo({ status }: { status: StatusPasso }) {
  return (
    <span className={`selo selo--${status}`}>
      <span aria-hidden="true">{ICONE[status]}</span> {ROTULO[status]}
    </span>
  );
}

/** Caixa de erro. Um TODO pendente (HTTP 501 ou mensagem "Aula 03 · ...") aparece como aviso, não como falha. */
export function CaixaErro({ erro }: { erro: ErroLab }) {
  const todo = erro.status === 501 || erro.message.includes('Aula 03 ·');
  return (
    <div className={`faixa ${todo ? 'faixa--todo' : 'faixa--erro'}`} role="status">
      <strong>{todo ? 'Ainda é TODO. ' : 'Erro. '}</strong>
      {erro.message}
    </div>
  );
}

export function Estado<T>({ carga, children, vazio }: { carga: Carga<T>; children: (d: T) => ReactNode; vazio?: string }) {
  if (carga.erro) return <CaixaErro erro={carga.erro} />;
  if (!carga.dados) return <p className="lab-carregando">{carga.carregando ? 'Carregando...' : vazio ?? ''}</p>;
  return (
    <div className={carga.carregando ? 'lab-recarregando' : undefined} aria-busy={carga.carregando}>
      {children(carga.dados)}
    </div>
  );
}

export function SeletorColecao({
  colecoes,
  valor,
  onMudar,
  rotulo = 'Coleção',
}: {
  colecoes: Colecao[] | null;
  valor: string;
  onMudar: (v: string) => void;
  rotulo?: string;
}) {
  const nomes = colecoes?.map((c) => c.nome) ?? [];
  const opcoes = nomes.includes(valor) || !valor ? nomes : [valor, ...nomes];
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <select value={valor} onChange={(e) => onMudar(e.target.value)}>
        {opcoes.length === 0 && <option value="">(nenhuma coleção)</option>}
        {opcoes.map((n) => (
          <option key={n} value={n}>
            {n}
            {colecoes?.find((c) => c.nome === n) ? ` · ${colecoes.find((c) => c.nome === n)!.pontos} pts` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Dica flutuante para gráficos SVG: o contêiner precisa de position: relative. */
export function useDica() {
  const [dica, setDica] = useState<{ x: number; y: number; conteudo: ReactNode } | null>(null);
  const mostrar = (e: React.MouseEvent, conteudo: ReactNode) => {
    const caixa = (e.currentTarget as Element).closest('.grafico')?.getBoundingClientRect();
    if (!caixa) return;
    setDica({ x: e.clientX - caixa.left, y: e.clientY - caixa.top, conteudo });
  };
  const esconder = () => setDica(null);
  const elemento = dica ? (
    <div className="dica" style={{ left: dica.x, top: dica.y }} role="tooltip">
      {dica.conteudo}
    </div>
  ) : null;
  return { mostrar, esconder, elemento };
}

export function Legenda({ itens }: { itens: { cor: string; rotulo: string; forma?: 'quadrado' | 'anel' | 'losango' }[] }) {
  return (
    <ul className="legenda">
      {itens.map((i) => (
        <li key={i.rotulo}>
          <span className={`legenda__marca legenda__marca--${i.forma ?? 'quadrado'}`} style={{ ['--cor' as string]: i.cor }} />
          {i.rotulo}
        </li>
      ))}
    </ul>
  );
}

export function Painel({ titulo, subtitulo, acoes, children }: { titulo: string; subtitulo?: ReactNode; acoes?: ReactNode; children: ReactNode }) {
  return (
    <section className="painel">
      <header className="painel__cabeca">
        <div>
          <h2>{titulo}</h2>
          {subtitulo && <p className="painel__sub">{subtitulo}</p>}
        </div>
        {acoes && <div className="painel__acoes">{acoes}</div>}
      </header>
      {children}
    </section>
  );
}

export const fmt = (n: number, casas = 3) => n.toFixed(casas).replace('.', ',');
