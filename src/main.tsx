import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
    updateSWFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        window.dispatchEvent(
          new CustomEvent('abms:sw-update-available', {
            detail: { apply: updateSWFn },
          })
        );
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        setInterval(() => {
          if (navigator.onLine) {
            void registration.update();
          }
        }, 60 * 1000);
      },
    });
  } else {
    void navigator.serviceWorker
      .getRegistrations()
      .then((regs) =>
        Promise.all(
          regs.map((reg) => {
            const url =
              reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
            if (url.includes('dev-sw')) {
              return reg.unregister();
            }
            return undefined;
          })
        )
      )
      .catch(() => undefined);
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
