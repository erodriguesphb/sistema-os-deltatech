// Link ?novo=1 (assistente de voz, "cadastrar um serviço"): abre o formulário e limpa o endereço, para não reabrir ao recarregar
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export function useAbrirNovo(abrir) {
  const { search, pathname } = useLocation(), navigate = useNavigate();
  useEffect(() => { if (new URLSearchParams(search).get('novo')) { abrir(); navigate(pathname, { replace: true }); } }, [search]);
}
