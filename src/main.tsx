import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

const pathname = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '/';
const isPresentationReceiver =
  typeof navigator !== 'undefined' &&
  Boolean((navigator as unknown as { presentation?: { receiver?: unknown } }).presentation?.receiver);
const isDisplayRoute =
  isPresentationReceiver || pathname.startsWith('/display') || pathname.startsWith('/tv');

async function bootstrap() {
  const rootEl = document.getElementById('root')!;
  const root = createRoot(rootEl);

  if (isDisplayRoute) {
    // Ultra-lightweight TV & Chromecast receiver boot:
    // Skip PWA auto-reload registration and heavy editor/auth modules so Cast 1-UA never crashes or reloads.
    const { PublicDisplayView } = await import('./modules/PublicDisplayView.tsx');
    root.render(
      <ErrorBoundary>
        <PublicDisplayView
          onExit={
            isPresentationReceiver
              ? undefined
              : () => {
                  window.location.href = '/';
                }
          }
        />
      </ErrorBoundary>
    );
    return;
  }

  registerSW({ immediate: false });
  const { default: App } = await import('./App.tsx');
  root.render(
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  );
}

bootstrap();
