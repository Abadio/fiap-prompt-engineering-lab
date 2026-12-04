import { useState } from 'react';
import { ErroLab, lab, type LinhaComparacao, useCarga } from './api';
import { COR, CaixaErro, Estado, Legenda, Painel, fmt, useDica } from './ui';

type Metrica = 'hit3_evidencia' | 'mrr' | 'tokens_por_pergunta' | 'desatualizados_top3';

const METRICAS: { chave: Metrica; titulo: string; melhor: string; casas: number }[] = [
  { chave: 'hit3_evidencia', titulo: 'Hit@3 de evidência', melhor: 'maior é melhor', casas: 2 },
  { chave: 'mrr', titulo: 'MRR', melhor: 'maior é melhor', casas: 3 },
  { chave: 'tokens_por_pergunta', titulo: 'Tokens de contexto por pergunta', melhor: 'menor é melhor', casas: 0 },
  { chave: 'desatualizados_top3', titulo: 'Trechos desatualizados no top-3', melhor: 'menor é melhor', casas: 0 },
];

const ROTULO = 150;
const L = 340;
const LINHA = 15;

function Barras({ linhas, metrica }: { linhas: LinhaComparacao[]; metrica: (typeof METRICAS)[number] }) {
  const dica = useDica();
  const colecoes = [...new Set(linhas.map((l) => l.colecao))];
  const valor = (l?: LinhaComparacao) => (l && l.erro === undefined ? (l[metrica.chave] as number) : null);
  const max = Math.max(1e-9, ...linhas.map((l) => valor(l) ?? 0));
  const A = colecoes.length * (2 * LINHA + 10) + 6;
  return (
    <div className="multiplo">
      <h4>
        {metrica.titulo} <span className="mudo">· {metrica.melhor}</span>
      </h4>
      <div className="grafico">
        <svg viewBox={`0 0 ${ROTULO + L + 50} ${A}`} role="img" aria-label={metrica.titulo}>
          {colecoes.map((c, i) => {
            const y = 4 + i * (2 * LINHA + 10);
            return (
              <g key={c}>
                <text x={ROTULO - 8} y={y + LINHA + 4} textAnchor="end" className="eixo-svg">
                  {c.replace('quantum_kb_', '').replace('quantum_kb', 'quantum_kb')}
                </text>
                {[false, true].map((filtro, j) => {
                  const l = linhas.find((x) => x.colecao === c && x.filtro_vigente === filtro);
                  const v = valor(l);
                  const w = v === null ? 0 : Math.max(v > 0 ? 3 : 0, (v / max) * L);
                  const yy = y + j * (LINHA + 2);
                  return (
                    <g
                      key={String(filtro)}
                      onMouseMove={(e) =>
                        dica.mostrar(
                          e,
                          <>
                            <strong>{c}</strong> · {filtro ? 'com filtro' : 'sem filtro'}
                            <br />
                            {metrica.titulo}: {v === null ? 'filtro ainda é TODO' : fmt(v, metrica.casas)}
                          </>,
                        )
                      }
                      onMouseLeave={dica.esconder}
                    >
                      <rect x={ROTULO} y={yy} width={L} height={LINHA} fill="transparent" />
                      {w > 0 && <rect x={ROTULO} y={yy} width={w} height={LINHA} rx={3} fill={filtro ? COR.serie2 : COR.serie1} />}
                      <text x={ROTULO + w + 6} y={yy + LINHA - 3} className="eixo-svg">
                        {v === null ? 'TODO' : fmt(v, metrica.casas)}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
        {dica.elemento}
      </div>
    </div>
  );
}

export function PainelComparacao({ onComparado }: { onComparado: () => void }) {
  const carga = useCarga(() => lab.comparacao(), []);
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<ErroLab | null>(null);

  const rodar = async () => {
    setRodando(true);
    setErro(null);
    try {
      await lab.comparar();
      carga.recarregar();
      onComparado();
    } catch (e) {
      setErro(e instanceof ErroLab ? e : new ErroLab(String(e), null));
    } finally {
      setRodando(false);
    }
  };

  return (
    <Painel
      titulo="Comparação das estratégias"
      subtitulo={
        <>
          Métricas de cada coleção sobre <code>perguntas_teste_v2.json</code>, com e sem o filtro de vigência. Lidas de{' '}
          <code>results/comparacao_chunking.json</code>.
        </>
      }
      acoes={
        <button type="button" className="btn btn--primario" onClick={() => void rodar()} disabled={rodando}>
          {rodando ? 'Comparando...' : 'Rodar comparação agora'}
        </button>
      }
    >
      {erro && <CaixaErro erro={erro} />}
      <Estado carga={carga}>
        {(c) => {
          if (!c.disponivel || !c.resultados) {
            return (
              <p className="lab-carregando">
                Ainda não há comparação. Indexe pelo menos <code>quantum_kb_fixed</code> e <code>quantum_kb_structural</code>{' '}
                no painel Indexar e clique em "Rodar comparação agora".
              </p>
            );
          }
          const linhas = c.resultados;
          const comResposta = linhas.find((l) => l.perguntas)?.perguntas?.filter((p) => p.tem_resposta) ?? [];
          const validas = linhas.filter((l) => l.perguntas);
          return (
            <>
              <p className="mudo">
                Gerado em {c.gerado_em} · top-{c.k}
              </p>
              <Legenda
                itens={[
                  { cor: COR.serie1, rotulo: 'sem filtro de vigência' },
                  { cor: COR.serie2, rotulo: 'com filtro (status = vigente)' },
                ]}
              />
              <div className="multiplos">
                {METRICAS.map((m) => (
                  <Barras key={m.chave} linhas={linhas} metrica={m} />
                ))}
              </div>

              <h3 className="lab-h3">Posição da evidência por pergunta</h3>
              <div className="rolagem">
                <table className="tabela tabela--compacta">
                  <thead>
                    <tr>
                      <th>pergunta</th>
                      <th>armadilha</th>
                      {validas.map((l) => (
                        <th key={`${l.colecao}${l.filtro_vigente}`} className="num">
                          {l.colecao.replace('quantum_kb_', '')}
                          <br />
                          <span className="mudo">{l.filtro_vigente ? 'filtro' : 'sem'}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comResposta.map((p) => (
                      <tr key={p.id}>
                        <td>{p.id}</td>
                        <td>{p.armadilha}</td>
                        {validas.map((l) => {
                          const q = l.perguntas!.find((x) => x.id === p.id);
                          const pos = q?.posicao_evidencia ?? null;
                          const subst = q?.substituido_em && q.substituido_em <= 3;
                          return (
                            <td key={`${l.colecao}${l.filtro_vigente}`} className={`num ${pos === null || pos > 3 ? 'alerta' : ''}`}>
                              {pos ?? '—'}
                              {subst ? <span className="critico" title={`substituído na posição ${q!.substituido_em}`}> !</span> : null}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="nota">
                Número = posição do primeiro chunk com a evidência (— = fora do top-10). "!" = um trecho substituído entrou no
                top-3 dessa pergunta.
              </p>
            </>
          );
        }}
      </Estado>
    </Painel>
  );
}
