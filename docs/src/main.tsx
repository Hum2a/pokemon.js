import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './index.css';

// After a redeploy, old lazy chunks disappear; reload once to pick up the new build.
window.addEventListener('vite:preloadError', () => {
  if (!sessionStorage.getItem('reloaded-after-deploy')) {
    sessionStorage.setItem('reloaded-after-deploy', '1');
    location.reload();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
