import { useEffect, useState } from 'react';
import { ErroLab, lab, type Embeddings, useCarga } from './api';
import { CaixaErro, Painel, fmt, useDica } from './ui';

const L = 720;
const FAIXA = 26;
const POLO_POS = [57, 135, 229]; // #3987e5
const POLO_NEG = [230, 103, 103]; // #e66767
const MEIO = [56, 56, 53]; // #383835, cinza neutro no zero

/** Escala divergente: vermelho (negativo) ← cinza (zero) → azul (positivo). */
function cor(v: number, max: number) {
  const t = Math.min(1, Math.abs(v) / max);
  const polo = v >= 0 ? POLO_POS : POLO_NEG;
  const c = MEIO.map((m, i) => Math.round(m + (polo[i] - m) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function Vetor({ valores, rotulo, max }: { valores: number[]; rotulo: string; max: number }) {
  const dica = useDica();
  const w = L / valores.length;
  return (
    <div className="faixa-chunks">
      <span className="faixa-chunks__rotulo">{rotulo}</span>
      <div className="grafico">
        <svg viewBox={`0 0 ${L} ${FAIXA}`} role="img" aria-label={`Vetor ${rotulo} com ${valores.length} números`}>
          {valores.map((v, i) => (
            <rect
              key={i}
              x={i * w}
              y={0}
              width={w + 0.3}
              height={FAIXA}
              fill={cor(v, max)}
              onMouseMove={(e) => dica.mostrar(e, `posição ${i}: ${fmt(v, 3)}`)}
              onMouseLeave={dica.esconder}
            />
          ))}
        </svg>
        {dica.elemento}
      </div>
    </div>
  );
}

export function PainelEmbeddings() {
  const exemplos = useCarga(() => lab.exemplosEmbeddings(), []);
  const [a, setA] = useState('O cliente pode devolver o produto em até 30 dias corridos.');
  const [b, setB] = useState('O cliente pode devolver o produto em até 7 dias corridos.');
  const [r, setR] = useState<Embeddings | null>(null);
  const [erro, setErro] = useState<ErroLab | null>(null);
  const [rodando, setRodando] = useState(false);

  const comparar = async (x = a, y = b) => {
    setRodando(true);
    setErro(null);
    try {
      setR(await lab.embeddings(x, y));
    } catch (e) {
      setErro(e instanceof ErroLab ? e : new ErroLab(String(e), null));
    } finally {
      setRodando(false);
    }
  };

  // Abre já com o exemplo da aula calculado: "30 dias" × "7 dias".
  useEffect(() => {
    void comparar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const max = r ? Math.max(...r.vetor_a.map(Math.abs), ...r.vetor_b.map(Math.abs)) : 1;
  return (
    <Painel
      titulo="Como um texto vira vetor"
      subtitulo="O modelo de embeddings transforma cada texto em 384 números. A busca compara textos pelo cosseno entre os vetores: 1 é a mesma direção, 0 é sem relação. É uma medida de parecido, não de certo."
    >
      <div className="formulario">
        <label className="campo campo--largo">
          <span>Texto A</span>
          <input value={a} onChange={(e) => setA(e.target.value)} maxLength={1000} />
        </label>
        <label className="campo campo--largo">
          <span>Texto B</span>
          <input value={b} onChange={(e) => setB(e.target.value)} maxLength={1000} />
        </label>
        <button type="button" className="btn btn--primario" onClick={() => void comparar()} disabled={rodando || !a.trim() || !b.trim()}>
          {rodando ? 'Calculando...' : 'Comparar'}
        </button>
      </div>
      <div className="atalhos">
        {(exemplos.dados ?? []).map((ex, i) => (
          <button
            key={i}
            type="button"
            className="chip"
            onClick={() => {
              setA(ex.a);
              setB(ex.b);
              void comparar(ex.a, ex.b);
            }}
          >
            Exemplo {i + 1}: {ex.a.slice(0, 28)}... × {ex.b.slice(0, 28)}...
          </button>
        ))}
      </div>
      {erro && <CaixaErro erro={erro} />}
      {r && (
        <>
          <div className="cartoes">
            <div className="cartao">
              <span className="cartao__rotulo">Cosseno trecho × trecho</span>
              <strong className="cartao__valor">{fmt(r.cosseno_passagens)}</strong>
              <span className="cartao__nota">os dois com o prefixo "passage: "</span>
            </div>
            <div className="cartao">
              <span className="cartao__rotulo">Cosseno pergunta × trecho</span>
              <strong className="cartao__valor">{fmt(r.cosseno_pergunta)}</strong>
              <span className="cartao__nota">A com "query: ", B com "passage: " (como na busca)</span>
            </div>
            <div className="cartao">
              <span className="cartao__rotulo">Vetor</span>
              <strong className="cartao__valor">{r.dimensao} números</strong>
              <span className="cartao__nota">norma {fmt(r.norma, 2)}: normalizado, o produto escalar é o cosseno</span>
            </div>
          </div>
          <div className="legenda-divergente">
            <span>negativo</span>
            <span className="legenda-divergente__barra" aria-hidden="true" />
            <span>positivo</span>
            <span className="mudo">· cada faixa fina é um dos {r.dimensao} números</span>
          </div>
          <Vetor valores={r.vetor_a} rotulo="A" max={max} />
          <Vetor valores={r.vetor_b} rotulo="B" max={max} />
          <p className="nota">
            Duas frases com regras opostas ("30 dias" × "7 dias") geram faixas quase iguais e cosseno perto de 1. Para o
            modelo elas dizem quase a mesma coisa. Por isso o agente precisa de metadados (versão, vigência) e de um limiar, e
            não só de similaridade.
          </p>
        </>
      )}
    </Painel>
  );
}
