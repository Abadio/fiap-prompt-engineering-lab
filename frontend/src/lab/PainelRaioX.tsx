import { lab, useCarga } from './api';
import { COR, Estado, Legenda, Painel, fmt, useDica } from './ui';

const L = 720;
const A = 120;
const M = { esq: 16, dir: 16 };

export function PainelRaioX() {
  const carga = useCarga(() => lab.raioX(), []);
  const dica = useDica();

  return (
    <Painel
      titulo="Raio-X do seu v1"
      subtitulo={
        <>
          O seu agente da Aula 02 (o <code>kb.trechos()</code> do grupo, em memória e sem filtro) diante da base atualizada,
          que agora traz uma versão antiga da política de devolução e uma garantia estendida nova. Ele acha algo{' '}
          <strong>parecido</strong>. Acha a informação <strong>certa</strong>?
        </>
      }
      acoes={
        <button type="button" className="btn btn--secundario" onClick={carga.recarregar}>
          Rodar de novo
        </button>
      }
    >
      <Estado carga={carga}>
        {(r) => {
          const scores = r.linhas.map((l) => l.score).concat([r.limiar]);
          const lo = Math.floor(Math.min(...scores) * 100) / 100 - 0.005;
          const hi = Math.ceil(Math.max(...scores) * 100) / 100 + 0.005;
          const sx = (s: number) => M.esq + ((s - lo) / (hi - lo)) * (L - M.esq - M.dir);
          return (
            <>
              <div className="cartoes">
                <div className="cartao">
                  <span className="cartao__rotulo">A busca achou o trecho certo</span>
                  <strong className="cartao__valor">
                    {r.hit} de {r.com_resposta}
                  </strong>
                  <span className="cartao__nota">perguntas com resposta, top-{r.k}</span>
                </div>
                <div className="cartao">
                  <span className="cartao__rotulo">Trecho SUBSTITUÍDO no top-{r.k}</span>
                  <strong className={`cartao__valor ${r.com_substituido ? 'critico' : ''}`}>{r.com_substituido}</strong>
                  <span className="cartao__nota">perguntas em que a regra antiga chega ao LLM</span>
                </div>
                <div className="cartao">
                  <span className="cartao__rotulo">Sem resposta acima do seu limiar</span>
                  <strong className={`cartao__valor ${r.sem_resposta_passam ? 'alerta' : ''}`}>
                    {r.sem_resposta_passam} de {r.sem_resposta}
                  </strong>
                  <span className="cartao__nota">com o KB_LIMIAR={fmt(r.limiar, 2)} do seu .env, o agente não diz "não encontrei"</span>
                </div>
              </div>

              <h3 className="lab-h3">Score do melhor trecho de cada pergunta</h3>
              <Legenda
                itens={[
                  { cor: COR.serie1, rotulo: 'tem resposta na base' },
                  { cor: COR.serie2, rotulo: 'não tem resposta' },
                  { cor: COR.critico, rotulo: 'trecho substituído no top-3 (anel)', forma: 'anel' },
                ]}
              />
              <div className="grafico">
                <svg viewBox={`0 0 ${L} ${A}`} role="img" aria-label="Scores do melhor trecho por pergunta">
                  <line x1={M.esq} x2={L - M.dir} y1={70} y2={70} stroke={COR.neutro} />
                  {Array.from({ length: Math.round((hi - lo) / 0.02) + 1 }, (_, i) => lo + 0.005 + i * 0.02)
                    .filter((t) => t <= hi)
                    .map((t) => (
                      <text key={t} x={sx(t)} y={92} textAnchor="middle" className="eixo-svg">
                        {fmt(t, 2)}
                      </text>
                    ))}
                  <line x1={sx(r.limiar)} x2={sx(r.limiar)} y1={14} y2={76} stroke={COR.destaque} strokeWidth={2} />
                  <text x={sx(r.limiar) + 4} y={16} className="rotulo-svg">
                    seu limiar {fmt(r.limiar, 2)}
                  </text>
                  {r.linhas.map((l, i) => (
                    <g
                      key={l.id}
                      onMouseMove={(e) =>
                        dica.mostrar(
                          e,
                          <>
                            <strong>
                              {l.id} · {fmt(l.score)}
                            </strong>{' '}
                            {l.pergunta}
                            <br />
                            top-1: {l.top[0].doc} v{l.top[0].versao} · {l.top[0].secao}
                            {l.substituido_em && <span className="critico"> · substituído na posição {l.substituido_em}</span>}
                          </>,
                        )
                      }
                      onMouseLeave={dica.esconder}
                    >
                      <circle cx={sx(l.score)} cy={l.tem_resposta ? 46 : 58} r={12} fill="transparent" />
                      <circle
                        cx={sx(l.score)}
                        cy={(l.tem_resposta ? 46 : 58) - (i % 3) * 6}
                        r={6}
                        fill={l.tem_resposta ? COR.serie1 : COR.serie2}
                        stroke={l.substituido_em ? COR.critico : '#141416'}
                        strokeWidth={l.substituido_em ? 3 : 2}
                      />
                    </g>
                  ))}
                </svg>
                {dica.elemento}
              </div>
              <p className="nota">
                Tudo cai numa faixa estreita: perguntas com e sem resposta se misturam. Similaridade alta quer dizer "parecido",
                não "certo".
              </p>

              <table className="tabela">
                <caption>
                  {r.trechos} trechos · top-{r.k} de cada pergunta
                </caption>
                <thead>
                  <tr>
                    <th>id</th>
                    <th>pergunta</th>
                    <th>armadilha</th>
                    <th className="num">score</th>
                    <th>1º trecho</th>
                    <th>trecho certo</th>
                  </tr>
                </thead>
                <tbody>
                  {r.linhas.map((l) => (
                    <tr key={l.id}>
                      <td>{l.id}</td>
                      <td>{l.pergunta}</td>
                      <td>{l.armadilha}</td>
                      <td className="num">{fmt(l.score)}</td>
                      <td className={l.top[0].status !== 'vigente' ? 'critico' : ''}>
                        {l.top[0].doc} v{l.top[0].versao} · {l.top[0].secao}
                        {l.top[0].status !== 'vigente' && ' ! substituído'}
                      </td>
                      <td className={l.tem_resposta && !(l.posicao && l.posicao <= r.k) ? 'alerta' : ''}>
                        {l.tem_resposta
                          ? l.posicao
                            ? `posição ${l.posicao}`
                            : 'fora do top-10'
                          : l.passa_limiar
                            ? '! sem resposta, mas passa do limiar'
                            : 'sem resposta, abaixo do limiar'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          );
        }}
      </Estado>
    </Painel>
  );
}
