// Página "Agente v2" (Aula 03): mostra o que o grupo está construindo nos Labs 1 e 2.
import { useEffect, useState } from 'react';
import { lab, type Passo, useCarga } from './api';
import { PainelBanco } from './PainelBanco';
import { PainelBusca } from './PainelBusca';
import { PainelCalibracao } from './PainelCalibracao';
import { PainelChunking } from './PainelChunking';
import { PainelComparacao } from './PainelComparacao';
import { PainelEmbeddings } from './PainelEmbeddings';
import { PainelIndexar } from './PainelIndexar';
import { PainelMapa } from './PainelMapa';
import { PainelQualidade } from './PainelQualidade';
import { PainelRaioX } from './PainelRaioX';
import { CaixaErro } from './ui';
import './lab.css';

const ABAS = [
  { id: 'raio-x', lab: 'Abertura', rotulo: 'Raio-X do v1' },
  { id: 'embeddings', lab: 'Abertura', rotulo: 'Embeddings' },
  { id: 'indexar', lab: 'Lab 1', rotulo: 'Indexar' },
  { id: 'banco', lab: 'Lab 1', rotulo: 'Banco vetorial' },
  { id: 'mapa', lab: 'Lab 1', rotulo: 'Mapa' },
  { id: 'busca', lab: 'Lab 1', rotulo: 'Busca' },
  { id: 'calibracao', lab: 'Lab 1', rotulo: 'Calibração' },
  { id: 'chunking', lab: 'Lab 2', rotulo: 'Chunking' },
  { id: 'qualidade', lab: 'Lab 2', rotulo: 'Qualidade' },
  { id: 'comparacao', lab: 'Lab 2', rotulo: 'Comparação' },
] as const;

type Aba = (typeof ABAS)[number]['id'];

function abaDaUrl(): Aba {
  const pedida = window.location.hash.split('/')[2];
  return (ABAS.find((a) => a.id === pedida)?.id ?? 'raio-x') as Aba;
}

/** Progresso do grupo: um círculo por etapa, ligados por uma linha. Clicar abre o painel da etapa. */
function Stepper({ passos, onVerificar }: { passos: Passo[]; onVerificar: () => void }) {
  const atual = passos.findIndex((p) => p.status !== 'ok');
  const proximo = atual >= 0 ? passos[atual] : null;
  return (
    <section className="stepper" aria-label="Progresso do grupo">
      <ol className="stepper__lista">
        {passos.map((p, i) => (
          <li
            key={p.id}
            className={`etapa etapa--${p.status} ${i === atual ? 'etapa--atual' : ''} ${i > 0 && passos[i - 1].status === 'ok' ? 'etapa--ligada' : ''}`}
            aria-current={i === atual ? 'step' : undefined}
          >
            <a href={`#/agente-v2/${p.aba}`} title={`${p.etapa} · ${p.detalhe}`}>
              <span className="etapa__circulo" aria-hidden="true">
                {p.status === 'ok' ? '✓' : p.status === 'erro' ? '!' : i + 1}
              </span>
              <span className="etapa__nome">{p.titulo}</span>
              <span className="sr-only">
                {p.etapa}: {p.status === 'ok' ? 'feito' : p.status === 'todo' ? 'a fazer' : p.status === 'pendente' ? 'falta rodar' : 'erro'}.{' '}
                {p.detalhe}
              </span>
            </a>
          </li>
        ))}
      </ol>
      <p className="stepper__proximo">
        {proximo ? (
          <>
            <span className="mudo">{proximo.etapa} ·</span> <strong>{proximo.titulo}</strong>{' '}
            <span className="mudo">· {proximo.detalhe}</span>
          </>
        ) : (
          <strong className="ok">Agente v2 completo.</strong>
        )}
        <button type="button" className="btn btn--link stepper__verificar" onClick={onVerificar}>
          Verificar de novo
        </button>
      </p>
    </section>
  );
}

export function PaginaAgenteV2() {
  const [aba, setAba] = useState<Aba>(abaDaUrl);
  const progresso = useCarga(() => lab.progresso(), []);
  const colecoes = useCarga(() => lab.colecoes(), []);
  const padrao = progresso.dados?.config.colecao ?? 'quantum_kb';

  useEffect(() => {
    const ouvir = () => setAba(abaDaUrl());
    window.addEventListener('hashchange', ouvir);
    return () => window.removeEventListener('hashchange', ouvir);
  }, []);

  const atualizar = () => {
    progresso.recarregar();
    colecoes.recarregar();
  };

  const cfg = progresso.dados?.config;
  return (
    <div className="app app--lab">
      <header className="cabecalho">
        <div className="cabecalho__marca">
          <span className="eyebrow">Aula 03 · Vector Databases e Chunking</span>
          <h1 className="lab-titulo">Quantum Knowledge Agent · v2</h1>
        </div>
        <div className="cabecalho__acoes">
          {cfg && (
            <span className="cabecalho__produto">
              KB_BACKEND=<strong>{cfg.kb_backend}</strong> · top-k {cfg.kb_top_k} · limiar {cfg.kb_limiar.toFixed(2)} · Qdrant{' '}
              {cfg.qdrant}
            </span>
          )}
          <a className="btn btn--secundario" href="#/">
            ← Voltar ao chat
          </a>
        </div>
      </header>

      <main className="principal">
        <div className="lab-coluna">
          {progresso.erro && <CaixaErro erro={progresso.erro} />}
          {progresso.dados && <Stepper passos={progresso.dados.passos} onVerificar={atualizar} />}

          <nav className="abas" aria-label="Painéis">
            {ABAS.map((a, i) => (
              <a
                key={a.id}
                href={`#/agente-v2/${a.id}`}
                className={`aba ${aba === a.id ? 'aba--ativa' : ''} ${i > 0 && ABAS[i - 1].lab !== a.lab ? 'aba--grupo' : ''}`}
                aria-current={aba === a.id ? 'page' : undefined}
              >
                <span className="aba__lab">{a.lab}</span>
                {a.rotulo}
              </a>
            ))}
          </nav>

          {aba === 'raio-x' && <PainelRaioX />}
          {aba === 'embeddings' && <PainelEmbeddings />}
          {aba === 'indexar' && <PainelIndexar onIndexado={atualizar} />}
          {aba === 'banco' && <PainelBanco colecoes={colecoes} />}
          {aba === 'mapa' && <PainelMapa colecoes={colecoes.dados} padrao={padrao} />}
          {aba === 'busca' && <PainelBusca colecoes={colecoes.dados} padrao={padrao} />}
          {aba === 'calibracao' && <PainelCalibracao colecoes={colecoes.dados} padrao={padrao} />}
          {aba === 'chunking' && <PainelChunking />}
          {aba === 'qualidade' && <PainelQualidade colecoes={colecoes.dados} padrao={padrao} />}
          {aba === 'comparacao' && <PainelComparacao onComparado={atualizar} />}
        </div>
      </main>

      <footer className="rodape">AI AGENTS, KNOWLEDGE MANAGEMENT AND PROMPT ENGINEERING · AULA 03</footer>
    </div>
  );
}
