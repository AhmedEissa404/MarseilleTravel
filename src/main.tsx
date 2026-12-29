import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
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

const isRegisterPage = /^\/register\/?$/.test(window.location.pathname);

// Students opening /register must not download the whole operations app
// (auth, database, every section) before the Google form appears: that was
// the loader sitting on screen. The register page loads on its own, and no
// service worker is registered for it.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isRegisterPage) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

const root = createRoot(document.getElementById('root')!);
if (isRegisterPage) {
  void import('./components/RegisterView').then(({ default: RegisterView }) => {
    root.render(
      <StrictMode>
        <RegisterView />
      </StrictMode>,
    );
  });
} else {
  void import('./App.tsx').then(({ default: App }) => {
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
}
