import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Versão GitHub: sem servidor. base './' faz o site funcionar dentro do GitHub Pages
// (https://erodriguesphb.github.io/sistema-os-deltatech/).
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5174, host: true },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    // Duas páginas: o sistema (index.html) e a página de status do cliente (status.html, bem leve)
    rollupOptions: { input: { main: resolve(__dirname, "index.html"), status: resolve(__dirname, "status.html") } },
  }
});
