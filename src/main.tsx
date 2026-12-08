import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { OFFLINE_SHELL_FAILURE } from './features/trips/OfflineNotice';

const root = document.getElementById('root');
if (!root) throw new Error('TripSplit root is missing.');
createRoot(root).render(
  <StrictMode>
    <Suspense fallback={<p role="status" className="p-4 text-sm text-muted">Loading TripSplit…</p>}>
      <App />
    </Suspense>
  </StrictMode>
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('/sw.js').catch(() => {
    window.dispatchEvent(new Event(OFFLINE_SHELL_FAILURE));
  });
}
