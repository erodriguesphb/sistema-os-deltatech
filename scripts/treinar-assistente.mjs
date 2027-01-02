// Treino ao vivo do assistente de voz. Passo a passo no CLAUDE.md, "Treino ao vivo do assistente".
//   npm run build  e depois  node scripts/treinar-assistente.mjs
// Serve a cópia de teste (dist) em http://localhost:4180, só neste computador, já entrando com o usuário de teste,
// abre o Chrome e anota o que ele ouviu e respondeu (só texto, sem áudio). Não vai para o site.
// O registro fica fora do projeto, que é público: pode ter nome de cliente. Apague no fim do treino.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import os from 'node:os'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const raiz = fileURLToPath(new URL('../dist', import.meta.url)), saida = path.join(os.tmpdir(), 'treino-assistente.log');
if (!fs.existsSync(path.join(raiz, 'index.html'))) { console.error('Rode antes: npm run build'); process.exit(1); }
fs.writeFileSync(saida, '');
const TIPOS = { '.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.ico':'image/x-icon','.webmanifest':'application/manifest+json','.woff2':'font/woff2' };
const SCRIPT = `<script>(()=>{const C=window.SpeechRecognition||window.webkitSpeechRecognition;const add=(k,v)=>fetch('/__treino',{method:'POST',body:JSON.stringify([k,v])}).catch(()=>{});
add('ABRIU',C?'navegador ouve':'navegador NAO ouve');if(C){const s0=C.prototype.start,vistos=new WeakSet();C.prototype.start=function(){add('LIGANDO',(document.hasFocus()?'em foco':'sem foco')+' '+document.visibilityState);if(!vistos.has(this)){vistos.add(this);this.addEventListener('start',()=>add('MIC','ligou'));this.addEventListener('end',()=>add('MIC','parou'));this.addEventListener('result',e=>{const r=e.results[e.results.length-1];if(r.isFinal)add('OUVIU',[...r].map(a=>a.transcript+' ('+Math.round(a.confidence*100)+'%)').join(' | '))});this.addEventListener('error',e=>add('ERRO',e.error))}return s0.call(this)}}
let entrou=0;const entrar=setInterval(()=>{if(location.hash!=='#/login')return;const e=document.querySelector('input[type=email]'),p=document.querySelector('input[type=password]');if(!e||!p||Date.now()-entrou<5000)return;entrou=Date.now();const set=(i,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,v);i.dispatchEvent(new Event('input',{bubbles:true}))};set(e,'admin@local');set(p,'admin');setTimeout(()=>{e.form.requestSubmit();setTimeout(()=>add('LOGIN',location.hash),2500)},200)},500);
let ult='';new MutationObserver(()=>{const p=document.querySelector('section[aria-label="Assistente de voz"]');if(!p){ult='';return}const x=p.innerText.split(/\\n+/);if(!/^(Respondendo|Assistente)/.test(x[0]))return;const y=location.hash+' '+x.slice(1).join(' / ').slice(0,300);if(y!==ult){ult=y;add('RESPONDEU',y)}}).observe(document.documentElement,{subtree:true,childList:true,characterData:true})})()</script>`;
http.createServer((q, r) => {
  if (!/^(localhost|127\.0\.0\.1):4180$/.test(q.headers.host || '')) { r.writeHead(403).end(); return; }
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (q.method === 'POST' && u === '/__treino') { let b = ''; q.on('data', d => { if (b.length < 5000) b += d; }); q.on('end', () => { try { const [k, v] = JSON.parse(b); fs.appendFileSync(saida, new Date().toLocaleTimeString('pt-BR') + ' ' + k + ' ' + v + '\n'); } catch {} r.writeHead(204).end(); }); return; }
  const f = path.join(raiz, u === '/' ? 'index.html' : u);
  if (!f.startsWith(raiz + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end(); return; }
  let c = fs.readFileSync(f); if (path.basename(f) === 'index.html') c = c.toString('utf8').replace('<head>', () => '<head>' + SCRIPT);
  r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(c);
}).listen(4180, 'localhost', () => {
  console.log('Treino em http://localhost:4180\nRegistro: ' + saida);
  if (process.platform === 'win32' && !process.argv.includes('--sem-abrir')) spawn('cmd', ['/c', 'start', '', 'chrome', '--new-window', 'http://localhost:4180/'], { stdio: 'ignore' });
}).on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'O treino já está ligado (porta 4180).' : e.message); process.exit(1); });
