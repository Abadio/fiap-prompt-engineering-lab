import { useState } from 'react';
import { ErroLab, lab, type ResultadoIndexar } from './api';
import { CaixaErro, Painel } from './ui';

const ESTRATEGIAS = ['secao', 'fixed', 'recursive', 'structural', 'parent_child'] as const;

const ATALHOS: { rotulo: string; estrategia: string; colecao: string; overlap?: number }[] = [
  { rotulo: 'Lab 1 · secao → quantum_kb', estrategia: 'secao', colecao: 'quantum_kb' },
  { rotulo: 'Lab 2 · fixed', estrategia: 'fixed', colecao: 'quantum_kb_fixed' },
  { rotulo: 'Lab 2 · fixed, overlap 15', estrategia: 'fixed', colecao: 'quantum_kb_fixed15', overlap: 15 },
  { rotulo: 'Lab 2 · structural', estrategia: 'structural', colecao: 'quantum_kb_structural' },
  { rotulo: 'Lab 2 · recursive', estrategia: 'recursive', colecao: 'quantum_kb_recursive' },
  { rotulo: 'Lab 2 · secao', estrategia: 'secao', colecao: 'quantum_kb_secao' },
  { rotulo: 'Desafio · parent_child', estrategia: 'parent_child', colecao: 'quantum_kb_parent_child' },
];

