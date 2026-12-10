import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Opens the connection to Supabase while the app script is still downloading. */
function preconnectSupabase(url: string | undefined): Plugin {
  return {
    name: 'preconnect-supabase',
    transformIndexHtml: () => (url ? [{ tag: 'link', attrs: { rel: 'preconnect', href: new URL(url).origin, crossorigin: '' }, injectTo: 'head-prepend' }] : []),
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), preconnectSupabase(loadEnv(mode, process.cwd()).VITE_SUPABASE_URL)],
  // '/' for a domain root (Hostinger, chainwallet.online); '/chain-wallet/' for GitHub Pages (set by the deploy workflow).
  base: process.env.BASE_PATH || '/',
  server: { port: 5173 },
}));
