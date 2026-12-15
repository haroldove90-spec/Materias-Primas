import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import './index.css';

declare global {
  interface Window {
    __MIAULOO_MOUNTED__?: boolean;
    __MIAULOO_SHOW_BOOT_ERROR__?: (reason?: string) => void;
    gm_authFailure?: () => void;
  }
}

// Google Maps Platform Demo Key Quota Defense (Client-Side)
(window as any).gm_authFailure = () => {
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};
const __origConsoleError = console.error.bind(console);
console.error = (...args: any[]) => {
  if (args.some((a) => typeof a === 'string' && (a.includes('OverQuotaMapError') || a.includes('QuotaExceededError')))) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
  __origConsoleError(...args);
};

// Auto-recover once if a stale lazy chunk fails to load after a new deployment
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  try {
    if (!sessionStorage.getItem('miauloo_chunk_reloaded')) {
      sessionStorage.setItem('miauloo_chunk_reloaded', '1');
      window.location.reload();
      return;
    }
  } catch {
    // ignore storage errors
  }
  window.__MIAULOO_SHOW_BOOT_ERROR__?.('Se publicó una nueva versión del sistema. Recarga la página para continuar.');
});

try {
  const rootEl = document.getElementById('root');
  if (!rootEl) {
    throw new Error('No se encontró el contenedor raíz (#root).');
  }

  createRoot(rootEl).render(
    <StrictMode>
      <ErrorBoundary scopeLabel="Root">
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );

  window.__MIAULOO_MOUNTED__ = true;
  try {
    sessionStorage.removeItem('miauloo_boot_reloaded');
    sessionStorage.removeItem('miauloo_chunk_reloaded');
  } catch {
    // ignore storage errors
  }
} catch (err: any) {
  window.__MIAULOO_SHOW_BOOT_ERROR__?.(err?.message || 'Error al inicializar la aplicación.');
}
