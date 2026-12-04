import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { PaginaAgenteV2 } from './lab/PaginaAgenteV2';
import './styles/tokens.css';
import './styles/app.css';

// #/agente-v2 abre a página da Aula 03; qualquer outro endereço abre o chat.
function Raiz() {
  const [lab, setLab] = useState(() => window.location.hash.startsWith('#/agente-v2'));
  useEffect(() => {
    const ouvir = () => setLab(window.location.hash.startsWith('#/agente-v2'));
    window.addEventListener('hashchange', ouvir);
    return () => window.removeEventListener('hashchange', ouvir);
  }, []);
  return lab ? <PaginaAgenteV2 /> : <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Raiz />
  </StrictMode>,
);
