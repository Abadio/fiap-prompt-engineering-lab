import { useState } from 'react';
import { lab, type Colecao, useCarga } from './api';
import { COR, Estado, Painel, SeletorColecao, fmt, useDica } from './ui';

const L = 720;
const A = 200;
const M = { esq: 36, dir: 12, topo: 12, base: 30 };
const PASSO = 10; // palavras por faixa do histograma

export function PainelQualidade({ colecoes, padrao }: { colecoes: Colecao[] | null; padrao: string }) {
  const [colecao, setColecao] = useState(padrao);
  const carga = useCarga(() => lab.qualidade(colecao), [colecao], !!colecao);
  const dica = useDica();

  return (
    <Painel
      titulo="Qualidade dos dados"
      subtitulo="Antes de culpar o modelo, olhe a base: documentos sem status, chunks sem título, chunks curtos demais e trechos quase iguais de versões diferentes."
    >
      <div className="formulario">
        <SeletorColecao colecoes={colecoes} valor={colecao} onMudar={setColecao} />
      </div>
      <Estado carga={carga}>
        {(q) => {
          const maxPal = Math.max(...q.chunks.map((c) => c.palavras), PASSO);
          const nBins = Math.ceil((maxPal + 1) / PASSO);
          const bins = Array.from({ length: nBins }, (_, i) => q.chunks.filter((c) => Math.floor(c.palavras / PASSO) === i));
          const maxN = Math.max(1, ...bins.map((b) => b.length));
          const larg = (L - M.esq - M.dir) / nBins;
          const sy = (n: number) => A - M.base - (n / maxN) * (A - M.topo - M.base);
          const versoes = q.duplicados.filter((d) => d.versoes_diferentes).length;
          return (
            <>
              <div className="cartoes">
                <div className="cartao">
                  <span className="cartao__rotulo">Chunks</span>
                  <strong className="cartao__valor">{q.chunks.length}</strong>
                  <span className="cartao__nota">{q.documentos.length} arquivos de documento</span>
                </div>
                <div className="cartao">
                  <span className="cartao__rotulo">Sem o título da seção</span>
                  <strong className={`cartao__valor ${q.sem_titulo ? 'alerta' : ''}`}>{q.sem_titulo}</strong>
                  <span className="cartao__nota">o embedding perde o assunto</span>
                </div>
                <div className="cartao">
                  <span className="cartao__rotulo">Curtos (&lt; 20 palavras)</span>
                  <strong className={`cartao__valor ${q.curtos ? 'alerta' : ''}`}>{q.curtos}</strong>
                  <span className="cartao__nota">pouco contexto para a busca</span>
                </div>
                <div className="cartao">
                  <span className="cartao__rotulo">Quase duplicados</span>
                  <strong className={`cartao__valor ${versoes ? 'critico' : ''}`}>{q.duplicados.length}</strong>
                  <span className="cartao__nota">
                    {versoes} entre versões do mesmo doc (cosseno ≥ {fmt(q.limiar_duplicado, 2)})
                  </span>
                </div>
              </div>

              <h3 className="lab-h3">Tamanho dos chunks (palavras)</h3>
              <div className="grafico">
                <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label="Histograma do tamanho dos chunks em palavras">
                  {Array.from({ length: Math.min(maxN, 6) + 1 }, (_, i) => Math.round((i * maxN) / Math.min(maxN, 6))).map((n) => (
                    <g key={n}>
                      <line x1={M.esq} x2={L - M.dir} y1={sy(n)} y2={sy(n)} stroke={COR.grade} />
                      <text x={M.esq - 8} y={sy(n) + 4} textAnchor="end" className="eixo-svg">
                        {n}
                      </text>
                    </g>
                  ))}
                  {bins.map((b, i) => (
                    <g
                      key={i}
                      onMouseMove={(e) =>
                        dica.mostrar(
                          e,
                          <>
                            <strong>
                              {i * PASSO}–{i * PASSO + PASSO - 1} palavras: {b.length} chunks
                            </strong>
                            {b.slice(0, 8).map((c) => (
                              <div key={c.id}>
                                {c.doc} v{c.versao} · {c.secao} ({c.palavras})
                              </div>
                            ))}
                          </>,
                        )
                      }
                      onMouseLeave={dica.esconder}
                    >
                      <rect x={M.esq + i * larg} y={M.topo} width={larg} height={A - M.topo - M.base} fill="transparent" />
                      {b.length > 0 && (
                        <rect x={M.esq + i * larg + 1} y={sy(b.length)} width={larg - 2} height={A - M.base - sy(b.length)} rx={2} fill={COR.serie1} />
                      )}
                      {i % 2 === 0 && (
                        <text x={M.esq + i * larg} y={A - M.base + 16} className="eixo-svg">
                          {i * PASSO}
                        </text>
                      )}
                    </g>
                  ))}
                  <line x1={M.esq} x2={L - M.dir} y1={A - M.base} y2={A - M.base} stroke={COR.neutro} />
                </svg>
                {dica.elemento}
              </div>

              <table className="tabela">
                <caption>Documentos lidos de dataset/ e dataset_lab3/</caption>
                <thead>
                  <tr>
                    <th>arquivo</th>
                    <th>doc</th>
                    <th>versão</th>
                    <th>vigência</th>
                    <th>status</th>
                    <th className="num">seções</th>
                    <th className="num">palavras</th>
                    <th className="num">maior seção</th>
                  </tr>
                </thead>
                <tbody>
                  {q.documentos.map((d) => (
                    <tr key={d.arquivo}>
                      <td>{d.arquivo}</td>
                      <td>{d.doc}</td>
                      <td>{d.versao}</td>
                      <td>{d.vigencia}</td>
                      <td className={d.status === 'vigente' ? '' : 'critico'}>
                        {d.status}
                        {!d.status_declarado && <span className="mudo"> (implícito)</span>}
                      </td>
                      <td className="num">{d.secoes}</td>
                      <td className="num">{d.palavras}</td>
                      <td className={`num ${d.maior_secao > 120 ? 'alerta' : ''}`}>{d.maior_secao}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="nota">
                "Implícito" = o arquivo não tem a linha <code>- Status:</code> e entra como vigente. Se um documento antigo
                chegar assim, o filtro de vigência não o pega.
              </p>

              <h3 className="lab-h3">Pares quase duplicados</h3>
              {q.duplicados.length === 0 ? (
                <p className="mudo">Nenhum par acima de {fmt(q.limiar_duplicado, 2)}.</p>
              ) : (
                <table className="tabela">
                  <thead>
                    <tr>
                      <th>chunk A</th>
                      <th>chunk B</th>
                      <th className="num">cosseno</th>
                      <th>leitura</th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.duplicados.map((d, i) => (
                      <tr key={i}>
                        <td>
                          {d.a.doc} v{d.a.versao} · {d.a.secao} <span className="mudo">({d.a.status})</span>
                        </td>
                        <td>
                          {d.b.doc} v{d.b.versao} · {d.b.secao} <span className="mudo">({d.b.status})</span>
                        </td>
                        <td className="num">{fmt(d.similaridade)}</td>
                        <td className={d.versoes_diferentes ? 'critico' : 'mudo'}>
                          {d.versoes_diferentes ? '! versões diferentes: armadilha A' : 'seções vizinhas parecidas'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          );
        }}
      </Estado>
    </Painel>
  );
}
