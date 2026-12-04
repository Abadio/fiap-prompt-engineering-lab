import { useState } from 'react';
import { lab, type Colecao, useCarga } from './api';
import { COR, Estado, Legenda, Painel, SeletorColecao, useDica } from './ui';

const L = 720;
const A = 440;
const M = 24;

export function PainelMapa({ colecoes, padrao }: { colecoes: Colecao[] | null; padrao: string }) {
  const [colecao, setColecao] = useState(padrao);
  const [rascunho, setRascunho] = useState('Quantos dias eu tenho para devolver um produto por arrependimento?');
  const [pergunta, setPergunta] = useState(rascunho);
  const [foco, setFoco] = useState('quantum_returns.md');
  const mapa = useCarga(() => lab.mapa(colecao, pergunta || undefined), [colecao, pergunta], !!colecao);
  const dica = useDica();

  return (
    <Painel
      titulo="Mapa dos embeddings"
      subtitulo="Cada ponto é um chunk, projetado de 384 para 2 dimensões. Pontos vizinhos = textos que o modelo acha parecidos. Repare onde caem os trechos substituídos."
    >
      <div className="formulario">
        <SeletorColecao colecoes={colecoes} valor={colecao} onMudar={setColecao} />
        <label className="campo">
          <span>Destacar documento</span>
          <select value={foco} onChange={(e) => setFoco(e.target.value)}>
            {[...new Set(mapa.dados?.pontos.map((p) => p.doc) ?? [foco])].sort().map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <form
          className="campo campo--largo"
          onSubmit={(e) => {
            e.preventDefault();
            setPergunta(rascunho.trim());
          }}
        >
          <span>Projetar uma pergunta</span>
          <div className="linha">
            <input value={rascunho} onChange={(e) => setRascunho(e.target.value)} />
            <button className="btn btn--secundario" type="submit">
              Projetar
            </button>
          </div>
        </form>
      </div>

      <Estado carga={mapa}>
        {(m) => {
          const xs = m.pontos.map((p) => p.x).concat(m.consulta ? [m.consulta.x] : []);
          const ys = m.pontos.map((p) => p.y).concat(m.consulta ? [m.consulta.y] : []);
          const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          const sx = (x: number) => M + ((x - x0) / (x1 - x0 || 1)) * (L - 2 * M);
          const sy = (y: number) => A - M - ((y - y0) / (y1 - y0 || 1)) * (A - 2 * M);
          const top = new Set(m.consulta?.top ?? []);
          const ordenados = [...m.pontos].sort((a, b) => Number(a.doc === foco) - Number(b.doc === foco));
          return (
            <>
              <Legenda
                itens={[
                  { cor: COR.serie1, rotulo: foco },
                  { cor: COR.neutro, rotulo: 'outros documentos' },
                  { cor: COR.critico, rotulo: 'substituído (anel)', forma: 'anel' },
                  ...(m.consulta ? [{ cor: COR.destaque, rotulo: 'pergunta e top-3', forma: 'losango' as const }] : []),
                ]}
              />
              <div className="grafico">
                <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label={`Mapa 2D de ${m.pontos.length} chunks`}>
                  <rect x={0} y={0} width={L} height={A} fill="none" stroke={COR.grade} />
                  {m.consulta &&
                    m.pontos
                      .filter((p) => top.has(p.id))
                      .map((p) => (
                        <line
                          key={`l${p.id}`}
                          x1={sx(m.consulta!.x)}
                          y1={sy(m.consulta!.y)}
                          x2={sx(p.x)}
                          y2={sy(p.y)}
                          stroke={COR.destaque}
                          strokeWidth={1.5}
                          strokeDasharray="4 3"
                        />
                      ))}
                  {ordenados.map((p) => {
                    const emFoco = p.doc === foco;
                    const velho = p.status !== 'vigente';
                    return (
                      <g
                        key={p.id}
                        onMouseMove={(e) =>
                          dica.mostrar(
                            e,
                            <>
                              <strong>
                                {p.doc} · {p.secao}
                              </strong>{' '}
                              v{p.versao} {velho && <span className="critico">· substituído</span>}
                              <br />
                              <span className="mudo">{p.texto.slice(0, 160)}...</span>
                            </>,
                          )
                        }
                        onMouseLeave={dica.esconder}
                      >
                        <circle cx={sx(p.x)} cy={sy(p.y)} r={12} fill="transparent" />
                        <circle
                          cx={sx(p.x)}
                          cy={sy(p.y)}
                          r={emFoco ? 6 : 5}
                          fill={emFoco ? COR.serie1 : COR.neutro}
                          stroke={velho ? COR.critico : top.has(p.id) ? COR.destaque : '#141416'}
                          strokeWidth={velho || top.has(p.id) ? 3 : 2}
                        />
                        {emFoco && (
                          <text x={sx(p.x) + 9} y={sy(p.y) + (velho ? 18 : 4)} className="rotulo-svg">
                            {p.secao}
                            {velho ? ` v${p.versao}` : ''}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  {m.consulta && (
                    <rect
                      x={sx(m.consulta.x) - 7}
                      y={sy(m.consulta.y) - 7}
                      width={14}
                      height={14}
                      transform={`rotate(45 ${sx(m.consulta.x)} ${sy(m.consulta.y)})`}
                      fill={COR.destaque}
                      stroke="#141416"
                      strokeWidth={2}
                    />
                  )}
                </svg>
                {dica.elemento}
              </div>
              <p className="nota">
                Projeção {m.metodo}. Ela preserva vizinhos próximos (a 3.1 substituída cai ao lado da 3.1 vigente, e é por
                isso que a busca as confunde), mas distâncias longas e a posição dos grupos no plano não têm significado. A
                busca usa o vetor inteiro, não este mapa.
              </p>
            </>
          );
        }}
      </Estado>
    </Painel>
  );
}
