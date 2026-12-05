import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { applyTheme } from './lib/theme';
import { loadServerLedger } from './lib/loadLedger';
import './styles.css';

// Apply the saved theme before the first render so charts read the right CSS variables.
try {
  const saved = localStorage.getItem('hodlmeister:theme');
  if (saved === 'light' || saved === 'dark') applyTheme(saved);
} catch {
  /* storage blocked - follow the OS theme */
}

// A deployed build may find the real ledger next to it (data/*.sql); load it before anything renders.
loadServerLedger().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
