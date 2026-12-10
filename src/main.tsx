import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PricesProvider } from './hooks/usePrices';
import { StocksProvider } from './hooks/useStocks';
import { ToastProvider } from './hooks/useToast';
import { initRemote } from './lib/remote';
import { REMOTE } from './lib/supabase';
// Self-hosted (no request to Google before first paint); only the subsets a page uses are fetched.
import '@fontsource-variable/inter';
import './styles.css';

if (REMOTE) initRemote();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      {/* basename lets the app run under a sub-path such as GitHub Pages' /chain-wallet/. */}
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <ToastProvider>
          <PricesProvider>
            <StocksProvider>
              <App />
            </StocksProvider>
          </PricesProvider>
        </ToastProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
