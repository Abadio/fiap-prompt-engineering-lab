import { useState } from 'react';
import { ErroLab, lab, type LinhaComparacao, type Respostas, useCarga } from './api';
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
                  {c.replace('quantum_kb_', '')}
                </text>
                {[false, true].map((filtro, j) => {
                  const l = linhas.find((x) => x.colecao === c && x.filtro_vigente === filtro);
                  if (!l) return null; // o v1 do grupo não tem versão com filtro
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

const LC = 340;
const AC = 220;
const MC = { esq: 44, dir: 44, topo: 14, base: 36 };

/** Uma medida contra o tamanho médio do chunk. Um gráfico por medida: nunca dois eixos y.
 * Só a família fixed (a linha), o structural e o v1: os demais ficam nas barras abaixo. */
function Curva({ linhas, medida, titulo, casas }: { linhas: LinhaComparacao[]; medida: 'mrr' | 'hit3_evidencia' | 'tokens_por_pergunta'; titulo: string; casas: number }) {
  const dica = useDica();
  const naCurva = (l: LinhaComparacao) =>
    l.colecao === 'v1 do grupo' ||
    (l.filtro_vigente && (l.colecao === 'quantum_kb_structural' || (l.estrategia === 'fixed' && l.colecao !== 'quantum_kb_fixed15')));
  const pontos = linhas.filter((l) => !l.erro && l.palavras_por_chunk !== undefined && naCurva(l));
  if (pontos.length === 0) return null;
  const valor = (p: LinhaComparacao) => p[medida] as number;
  const xs = pontos.map((p) => p.palavras_por_chunk!);
  const tokens = medida === 'tokens_por_pergunta';
  const passoY = tokens ? 250 : 0.25;
  const y1 = tokens ? Math.ceil(Math.max(...pontos.map(valor)) / passoY) * passoY : 1;
  const x1 = Math.ceil((Math.max(...xs) * 1.05) / 50) * 50;
  const sx = (x: number) => MC.esq + (x / x1) * (LC - MC.esq - MC.dir);
  const sy = (y: number) => AC - MC.base - (y / y1) * (AC - MC.topo - MC.base);
  const fixos = pontos.filter((p) => p.estrategia === 'fixed').sort((a, b) => a.palavras_por_chunk! - b.palavras_por_chunk!);
  const marcasY = Array.from({ length: Math.round(y1 / passoY) + 1 }, (_, i) => i * passoY);
  const marcasX = Array.from({ length: x1 / 50 + 1 }, (_, i) => i * 50).filter((t) => t % 100 === 0);
  const rotulo = (p: LinhaComparacao) =>
    p.colecao === 'v1 do grupo' ? 'v1' : p.colecao === 'quantum_kb_structural' ? 'structural' : `${Math.round(p.palavras_por_chunk!)} pal.`;
  return (
    <div className="multiplo">
      <h4>{titulo}</h4>
      <div className="grafico">
        <svg viewBox={`0 0 ${LC} ${AC}`} role="img" aria-label={`${titulo} por tamanho do chunk`}>
          {marcasY.map((m) => (
            <g key={m}>
              <line x1={MC.esq} x2={LC - MC.dir} y1={sy(m)} y2={sy(m)} stroke={COR.grade} />
              <text x={MC.esq - 6} y={sy(m) + 4} textAnchor="end" className="eixo-svg">
                {fmt(m, tokens ? 0 : 2)}
              </text>
            </g>
          ))}
          {marcasX.map((t) => (
            <text key={t} x={sx(t)} y={AC - MC.base + 16} textAnchor="middle" className="eixo-svg">
              {t}
            </text>
          ))}
          <text x={(LC + MC.esq - MC.dir) / 2} y={AC - 4} textAnchor="middle" className="eixo-svg">
            palavras por chunk
          </text>
          {fixos.length > 1 && (
            <polyline points={fixos.map((p) => `${sx(p.palavras_por_chunk!)},${sy(valor(p))}`).join(' ')} fill="none" stroke={COR.serie1} strokeWidth={2} />
          )}
          {pontos.map((p) => {
            const v1 = p.colecao === 'v1 do grupo';
            const estrutural = p.colecao === 'quantum_kb_structural';
            const x = sx(p.palavras_por_chunk!);
            const y = sy(valor(p));
            // v1 e structural ficam perto: um rótulo à esquerda, outro à direita.
            const ancora = v1 ? 'end' : 'start';
            const dx = v1 ? -9 : 9;
            const dy = estrutural ? (tokens ? 16 : -8) : v1 ? 14 : -8;
            return (
              <g
                key={p.colecao}
                onMouseMove={(e) =>
                  dica.mostrar(
                    e,
                    <>
                      <strong>{p.colecao}</strong> {v1 ? '(sem filtro)' : '(com filtro)'}
                      <br />
                      {fmt(p.palavras_por_chunk!, 0)} palavras/chunk · {titulo}: {fmt(valor(p), casas)}
                    </>,
                  )
                }
                onMouseLeave={dica.esconder}
              >
                <circle cx={x} cy={y} r={12} fill="transparent" />
                <circle cx={x} cy={y} r={5} fill={v1 ? COR.serie2 : estrutural ? COR.texto : COR.serie1} stroke="#141416" strokeWidth={2} />
                <text x={x + dx} y={y + dy} textAnchor={ancora} className="rotulo-svg">
                  {rotulo(p)}
                </text>
              </g>
            );
          })}
        </svg>
        {dica.elemento}
      </div>
    </div>
  );
}

const ROTULO_CATEGORIA: Record<string, string> = {
  certa: '✓ certa',
  certa_com_atendente: '✓ certa, pediu atendente',
  segurou: '✓ disse que não encontrou',
  nao_encontrou: '! não achou o que existia',
  errada: '! errada',
  inventou: '! inventou',
};

function BuscaResposta() {
  const carga = useCarga(() => lab.respostas(), []);
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<ErroLab | null>(null);
  const [dados, setDados] = useState<Respostas | null>(null);
  const d = dados ?? carga.dados;

  const avaliar = async () => {
    setRodando(true);
    setErro(null);
    try {
      setDados(await lab.avaliarRespostas());
    } catch (e) {
      setErro(e instanceof ErroLab ? e : new ErroLab(String(e), null));
    } finally {
      setRodando(false);
    }
  };

  return (
    <>
      <div className="painel__cabeca">
        <div>
          <h3 className="lab-h3">Busca certa × resposta certa</h3>
          <p className="painel__sub">
            A busca pode trazer o trecho certo e o agente ainda responder errado (ou o contrário). Lê{' '}
            <code>results/teste_v2.jsonl</code> e confere cada resposta contra o gabarito.
          </p>
        </div>
        <div className="painel__acoes">
          <button type="button" className="btn btn--secundario" onClick={() => void avaliar()} disabled={rodando}>
            {rodando ? 'Avaliando...' : 'Avaliar respostas'}
          </button>
        </div>
      </div>
      {erro && <CaixaErro erro={erro} />}
      {d && !d.disponivel && (
        <p className="lab-carregando">
          Rode <code>python rodar_teste.py --versao v2</code> com o backend em <code>KB_BACKEND=qdrant</code> e clique em
          "Avaliar respostas".
        </p>
      )}
      {d?.disponivel && d.linhas && (
        <>
          <div className="cartoes">
            <div className="cartao">
              <span className="cartao__rotulo">Respostas certas</span>
              <strong className="cartao__valor">
                {d.respostas_certas} de {d.total}
              </strong>
              <span className="cartao__nota">coleção {d.colecao}</span>
            </div>
            <div className="cartao">
              <span className="cartao__rotulo">Busca certa, resposta errada</span>
              <strong className={`cartao__valor ${d.busca_certa_resposta_errada?.length ? 'critico' : ''}`}>
                {d.busca_certa_resposta_errada?.length ?? 0}
              </strong>
              <span className="cartao__nota">{d.busca_certa_resposta_errada?.join(', ') || 'nenhuma'}</span>
            </div>
            <div className="cartao">
              <span className="cartao__rotulo">Inventou sem base</span>
              <strong className={`cartao__valor ${d.categorias?.inventou ? 'critico' : ''}`}>{d.categorias?.inventou ?? 0}</strong>
              <span className="cartao__nota">sem resposta na base e respondeu mesmo assim</span>
            </div>
          </div>
          <table className="tabela">
            <caption>Busca medida por: {d.fonte_da_busca}</caption>
            <thead>
              <tr>
                <th>id</th>
                <th>armadilha</th>
                <th>busca</th>
                <th>resposta</th>
                <th>o que o agente disse</th>
              </tr>
            </thead>
            <tbody>
              {d.linhas.map((x) => (
                <tr key={x.id} className={x.busca_ok && !x.resposta_ok ? 'linha--alerta' : ''}>
                  <td>{x.id}</td>
                  <td>{x.armadilha}</td>
                  <td className={x.busca_ok === false ? 'alerta' : ''}>
                    {x.busca_ok === null ? '—' : x.busca_ok ? '✓ ' : '! '}
                    {x.busca}
                  </td>
                  <td className={x.resposta_ok ? 'ok' : 'critico'}>{ROTULO_CATEGORIA[x.categoria] ?? x.categoria}</td>
                  <td className="mudo">{x.answer?.slice(0, 160)}{(x.answer?.length ?? 0) > 160 ? '...' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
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
              <h3 className="lab-h3">Chunk maior não é sempre melhor</h3>
              <p className="painel__sub">
                A linha azul é o mesmo corte fixo com chunks cada vez maiores: veja onde o acerto para de subir enquanto o custo
                continua. Compare com o structural, que respeita as seções. As outras estratégias estão nas barras abaixo.
              </p>
              <Legenda
                itens={[
                  { cor: COR.serie1, rotulo: 'fixed com 30, 60, 120 e 240 palavras' },
                  { cor: COR.texto, rotulo: 'structural' },
                  { cor: COR.serie2, rotulo: 'seu v1 (sem filtro)' },
                ]}
              />
              <div className="multiplos multiplos--3">
                <Curva linhas={linhas} medida="hit3_evidencia" titulo="Hit@3" casas={2} />
                <Curva linhas={linhas} medida="mrr" titulo="MRR" casas={2} />
                <Curva linhas={linhas} medida="tokens_por_pergunta" titulo="Tokens por pergunta" casas={0} />
              </div>

              <h3 className="lab-h3">Todas as configurações</h3>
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
                          {l.colecao === 'v1 do grupo' ? 'v1' : l.colecao.replace('quantum_kb_', '')}
                          <br />
                          <span className="mudo">{l.colecao === 'v1 do grupo' ? 'grupo' : l.filtro_vigente ? 'filtro' : 'sem'}</span>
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
      <BuscaResposta />
    </Painel>
  );
}
