import '@fontsource-variable/dm-sans';
import '@fontsource-variable/inter';
import '@fontsource-variable/sora';
import '@fontsource-variable/source-serif-4';
import '@fontsource-variable/caveat';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles/tokens.css';
import './styles/global.css';
import './styles/app.css';
import './styles/studio.css';
import './styles/workspace.css';
import './styles/gallery.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { loadTextFonts } from './domain/textLayout';

loadTextFonts();

if (typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)) {
  document.documentElement.dataset.platform = 'android';
}

try {
  const stored = localStorage.getItem('drawizz-theme') ?? localStorage.getItem('draviz-theme');
  if (stored === 'light' || stored === 'dark') {
    document.documentElement.dataset.theme = stored;
  } else if (window.matchMedia('(prefers-color-scheme: light)').matches) {
    document.documentElement.dataset.theme = 'light';
  }
} catch {
  /* Theme preference is optional. */
}

const container = document.getElementById('root');
if (!container) {
  throw new Error('Drawizz root element is missing.');
}

createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