export function PainelIndexar({ onIndexado }: { onIndexado: () => void }) {
  const [estrategia, setEstrategia] = useState('secao');
  const [colecao, setColecao] = useState('quantum_kb');
  const [n, setN] = useState(60);
  const [overlap, setOverlap] = useState(0);
  const [maxPalavras, setMaxPalavras] = useState(120);
  const [maxFilho, setMaxFilho] = useState(40);
  const [recriar, setRecriar] = useState(false);
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<ErroLab | null>(null);
  const [historico, setHistorico] = useState<ResultadoIndexar[]>([]);

  const executar = async () => {
    setRodando(true);
    setErro(null);
    try {
      const corpo: Record<string, unknown> = { estrategia, colecao, recriar };
      if (estrategia === 'fixed') Object.assign(corpo, { n, overlap });
      if (estrategia === 'recursive' || estrategia === 'structural') corpo.max_palavras = maxPalavras;
      if (estrategia === 'parent_child') corpo.max_filho = maxFilho;
      const r = await lab.indexar(corpo);
      setHistorico((h) => [r, ...h].slice(0, 8));
      onIndexado();
    } catch (e) {
      setErro(e instanceof ErroLab ? e : new ErroLab(String(e), null));
    } finally {
      setRodando(false);
    }
  };

  const [varrendo, setVarrendo] = useState(false);
  const [varredura, setVarredura] = useState<{ colecao: string; estrategia: string; depois?: number; erro?: string }[] | null>(null);
  const varrer = async () => {
    setVarrendo(true);
    setErro(null);
    try {
      setVarredura(await lab.varredura());
      onIndexado();
    } catch (e) {
      setErro(e instanceof ErroLab ? e : new ErroLab(String(e), null));
    } finally {
      setVarrendo(false);
    }
  };

  const ultimo = historico[0];
  return (
    <Painel
      titulo="Indexar no Qdrant"
      subtitulo={
        <>
          Roda o <strong>seu</strong> <code>kb_qdrant.criar_colecao()</code> e <code>kb_qdrant.indexar()</code>, como o{' '}
          <code>python indexar.py</code>, mas dentro do servidor: não precisa parar o uvicorn. Indexe duas vezes a mesma
          coleção: com o ID estável, a contagem não muda.
        </>
      }
    >
      <div className="atalhos">
        {ATALHOS.map((a) => (
          <button
            key={a.rotulo}
            type="button"
            className="chip"
            onClick={() => {
              setEstrategia(a.estrategia);
              setColecao(a.colecao);
              setOverlap(a.overlap ?? 0);
            }}
          >
            {a.rotulo}
          </button>
        ))}
      </div>

      <div className="formulario">
        <label className="campo">
          <span>Estratégia</span>
          <select value={estrategia} onChange={(e) => setEstrategia(e.target.value)}>
            {ESTRATEGIAS.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </label>
        <label className="campo">
          <span>Coleção</span>
          <input value={colecao} onChange={(e) => setColecao(e.target.value)} pattern="[A-Za-z0-9_-]+" />
        </label>
        {estrategia === 'fixed' && (
          <>
            <label className="campo campo--curto">
              <span>n (palavras)</span>
              <input type="number" min={10} max={400} value={n} onChange={(e) => setN(Number(e.target.value))} />
            </label>
            <label className="campo campo--curto">
              <span>overlap</span>
              <input type="number" min={0} max={200} value={overlap} onChange={(e) => setOverlap(Number(e.target.value))} />
            </label>
          </>
        )}
        {(estrategia === 'recursive' || estrategia === 'structural') && (
          <label className="campo campo--curto">
            <span>máx. palavras</span>
            <input type="number" min={20} max={500} value={maxPalavras} onChange={(e) => setMaxPalavras(Number(e.target.value))} />
          </label>
        )}
        {estrategia === 'parent_child' && (
          <label className="campo campo--curto">
            <span>máx. filho</span>
            <input type="number" min={10} max={200} value={maxFilho} onChange={(e) => setMaxFilho(Number(e.target.value))} />
          </label>
        )}
        <label className="campo campo--check">
          <input type="checkbox" checked={recriar} onChange={(e) => setRecriar(e.target.checked)} />
          <span>Recriar a coleção</span>
        </label>
        <button type="button" className="btn btn--primario" onClick={() => void executar()} disabled={rodando || !colecao}>
          {rodando ? 'Indexando...' : 'Indexar'}
        </button>
      </div>

      <div className="varredura">
        <div>
          <strong>Varredura do Lab 2</strong>
          <p className="mudo">
            Recria as coleções da comparação: o corte do v1, fixed com 30, 60, 120 e 240 palavras, fixed com overlap, recursive,
            structural e parent_child. Leva cerca de 1 minuto.
          </p>
        </div>
        <button type="button" className="btn btn--secundario" onClick={() => void varrer()} disabled={varrendo || rodando}>
          {varrendo ? 'Indexando a varredura...' : 'Rodar a varredura'}
        </button>
      </div>
      {varredura && (
        <table className="tabela">
          <caption>Varredura</caption>
          <tbody>
            {varredura.map((v) => (
              <tr key={v.colecao}>
                <td>{v.colecao}</td>
                <td>{v.estrategia}</td>
                <td className={v.erro ? 'alerta' : 'num'}>{v.erro ? `pulada: ${v.erro}` : `${v.depois} pontos`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {erro && <CaixaErro erro={erro} />}

      {ultimo && (
        <div className="cartoes">
          <div className="cartao">
            <span className="cartao__rotulo">Chunks gerados</span>
            <strong className="cartao__valor">{ultimo.chunks}</strong>
            <span className="cartao__nota">{ultimo.substituidos} de versões substituídas</span>
          </div>
          <div className="cartao">
            <span className="cartao__rotulo">Pontos na coleção</span>
            <strong className="cartao__valor">
              {ultimo.antes} → {ultimo.depois}
            </strong>
            <span className="cartao__nota">
              {ultimo.antes > 0 && ultimo.antes === ultimo.depois ? (
                <span className="ok">✓ upsert idempotente</span>
              ) : ultimo.antes > 0 && ultimo.depois > ultimo.antes ? (
                <span className="critico">! a contagem subiu: o ID não é estável ou mudou a estratégia (use Recriar)</span>
              ) : (
                ultimo.colecao
              )}
            </span>
          </div>
          <div className="cartao">
            <span className="cartao__rotulo">Tempo</span>
            <strong className="cartao__valor">{ultimo.segundos.toFixed(1).replace('.', ',')} s</strong>
            <span className="cartao__nota">{ultimo.estrategia}</span>
          </div>
        </div>
      )}

      {historico.length > 1 && (
        <table className="tabela">
          <caption>Últimas indexações</caption>
          <thead>
            <tr>
              <th>Coleção</th>
              <th>Estratégia</th>
              <th className="num">Chunks</th>
              <th className="num">Antes</th>
              <th className="num">Depois</th>
            </tr>
          </thead>
          <tbody>
            {historico.map((h, i) => (
              <tr key={i}>
                <td>{h.colecao}</td>
                <td>{h.estrategia}</td>
                <td className="num">{h.chunks}</td>
                <td className="num">{h.antes}</td>
                <td className="num">{h.depois}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Painel>
  );
}
