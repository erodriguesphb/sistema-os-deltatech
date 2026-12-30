// Aviso de equipamento pronto (OS Finalizada). Depois de avisar, a OS volta a chamar atenção
// se passarem estes dias de loja aberta sem o cliente retirar.
export const DIAS_LEMBRAR = 3;

const moeda = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// 'avisar' (ninguém avisou), 'avisado' (esperando retirada) ou 'lembrar' (avisado há DIAS_LEMBRAR dias ou mais)
export const situacaoDoAviso = (avisadoEm, diasAviso) => !avisadoEm ? 'avisar' : diasAviso >= DIAS_LEMBRAR ? 'lembrar' : 'avisado';

// Mensagem do WhatsApp. O horário é o mesmo de HORARIO, em servidor/previsao.js: mudou lá, mude aqui.
export function textoProntoWhatsApp(os, empresa = {}, link = '') {
  const primeiro = String(os.cliente_nome || '').trim().split(' ')[0];
  const equip = [os.equip_tipo, os.equip_marca, os.equip_modelo].filter(Boolean).join(' ');
  const loja = empresa?.nome_fantasia || empresa?.razao_social || 'DELTATECHPHB';
  const lembrar = os.situacao === 'lembrar';
  const L = [`Olá${primeiro ? `, ${primeiro}` : ''}! Aqui é da *${loja}*.`, ''];
  L.push(`${lembrar ? 'Passando para lembrar: seu' : 'Seu'} equipamento${equip ? ` (${equip})` : ''} da ${os.numero} ${lembrar ? 'continua' : 'está'} *pronto para retirada*.`, '');
  if (Number(os.valor_total) > 0) L.push(`Valor: *${moeda(os.valor_total)}*`);
  L.push('Horário: segunda a sexta, das 8:30 às 12:00 e das 14:00 às 18:00; sábado, das 9:30 às 14:30.');
  if (empresa?.endereco) L.push(`Endereço: ${empresa.endereco}`);
  L.push('Se puder, traga o comprovante de entrada.');
  if (link) L.push('', 'Acompanhe sua OS:', link);
  return L.join('\n');
}
