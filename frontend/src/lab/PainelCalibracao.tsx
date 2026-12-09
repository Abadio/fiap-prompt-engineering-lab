import { useEffect, useState } from 'react';
import { lab, type Colecao, useCarga } from './api';
import { COR, Estado, Legenda, Painel, SeletorColecao, fmt, useDica } from './ui';

const L = 720;
const A = 260;
const M = { esq: 36, dir: 12, topo: 16, base: 34 };
const PASSO = 0.01;

/** Barra com a ponta de cima arredondada (4px) e a base reta, apoiada no eixo. */
function barra(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

export function PainelCalibracao({ colecoes, padrao }: { colecoes: Colecao[] | null; padrao: string }) {
  const [colecao, setColecao] = useState(padrao);
  const carga = useCarga(() => lab.calibracao(colecao), [colecao], !!colecao);
  const [limiar, setLimiar] = useState<number | null>(null);
  const dica = useDica();

  useEffect(() => {
    if (carga.dados && limiar === null) setLimiar(carga.dados.limiar_atual);
  }, [carga.dados, limiar]);

  return (
    <Painel
      titulo="Calibração de top-k e limiar"
      subtitulo={
        <>
          Score do melhor trecho de cada pergunta de <code>perguntas_teste_v2.json</code>. Arraste o limiar e veja quantos
          erros sobram de cada lado. É o <code>calibrar.py</code>, interativo.
        </>
      }
      acoes={
        <button type="button" className="btn btn--secundario" onClick={carga.recarregar}>
          Recalcular
        </button>
      }
    >
      <div className="formulario">
        <SeletorColecao colecoes={colecoes} valor={colecao} onMudar={setColecao} />
      </div>
      <Estado carga={carga}>
        {(c) => {
          const t = limiar ?? c.limiar_atual;
          const com = c.itens.filter((i) => i.tem_resposta);
          const sem = c.itens.filter((i) => !i.tem_resposta);
          const scores = c.itens.map((i) => i.score).concat([t, c.limiar_atual]);
          const lo = Math.floor(Math.min(...scores) / PASSO) * PASSO;
          const hi = Math.ceil((Math.max(...scores) + 1e-9) / PASSO) * PASSO;
          const nBins = Math.max(1, Math.round((hi - lo) / PASSO));
          const bins = Array.from({ length: nBins }, (_, b) => {
            const ini = lo + b * PASSO;
            const dentro = (s: number) => s >= ini - 1e-9 && s < ini + PASSO - 1e-9;
            return { ini, com: com.filter((i) => dentro(i.score)), sem: sem.filter((i) => dentro(i.score)) };
          });
          const maxN = Math.max(1, ...bins.map((b) => Math.max(b.com.length, b.sem.length)));
          const larg = (L - M.esq - M.dir) / nBins;
          const sx = (s: number) => M.esq + ((s - lo) / (hi - lo)) * (L - M.esq - M.dir);
          const sy = (n: number) => A - M.base - (n / maxN) * (A - M.topo - M.base);
          const abaixo = com.filter((i) => i.score < t);
          const acima = sem.filter((i) => i.score >= t);
          return (
            <>
              {c.aviso && <div className="faixa faixa--todo">{c.aviso}</div>}
              <div className="cartoes">
                <div className="cartao">
                  <span className="cartao__rotulo">Limiar</span>
                  <strong className="cartao__valor">{fmt(t)}</strong>
                  <span className="cartao__nota">
                    atual no .env {fmt(c.limiar_atual, 2)}
                    {c.limiar_sugerido !== null && ` · sugerido ${fmt(c.limiar_sugerido)}`}
                  </span>
                </div>
                <div className="cartao">
                  <span className="cartao__rotulo">Com resposta abaixo do limiar</span>
                  <strong className={`cartao__valor ${abaixo.length ? 'alerta' : ''}`}>
                    {abaixo.length} de {com.length}
                  </strong>
                  <span className="cartao__nota">viram needs_human sem precisar</span>
                </div>
                <div className="cartao">
                  <span className="cartao__rotulo">Sem resposta acima do limiar</span>
                  <strong className={`cartao__valor ${acima.length ? 'alerta' : ''}`}>
                    {acima.length} de {sem.length}
                  </strong>
                  <span className="cartao__nota">vão ao LLM; a regra do prompt segura</span>
                </div>
                <div className="cartao">
                  <span className="cartao__rotulo">Hit@1 · Hit@3 · Hit@5</span>
                  <strong className="cartao__valor">
                    {c.hits['1']} · {c.hits['3']} · {c.hits['5']}
                  </strong>
                  <span className="cartao__nota">de {c.com_resposta} com resposta · KB_TOP_K={c.top_k}</span>
                </div>
              </div>

              <label className="campo campo--largo deslizante">
                <span>Arraste o limiar</span>
                <input
                  type="range"
                  min={lo}
                  max={hi}
                  step={0.001}
                  value={t}
                  onChange={(e) => setLimiar(Number(e.target.value))}
                  aria-valuetext={fmt(t)}
                />
              </label>

              <Legenda
                itens={[
                  { cor: COR.serie1, rotulo: `com resposta (${com.length})` },
                  { cor: COR.serie2, rotulo: `sem resposta (${sem.length})` },
                ]}
              />
              <div className="grafico">
                <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label="Histograma dos scores do melhor trecho">
                  {Array.from({ length: maxN + 1 }, (_, n) => (
                    <g key={n}>
                      <line x1={M.esq} x2={L - M.dir} y1={sy(n)} y2={sy(n)} stroke={COR.grade} />
                      <text x={M.esq - 8} y={sy(n) + 4} textAnchor="end" className="eixo-svg">
                        {n}
                      </text>
                    </g>
                  ))}
                  {bins.map((b, i) => {
                    const x = M.esq + i * larg;
                    const w = (larg - 6) / 2;
                    return (
                      <g key={i}>
                        {(['com', 'sem'] as const).map((g, j) =>
                          b[g].length ? (
                            <g
                              key={g}
                              onMouseMove={(e) =>
                                dica.mostrar(
                                  e,
                                  <>
                                    <strong>
                                      {g === 'com' ? 'Com resposta' : 'Sem resposta'} · {fmt(b.ini, 2)}–{fmt(b.ini + PASSO, 2)}
                                    </strong>
                                    {b[g].map((it) => (
                                      <div key={it.id}>
                                        {it.id} {fmt(it.score)} · {it.pergunta}
                                      </div>
                                    ))}
                                  </>,
                                )
                              }
                              onMouseLeave={dica.esconder}
                            >
                              <rect x={x + 2 + j * (w + 2)} y={M.topo} width={w} height={A - M.topo - M.base} fill="transparent" />
                              <path
                                d={barra(x + 2 + j * (w + 2), sy(b[g].length), w, A - M.base - sy(b[g].length))}
                                fill={g === 'com' ? COR.serie1 : COR.serie2}
                              />
                            </g>
                          ) : null,
                        )}
                        {i % 2 === 0 && (
                          <text x={x} y={A - M.base + 16} className="eixo-svg">
                            {fmt(b.ini, 2)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                  <line x1={M.esq} x2={L - M.dir} y1={A - M.base} y2={A - M.base} stroke={COR.neutro} />
                  <line x1={sx(t)} x2={sx(t)} y1={M.topo - 6} y2={A - M.base} stroke={COR.destaque} strokeWidth={2} />
                  <text x={sx(t) + 4} y={M.topo + 2} className="rotulo-svg">
                    limiar {fmt(t)}
                  </text>
                </svg>
                {dica.elemento}
              </div>

              <table className="tabela">
                <caption>Perguntas, do maior para o menor score</caption>
                <thead>
                  <tr>
                    <th>id</th>
                    <th>pergunta</th>
                    <th>armadilha</th>
                    <th className="num">score</th>
                    <th>evidência</th>
                    <th>com o limiar</th>
                  </tr>
                </thead>
                <tbody>
                  {[...c.itens]
                    .sort((x, y) => y.score - x.score)
                    .map((i) => {
                      const passa = i.score >= t;
                      const certo = i.tem_resposta === passa;
                      return (
                        <tr key={i.id}>
                          <td>{i.id}</td>
                          <td>{i.pergunta}</td>
                          <td>{i.armadilha}</td>
                          <td className="num">{fmt(i.score)}</td>
                          <td>{i.tem_resposta ? (i.posicao ? `posição ${i.posicao}` : 'fora do top-5') : '—'}</td>
                          <td className={certo ? 'ok' : 'alerta'}>
                            {certo ? '✓ ' : '! '}
                            {passa ? 'trecho vai ao LLM' : 'needs_human'}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </>
          );
        }}
      </Estado>
    </Painel>
  );
}
