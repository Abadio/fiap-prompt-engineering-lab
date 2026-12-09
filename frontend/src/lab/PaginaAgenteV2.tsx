// Página "Agente v2" (Aula 03): mostra o que o grupo está construindo nos Labs 1 e 2.
import { useEffect, useRef, useState } from 'react';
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
import { type Guia, GUIAS } from './guias';
import { CaixaErro } from './ui';
import './lab.css';

const GRUPOS = [
  {
    nome: 'Abertura',
    abas: [
      { id: 'raio-x', rotulo: 'Raio-X do v1', descricao: 'o seu v1 na base nova' },
      { id: 'embeddings', rotulo: 'Embeddings', descricao: 'texto vira vetor' },
    ],
  },
  {
    nome: 'Lab 1 · Qdrant',
    abas: [
      { id: 'indexar', rotulo: 'Indexar', descricao: 'rodar a indexação' },
      { id: 'banco', rotulo: 'Banco vetorial', descricao: 'coleções e pontos' },
      { id: 'mapa', rotulo: 'Mapa', descricao: 'os chunks em 2D' },
      { id: 'busca', rotulo: 'Busca', descricao: 'com e sem filtro' },
      { id: 'calibracao', rotulo: 'Calibração', descricao: 'top-k e limiar' },
    ],
  },
  {
    nome: 'Lab 2 · Chunking',
    abas: [
      { id: 'chunking', rotulo: 'Chunking', descricao: 'onde cada corte cai' },
      { id: 'qualidade', rotulo: 'Qualidade', descricao: 'tamanhos e duplicados' },
      { id: 'comparacao', rotulo: 'Comparação', descricao: 'números e respostas' },
    ],
  },
] as const;

type Aba = (typeof GRUPOS)[number]['abas'][number]['id'];
const ABAS: readonly { id: Aba; rotulo: string; descricao: string }[] = GRUPOS.flatMap(
  (g): readonly { id: Aba; rotulo: string; descricao: string }[] => g.abas,
);

function abaDaUrl(): Aba {
  const pedida = window.location.hash.split('/')[2];
  return (ABAS.find((a) => a.id === pedida)?.id ?? 'raio-x') as Aba;
}

const STATUS: Record<Passo['status'], string> = { ok: 'feito', todo: 'a fazer', pendente: 'falta rodar', erro: 'com erro' };

