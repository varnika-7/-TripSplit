import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={<p role="status" className="p-4 text-sm text-muted">Loading TripSplit…</p>}>
      <App />
    </Suspense>
  </StrictMode>
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {
    window.dispatchEvent(new Event('tripsplit-offline-shell-unavailable'));
  });
}
