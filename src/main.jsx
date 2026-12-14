import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { iniciarSincronizacao } from './servidor/sincronizar';
import { iniciarLinkStatus } from './servidor/linkStatus';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Service worker: o app instalado sempre abre a versão nova do site (só no site publicado)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Sincronização com o repositório privado do GitHub (se este aparelho estiver conectado)
iniciarLinkStatus();   // publica o status trancado das OS para os links dos clientes
iniciarSincronizacao();
