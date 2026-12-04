import { defineConfig } from 'vite';

export default defineConfig({
  // The wallets kit's deps (wallet-connect, HOT) reference Node's `global`; without this the connect flow breaks.
  define: { global: 'globalThis' },
});
