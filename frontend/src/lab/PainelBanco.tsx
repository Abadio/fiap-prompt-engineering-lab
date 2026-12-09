import { useState } from 'react';
import { lab, type Carga, type Colecao, type Ponto, useCarga } from './api';
import { Estado, Painel } from './ui';

export function PainelBanco({ colecoes }: { colecoes: Carga<Colecao[]> }) {
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [doc, setDoc] = useState('');
  const [status, setStatus] = useState('');
  const [aberto, setAberto] = useState<Ponto | null>(null);
  const atual = escolhida ?? colecoes.dados?.[0]?.nome ?? '';
  const pontos = useCarga(() => lab.pontos(atual, doc || undefined, status || undefined), [atual, doc, status], !!atual);
  const info = colecoes.dados?.find((c) => c.nome === atual);
  const docs = [...new Set(info?.grupos.map((g) => g.doc) ?? [])];

  return (
    <Painel
      titulo="Banco vetorial"
      subtitulo="Cada chunk é um ponto do Qdrant: um vetor de 384 dimensões e um payload com os metadados que permitem filtrar."
      acoes={
        <button type="button" className="btn btn--secundario" onClick={colecoes.recarregar}>
          Atualizar
        </button>
      }
    >
      <Estado carga={colecoes} vazio="Nenhuma coleção. Use o painel Indexar.">
        {(lista) =>
          lista.length === 0 ? (
            <p className="lab-carregando">Nenhuma coleção ainda. Use o painel Indexar.</p>
          ) : (
            <div className="colecoes">
              {lista.map((c) => (
                <button
                  key={c.nome}
                  type="button"
                  className={`colecao ${c.nome === atual ? 'colecao--ativa' : ''}`}
                  onClick={() => {
                    setEscolhida(c.nome);
                    setDoc('');
                    setAberto(null);
                  }}
                >
                  <strong>{c.nome}</strong>
                  <span className="colecao__num">{c.pontos} pontos</span>
                  <span className="colecao__meta">
                    {c.dimensao} dim · {c.distancia} · {c.estrategias.join(', ')}
                  </span>
                  <span className="colecao__meta">
                    {c.substituidos > 0 ? <span className="critico">{c.substituidos} substituídos</span> : 'só vigentes'}
                    {' · '}índices: {c.indices.join(', ')}
                  </span>
                </button>
              ))}
            </div>
          )
        }
      </Estado>

      {info && (
        <>
          <h3 className="lab-h3">Pontos por documento, versão e status</h3>
          <div className="grupos">
            {info.grupos.map((g) => (
              <div key={`${g.doc}${g.versao}`} className="grupo">
                <span>
                  {g.doc} <span className="mudo">v{g.versao}</span>
                </span>
                <span className="grupo__barra">
                  <span
                    style={{
                      width: `${(g.pontos / Math.max(...info.grupos.map((x) => x.pontos))) * 100}%`,
                      background: g.status === 'vigente' ? '#3987e5' : '#ff5c5c',
                    }}
                  />
                </span>
                <span className="num">{g.pontos}</span>
                <span className={g.status === 'vigente' ? 'mudo' : 'critico'}>
                  {g.status === 'vigente' ? 'vigente' : '! substituído'}
                </span>
              </div>
            ))}
          </div>

          <div className="formulario">
            <label className="campo">
              <span>Documento</span>
              <select value={doc} onChange={(e) => setDoc(e.target.value)}>
                <option value="">todos</option>
                {docs.map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className="campo">
              <span>Status (filtro do Qdrant)</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">todos</option>
                <option value="vigente">vigente</option>
                <option value="substituido">substituido</option>
              </select>
            </label>
          </div>

          <Estado carga={pontos}>
            {(lista) => (
              <div className="divisao">
                <div className="rolagem rolagem--alta">
                  <table className="tabela tabela--clicavel">
                    <caption>{lista.length} pontos. Clique para ver o payload.</caption>
                    <thead>
                      <tr>
                        <th>doc</th>
                        <th>versão</th>
                        <th>seção</th>
                        <th className="num">posição</th>
                        <th className="num">palavras</th>
                        <th>status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lista.map((p) => (
                        <tr key={p.id} onClick={() => setAberto(p)} className={aberto?.id === p.id ? 'linha--ativa' : ''}>
                          <td>{p.doc}</td>
                          <td>{p.versao}</td>
                          <td>{p.secao}</td>
                          <td className="num">{p.posicao}</td>
                          <td className="num">{p.palavras}</td>
                          <td className={p.status === 'vigente' ? '' : 'critico'}>{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="payload">
                  {aberto ? (
                    <>
                      <p className="mudo">ID {aberto.id}</p>
                      <pre>{JSON.stringify(aberto.payload, null, 2)}</pre>
                    </>
                  ) : (
                    <p className="mudo">O payload do ponto aparece aqui.</p>
                  )}
                </div>
              </div>
            )}
          </Estado>
        </>
      )}
    </Painel>
  );
}