/** As etapas que o grupo desenvolve. Clicar numa etapa abre o guia dela logo abaixo. */
function Stepper({
  passos,
  selecionado,
  onSelecionar,
}: {
  passos: Passo[];
  selecionado: string | null;
  onSelecionar: (id: string) => void;
}) {
  const atual = passos.findIndex((p) => p.status !== 'ok');
  return (
    <ol className="stepper__lista">
      {passos.map((p, i) => (
        <li
          key={p.id}
          className={[
            'etapa',
            `etapa--${p.status}`,
            i === atual ? 'etapa--atual' : '',
            selecionado === p.id ? 'etapa--aberta' : '',
            i > 0 && passos[i - 1].status === 'ok' ? 'etapa--ligada' : '',
          ].join(' ')}
        >
          <button
            type="button"
            onClick={() => onSelecionar(p.id)}
            aria-expanded={selecionado === p.id}
            aria-controls="guia-etapa"
            aria-current={i === atual ? 'step' : undefined}
          >
            <span className="etapa__circulo" aria-hidden="true">
              {p.status === 'ok' ? '✓' : p.status === 'erro' ? '!' : i + 1}
            </span>
            <span className="etapa__nome">{p.titulo}</span>
            <span className="sr-only">
              {p.etapa}, {STATUS[p.status]}. Mostrar o que fazer.
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}

function Codigo({ arquivo, legenda, trecho }: { arquivo: string; legenda: string; trecho: string }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = () => {
    void navigator.clipboard?.writeText(trecho).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    });
  };
  return (
    <figure className="codigo">
      <figcaption>
        <span>
          <code>{arquivo}</code> <span className="mudo">· {legenda}</span>
        </span>
        <button type="button" className="btn btn--link" onClick={copiar}>
          {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </figcaption>
      <pre>
        <code>{trecho}</code>
      </pre>
    </figure>
  );
}

/** O guia da etapa escolhida: o que fazer, onde, por quê, o código para completar e como testar. */
function GuiaEtapa({ passo, guia, onFechar }: { passo: Passo; guia: Guia; onFechar: () => void }) {
  return (
    <div className="guia" id="guia-etapa" role="region" aria-label={`O que fazer: ${passo.titulo}`}>
      <header className="guia__cabeca">
        <div>
          <span className="guia__etapa">
            {passo.etapa} · {guia.tempo}
          </span>
          <h2>{passo.titulo}</h2>
          <p className="guia__objetivo">{guia.objetivo}</p>
        </div>
        <button type="button" className="btn btn--link" onClick={onFechar}>
          Fechar
        </button>
      </header>

      <p className={`guia__situacao guia__situacao--${passo.status}`}>
        <strong>Agora: {STATUS[passo.status]}.</strong> {passo.detalhe}
      </p>

      <div className="guia__grade">
        <section>
          <h3>Por que</h3>
          <p>{guia.porque}</p>
          <h3>Onde mexer</h3>
          <ul className="guia__arquivos">
            {guia.arquivos.map((a) => (
              <li key={a.arquivo + a.oque}>
                <code>{a.arquivo}</code> <span className="mudo">· {a.oque}</span>
              </li>
            ))}
          </ul>
          <h3>Passo a passo</h3>
          <ol className="guia__passos">
            {guia.passos.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </section>
        <section>
          <h3>Código para completar</h3>
          {guia.codigo.map((c) => (
            <Codigo key={c.arquivo + c.legenda} {...c} />
          ))}
          <h3>Como testar</h3>
          <Codigo arquivo="terminal (backend/)" legenda="rode" trecho={guia.teste.comando} />
          <p className="guia__espera">{guia.teste.espera}</p>
          <a className="btn btn--secundario" href={`#/agente-v2/${guia.painel.aba}`}>
            Ver o resultado em {guia.painel.rotulo} ↓
          </a>
        </section>
      </div>
    </div>
  );
}

function MenuResultados({ aba }: { aba: Aba }) {
  return (
    <nav className="menu" aria-label="Resultados">
      {GRUPOS.map((g) => (
        <div key={g.nome} className="menu__grupo">
          <span className="menu__titulo">{g.nome}</span>
          <ul>
            {g.abas.map((a) => (
              <li key={a.id}>
                <a href={`#/agente-v2/${a.id}`} className={`menu__item ${aba === a.id ? 'menu__item--ativo' : ''}`} aria-current={aba === a.id ? 'page' : undefined}>
                  <span className="menu__rotulo">{a.rotulo}</span>
                  <span className="menu__descricao">{a.descricao}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function PaginaAgenteV2() {
  const [aba, setAba] = useState<Aba>(abaDaUrl);
  // ?etapa=l1p1 na URL abre o guia dessa etapa (dá para mandar o link de uma etapa para a turma).
  const [aberta, setAberta] = useState<string | null>(() => new URLSearchParams(window.location.search).get('etapa'));
  const progresso = useCarga(() => lab.progresso(), []);
  const colecoes = useCarga(() => lab.colecoes(), []);
  const padrao = progresso.dados?.config.colecao ?? 'quantum_kb';
  const resultados = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ouvir = () => {
      setAba(abaDaUrl());
      resultados.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    window.addEventListener('hashchange', ouvir);
    return () => window.removeEventListener('hashchange', ouvir);
  }, []);

  const atualizar = () => {
    progresso.recarregar();
    colecoes.recarregar();
  };

  const cfg = progresso.dados?.config;
  const passos = progresso.dados?.passos ?? [];
  const atual = passos.find((p) => p.status !== 'ok') ?? null;
  const passoAberto = passos.find((p) => p.id === aberta) ?? null;
  const guiaAberto = GUIAS.find((g) => g.id === aberta) ?? null;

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
          <section className="trilha" aria-label="O que o grupo desenvolve">
            <div className="trilha__cabeca">
              <h2>O que o seu grupo desenvolve</h2>
              <button type="button" className="btn btn--link" onClick={atualizar}>
                Verificar de novo
              </button>
            </div>
            {progresso.erro && <CaixaErro erro={progresso.erro} />}
            {passos.length > 0 && (
              <Stepper passos={passos} selecionado={aberta} onSelecionar={(id) => setAberta((a) => (a === id ? null : id))} />
            )}
            {passoAberto && guiaAberto ? (
              <GuiaEtapa passo={passoAberto} guia={guiaAberto} onFechar={() => setAberta(null)} />
            ) : (
              passos.length > 0 && (
                <p className="trilha__dica">
                  {atual ? (
                    <>
                      Próxima etapa: <strong>{atual.titulo}</strong> <span className="mudo">({atual.etapa})</span>.{' '}
                      <button type="button" className="btn btn--link" onClick={() => setAberta(atual.id)}>
                        Ver o que fazer
                      </button>
                      <span className="mudo"> · clique em qualquer etapa para ver o passo a passo</span>
                    </>
                  ) : (
                    <>
                      <strong className="ok">Agente v2 completo.</strong>{' '}
                      <span className="mudo">Clique em uma etapa para rever o que foi feito.</span>
                    </>
                  )}
                </p>
              )
            )}
          </section>

          <div className="resultados" ref={resultados}>
            <MenuResultados aba={aba} />
            <div className="resultados__painel">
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
          </div>
        </div>
      </main>

      <footer className="rodape">AI AGENTS, KNOWLEDGE MANAGEMENT AND PROMPT ENGINEERING · AULA 03</footer>
    </div>
  );
}
