import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {reloadOnceForChunkError} from './utils/chunkError';

// A dynamic import whose chunk vanished in a newer deploy (a lazy section,
// the Excel library, a chart) fires this before it rejects. Reloading once
// fetches the new index and the right file names — the same fix as a manual
// reload, without the white screen. If the guard refuses (already reloaded
// moments ago), the error propagates to the page error boundary / caller
// instead of looping.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadOnceForChunkError()) {
    event.preventDefault();
  }
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
