import { Fragment, useState } from 'react';
import { lab, type ChunkAlinhado, type Chunking, useCarga } from './api';
import { COR, Estado, Legenda, Painel, useDica } from './ui';

const L = 720;
const FAIXA = 14; // altura de cada uma das 2 trilhas
const ESTRATEGIAS = ['secao', 'fixed', 'recursive', 'structural', 'parent_child'];

function marcar(texto: string, termo: string) {
  if (!termo.trim()) return texto;
  const partes = texto.split(new RegExp(`(${termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return partes.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>));
}

function Faixa({ dados, chunks, rotulo, onEscolher, escolhido }: {
  dados: Chunking;
  chunks: ChunkAlinhado[];
  rotulo: string;
  onEscolher: (c: ChunkAlinhado) => void;
  escolhido: ChunkAlinhado | null;
}) {
  const dica = useDica();
  const sx = (i: number) => (i / dados.total_palavras) * L;
  const altura = 2 * FAIXA + 6;
  return (
    <div className="faixa-chunks">
      <span className="faixa-chunks__rotulo">{rotulo}</span>
      <div className="grafico">
        <svg viewBox={`0 0 ${L} ${altura}`} role="img" aria-label={`Cortes da estratégia ${rotulo}`}>
          {dados.secoes.map((s) => (
            <line key={s.inicio} x1={sx(s.inicio)} x2={sx(s.inicio)} y1={0} y2={altura} stroke={COR.grade} strokeWidth={1} />
          ))}
          {chunks
            .filter((c) => c.inicio >= 0)
            .map((c, i) => {
              const x = sx(c.inicio) + 1;
              const w = Math.max(2, sx(c.fim) - sx(c.inicio) - 2); // 2px de espaço entre chunks
              const y = 2 + (i % 2) * (FAIXA + 2);
              return (
                <rect
                  key={i}
                  x={x}
                  y={y}
                  width={w}
                  height={FAIXA}
                  rx={3}
                  fill={c.tem_titulo ? COR.serie1 : COR.neutro}
                  stroke={escolhido === c ? '#ffffff' : c.contem_termo ? COR.destaque : 'none'}
                  strokeWidth={2}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onEscolher(c)}
                  onMouseMove={(e) =>
                    dica.mostrar(
                      e,
                      <>
                        <strong>
                          chunk {c.posicao} · começa na {c.secao} · {c.palavras} palavras
                        </strong>
                        <br />
                        {c.tem_titulo ? 'carrega o título da seção' : <span className="alerta">sem o título da seção</span>}
                        <br />
                        <span className="mudo">{c.texto.slice(0, 180)}...</span>
                      </>,
                    )
                  }
                  onMouseLeave={dica.esconder}
                />
              );
            })}
          {dados.marcas.map((m) => (
            <line key={m} x1={sx(m) + 1} x2={sx(m) + 1} y1={0} y2={altura} stroke={COR.destaque} strokeWidth={2} />
          ))}
        </svg>
        {dica.elemento}
      </div>
    </div>
  );
}

export function PainelChunking() {
  const documentos = useCarga(() => lab.documentos(), []);
  const [doc, setDoc] = useState('quantum_faq.md|4.0');
  const [termo, setTermo] = useState('platinum');
  const [rascunho, setRascunho] = useState('platinum');
  const [escolhidas, setEscolhidas] = useState<string[]>(['fixed', 'structural']);
  const [n, setN] = useState(60);
  const [overlap, setOverlap] = useState(0);
  const [maxPalavras, setMaxPalavras] = useState(120);
  const [escolhido, setEscolhido] = useState<ChunkAlinhado | null>(null);
  const [nomeDoc, versao] = doc.split('|');
  const carga = useCarga(
    () => lab.chunking({ doc: nomeDoc, versao, termo, estrategias: escolhidas, n, overlap, max_palavras: maxPalavras }),
    [doc, termo, escolhidas.join(','), n, overlap, maxPalavras],
  );

  const alternar = (e: string) =>
    setEscolhidas((atual) => (atual.includes(e) ? atual.filter((x) => x !== e) : [...atual, e]));

  return (
    <Painel
      titulo="Chunking lado a lado"
      subtitulo={
        <>
          Cada faixa é o documento inteiro, da esquerda para a direita. Cada bloco é um chunk; as linhas cinza são as
          seções e a linha rosa é o termo. É o <code>inspecionar.py</code>, visual.
        </>
      }
    >
      <div className="formulario">
        <label className="campo">
          <span>Documento</span>
          <select value={doc} onChange={(e) => setDoc(e.target.value)}>
            {(documentos.dados ?? []).map((d) => (
              <option key={`${d.doc}|${d.versao}`} value={`${d.doc}|${d.versao}`}>
                {d.doc} v{d.versao}
                {d.status !== 'vigente' ? ' (substituído)' : ''}
              </option>
            ))}
          </select>
        </label>
        <form
          className="campo"
          onSubmit={(e) => {
            e.preventDefault();
            setTermo(rascunho);
          }}
        >
          <span>Termo</span>
          <div className="linha">
            <input value={rascunho} onChange={(e) => setRascunho(e.target.value)} />
            <button className="btn btn--secundario" type="submit">
              Marcar
            </button>
          </div>
        </form>
        <label className="campo campo--curto">
          <span>fixed: n</span>
          <input type="number" min={10} max={400} value={n} onChange={(e) => setN(Number(e.target.value))} />
        </label>
        <label className="campo campo--curto">
          <span>fixed: overlap</span>
          <input type="number" min={0} max={200} value={overlap} onChange={(e) => setOverlap(Number(e.target.value))} />
        </label>
        <label className="campo campo--curto">
          <span>máx. palavras</span>
          <input type="number" min={20} max={500} value={maxPalavras} onChange={(e) => setMaxPalavras(Number(e.target.value))} />
        </label>
      </div>
      <div className="atalhos">
        {ESTRATEGIAS.map((e) => (
          <label key={e} className={`chip ${escolhidas.includes(e) ? 'chip--ativo' : ''}`}>
            <input type="checkbox" checked={escolhidas.includes(e)} onChange={() => alternar(e)} className="sr-only" />
            {escolhidas.includes(e) ? '✓ ' : ''}
            {e}
          </label>
        ))}
        <button type="button" className="chip" onClick={() => { setDoc('quantum_faq.md|4.0'); setTermo('platinum'); setRascunho('platinum'); }}>
          Armadilha B · platinum
        </button>
        <button type="button" className="chip" onClick={() => { setDoc('quantum_warranty.md|2.1'); setTermo('Sem o registro'); setRascunho('Sem o registro'); }}>
          Armadilha B · sem o registro
        </button>
        <button type="button" className="chip" onClick={() => { setDoc('quantum_returns.md|2.0'); setTermo('intra-auriculares'); setRascunho('intra-auriculares'); }}>
          Fixture v2.0 · seção longa
        </button>
      </div>

      <Estado carga={carga}>
        {(d) => (
          <>
            <Legenda
              itens={[
                { cor: COR.serie1, rotulo: 'chunk carrega o título da seção' },
                { cor: COR.neutro, rotulo: 'chunk sem o título' },
                { cor: COR.destaque, rotulo: `"${d.termo}" (${d.marcas.length}×)` },
              ]}
            />
            <div className="eixo-secoes" aria-hidden="true">
              {d.secoes.map((s) => (
                <span key={s.inicio} style={{ left: `${(s.inicio / d.total_palavras) * 100}%` }} title={s.titulo}>
                  {s.secao}
                </span>
              ))}
            </div>
            {d.estrategias.map((e) =>
              e.erro ? (
                <div key={e.estrategia} className="faixa-chunks">
                  <span className="faixa-chunks__rotulo">{e.estrategia}</span>
                  <div className="faixa faixa--todo">
                    <strong>Ainda é TODO. </strong>
                    {e.erro}
                  </div>
                </div>
              ) : (
                <Faixa key={e.estrategia} dados={d} chunks={e.chunks} rotulo={`${e.estrategia} · ${e.chunks.length}`} onEscolher={setEscolhido} escolhido={escolhido} />
              ),
            )}

            {escolhido && (
              <div className="cartao-chunk">
                <p className="mudo">
                  Chunk {escolhido.posicao} · começa na seção {escolhido.secao} · {escolhido.palavras} palavras ·{' '}
                  {escolhido.tem_titulo ? 'carrega o título' : <span className="alerta">sem o título da seção</span>}
                </p>
                <p className="texto-chunk">{marcar(escolhido.texto, d.termo)}</p>
              </div>
            )}

            <h3 className="lab-h3">Chunks que contêm "{d.termo}"</h3>
            <div className="colunas">
              {d.estrategias
                .filter((e) => !e.erro)
                .map((e) => {
                  const achados = e.chunks.filter((c) => c.contem_termo);
                  return (
                    <div key={e.estrategia} className="coluna-busca">
                      <h4>{e.estrategia}</h4>
                      {achados.length === 0 && (
                        <p className="alerta">Nenhum chunk tem o termo inteiro: ele foi cortado entre dois chunks.</p>
                      )}
                      {achados.map((c) => (
                        <div key={c.posicao} className="cartao-chunk">
                          <p className="mudo">
                            chunk {c.posicao} · {c.palavras} palavras ·{' '}
                            {c.tem_titulo ? <span className="ok">✓ com título</span> : <span className="alerta">! sem título</span>}
                          </p>
                          <p className="texto-chunk">{marcar(c.texto, d.termo)}</p>
                        </div>
                      ))}
                    </div>
                  );
                })}
            </div>
          </>
        )}
      </Estado>
    </Painel>
  );
}
