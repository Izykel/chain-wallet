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
import './styles.css';

if (REMOTE) initRemote();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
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
