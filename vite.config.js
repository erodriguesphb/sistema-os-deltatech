import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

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
  }
});
