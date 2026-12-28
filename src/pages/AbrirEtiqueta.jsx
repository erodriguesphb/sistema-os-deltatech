// Chegada do QR Code da etiqueta (#/etiqueta/OS-2026-0001): acha a OS pelo número e abre.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../utils/api';

export default function AbrirEtiqueta() {
  const { numero } = useParams();
  const navigate = useNavigate();
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    let ativo = true;
    async function procurar() {
      try {
        const { data } = await api.get(`/ordens?busca=${encodeURIComponent(numero)}`);
        if (!ativo) return;
        const os = data.find(o => o.numero === numero);
        if (os) navigate(`/ordens/${os.id}`, { replace: true });
        else setAviso(`A ${numero} ainda não está neste aparelho. Se ela é nova, vai abrir sozinha assim que os dados chegarem.`);
      } catch {
        if (ativo) setAviso(`Não foi possível procurar a ${numero}. Leia o QR Code de novo.`);
      }
    }
    procurar();
    // OS criada há pouco em outro aparelho: abre quando a sincronização trouxer
    window.addEventListener('dados-sincronizados', procurar);
    return () => { ativo = false; window.removeEventListener('dados-sincronizados', procurar); };
  }, [numero, navigate]);

  return (
    <div className="max-w-md mx-auto mt-10 text-center text-slate-600 px-4">
      <p>{aviso || `Abrindo a ${numero}…`}</p>
      {aviso && <Link to="/ordens" className="inline-block mt-4 text-blue-700 underline">Ver todas as OS</Link>}
    </div>
  );
}
