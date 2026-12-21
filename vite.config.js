import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Versão GitHub: sem servidor. base './' faz o site funcionar dentro do GitHub Pages
// (https://erodriguesphb.github.io/sistema-os-deltatech/).
// Versão deste build: o site publica versao.json com ela, e o aviso "Nova versão do sistema"
// compara com a versão que está aberta no aparelho (src/components/AvisoVersaoNova.jsx).
const VERSAO = `${(process.env.GITHUB_SHA || 'local').slice(0, 7)}-${Date.now()}`;
const versaoJson = {
  name: 'versao-json', apply: 'build',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'versao.json', source: JSON.stringify({ versao: VERSAO, publicado_em: new Date().toISOString() }) }); },
};

export default defineConfig(({ command }) => ({
  base: './',
  plugins: [react(), versaoJson],
  define: { __VERSAO__: JSON.stringify(command === 'build' ? VERSAO : 'dev') },
  server: { port: 5174, host: true },
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 2000,
    // Duas páginas: o sistema (index.html) e a página de status do cliente (status.html, bem leve)
    rollupOptions: { input: { main: resolve(__dirname, "index.html"), status: resolve(__dirname, "status.html") } },
  }
}));
