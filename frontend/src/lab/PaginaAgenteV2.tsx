// Página "Agente v2" (Aula 03): mostra o que o grupo está construindo nos Labs 1 e 2.
import { useEffect, useState } from 'react';
import { lab, useCarga } from './api';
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
import { CaixaErro, Selo } from './ui';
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
          <section className="progresso" aria-label="Progresso dos labs">
            <div className="progresso__cabeca">
              <h2>Progresso do grupo</h2>
              <button type="button" className="btn btn--link" onClick={atualizar}>
                Verificar de novo
              </button>
            </div>
            {progresso.erro && <CaixaErro erro={progresso.erro} />}
            <ol className="passos">
              {progresso.dados?.passos.map((p) => (
                <li key={p.id} className={`passo passo--${p.status}`} title={p.detalhe}>
                  <span className="passo__etapa">{p.etapa}</span>
                  <strong className="passo__titulo">{p.titulo}</strong>
                  <Selo status={p.status} />
                  <span className="passo__detalhe">{p.detalhe}</span>
                </li>
              ))}
            </ol>
          </section>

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
