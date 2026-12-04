import { useEffect, useState } from 'react';
import { ErroLab, lab, type Busca, type Colecao, type Pergunta, useCarga } from './api';
import { COR, CaixaErro, Painel, SeletorColecao, fmt } from './ui';

const MIN = 0.75; // a faixa útil de scores do e5; abaixo disso a barra fica vazia
const MAX = 1;
const pct = (s: number) => `${Math.max(0, Math.min(1, (s - MIN) / (MAX - MIN))) * 100}%`;

export function PainelBusca({ colecoes, padrao }: { colecoes: Colecao[] | null; padrao: string }) {
  const perguntas = useCarga(() => lab.perguntas(), []);
  const [pergunta, setPergunta] = useState('Quantos dias eu tenho para devolver um produto por arrependimento?');
  const [a, setA] = useState(padrao);
  const [b, setB] = useState('');
  const [k, setK] = useState(5);
  const [filtro, setFiltro] = useState(false);
  const [resultado, setResultado] = useState<Busca | null>(null);
  const [erro, setErro] = useState<ErroLab | null>(null);
  const [buscando, setBuscando] = useState(false);

  useEffect(() => {
    if (!b && colecoes) {
      const outra = colecoes.find((c) => c.nome !== a && c.nome.includes('fixed')) ?? colecoes.find((c) => c.nome !== a);
      if (outra) setB(outra.nome);
    }
  }, [colecoes, a, b]);

  // Abre já com a pergunta da armadilha A, sem filtro: o trecho substituído aparece em 1º lugar.
  const [inicial, setInicial] = useState(true);
  useEffect(() => {
    if (inicial && a && b) {
      setInicial(false);
      void buscar();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a, b, inicial]);

  const buscar = async (texto = pergunta, comFiltro = filtro) => {
    setBuscando(true);
    setErro(null);
    try {
      setResultado(await lab.busca({ pergunta: texto, colecoes: [a, b].filter(Boolean), k, filtro: comFiltro }));
    } catch (e) {
      setErro(e instanceof ErroLab ? e : new ErroLab(String(e), null));
    } finally {
      setBuscando(false);
    }
  };

  return (
    <Painel
      titulo="Busca ao vivo"
      subtitulo="A mesma pergunta em duas coleções, lado a lado. Ligue e desligue o filtro de vigência e veja o trecho substituído aparecer e sumir."
    >
      <form
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault();
          void buscar();
        }}
      >
        <label className="campo campo--largo">
          <span>Pergunta</span>
          <input value={pergunta} onChange={(e) => setPergunta(e.target.value)} maxLength={500} />
        </label>
        <SeletorColecao colecoes={colecoes} valor={a} onMudar={setA} rotulo="Coleção A" />
        <SeletorColecao colecoes={colecoes} valor={b} onMudar={setB} rotulo="Coleção B" />
        <label className="campo campo--curto">
          <span>k</span>
          <select value={k} onChange={(e) => setK(Number(e.target.value))}>
            {[3, 5, 10].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="campo campo--check">
          <input
            type="checkbox"
            checked={filtro}
            onChange={(e) => {
              setFiltro(e.target.checked);
              if (resultado) void buscar(pergunta, e.target.checked);
            }}
          />
          <span>Filtro status = vigente</span>
        </label>
        <button type="submit" className="btn btn--primario" disabled={buscando || !pergunta.trim() || !a}>
          {buscando ? 'Buscando...' : 'Buscar'}
        </button>
      </form>

      {perguntas.dados && (
        <div className="atalhos">
          {perguntas.dados.map((p: Pergunta) => (
            <button
              key={p.id}
              type="button"
              className="chip"
              title={p.pergunta}
              onClick={() => {
                setPergunta(p.pergunta);
                void buscar(p.pergunta);
              }}
            >
              {p.id} · {p.armadilha.replace('_', ' ')}
            </button>
          ))}
        </div>
      )}

      {erro && <CaixaErro erro={erro} />}

      {resultado && (
        <div className="colunas">
          {resultado.resultados.map((r) => (
            <div key={r.colecao} className="coluna-busca">
              <h3 className="lab-h3">
                {r.colecao} <span className="mudo">· {filtro ? 'com filtro' : 'sem filtro'}</span>
              </h3>
              {r.erro ? (
                <CaixaErro erro={new ErroLab(r.erro, r.erro.includes('Aula 03') ? 501 : null)} />
              ) : (
                <ol className="ranking">
                  {r.itens.map((it, i) => {
                    const velho = it.status !== 'vigente';
                    const passa = it.score >= resultado.limiar;
                    return (
                      <li key={i} className={`ranking__item ${i >= resultado.top_k ? 'ranking__item--fora' : ''}`}>
                        <div className="ranking__topo">
                          <span className="ranking__pos">{i + 1}</span>
                          <strong>
                            {it.doc} · {it.secao}
                          </strong>
                          <span className="mudo">v{it.versao}</span>
                          {velho && <span className="selo selo--erro">! SUBSTITUÍDO</span>}
                          <span className="ranking__score num">{fmt(it.score)}</span>
                        </div>
                        <div className="barra" aria-hidden="true">
                          <span style={{ width: pct(it.score), background: velho ? COR.critico : COR.serie1 }} />
                          <i className="barra__limiar" style={{ left: pct(resultado.limiar) }} />
                        </div>
                        <p className="ranking__texto">
                          {!passa && <span className="alerta">abaixo do limiar · </span>}
                          {i >= resultado.top_k && <span className="mudo">fora do KB_TOP_K · </span>}
                          {it.texto.slice(0, 220)}
                          {it.texto.length > 220 ? '...' : ''}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          ))}
        </div>
      )}
      {resultado && (
        <p className="nota">
          Barras de {fmt(MIN, 2)} a 1. A linha vertical é o KB_LIMIAR ({fmt(resultado.limiar, 2)}); itens apagados ficam
          fora do KB_TOP_K ({resultado.top_k}) e não iriam para o prompt.
        </p>
      )}
    </Painel>
  );
}
