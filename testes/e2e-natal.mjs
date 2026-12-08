// Testa: 🎄 tema de Natal (só visual): enfeites nas 3 telas, fotos/logo intactos, fluxo do pedido igual.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SITE = 'http://127.0.0.1:5500';
const FB = path.join(DIR, 'node_modules/firebase');
const V = 'v=51';
const shots = path.join(DIR, 'shots-natal');
fs.mkdirSync(shots, { recursive: true });
let ok = 0, falhas = 0;
const check = (c, m) => { if (c) { ok++; console.log('  ✔', m); } else { falhas++; console.log('  ✘', m); } };

const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'dono@teste.com', password: 'senha123', returnSecureToken: true }),
});
const { localId } = await r.json();
fs.writeFileSync(path.join(DIR, 'regras-teste.rules'),
  fs.readFileSync(path.join(DIR, '..', 'firestore.rules'), 'utf8').replace(/request\.auth\.uid == '[^']+'/, `request.auth.uid == '${localId}'`));
await new Promise((s) => setTimeout(s, 2500));

const browser = await chromium.launch();
async function ctxNovo(opts) {
  const ctx = await browser.newContext(opts);
  await ctx.route('https://www.gstatic.com/firebasejs/10.12.2/*', (route) =>
    route.fulfill({ path: path.join(FB, new URL(route.request().url()).pathname.split('/').pop()), contentType: 'text/javascript' }));
  await ctx.route('**/js/firebase-config.js*', (route) => route.fulfill({ path: path.join(DIR, 'config-teste.js'), contentType: 'text/javascript' }));
  return ctx;
}
const erros = [];
const escolherSache = async (pg) => { const b = await pg.$('#mp-saches [data-sache="nenhum"]'); if (b && !(await pg.$('#mp-saches .sel'))) await b.click(); };   // 🧴 obrigatório desde a v51
const vigiar = (pg, n) => pg.on('pageerror', (e) => erros.push(`[${n}] ${e.message}`));
const toastTem = (pg, t) => pg.waitForFunction((t) => document.getElementById('toast').textContent.includes(t), t, { timeout: 8000 });

const ctxA = await ctxNovo({ ...devices['iPhone 13'] });
const adm = await ctxA.newPage(); vigiar(adm, 'admin');
adm.on('dialog', (d) => d.accept());
await adm.goto(`${SITE}/admin.html`);
await adm.fill('#login-email', 'dono@teste.com');
await adm.fill('#login-senha', 'senha123');
await adm.click('#login-btn');
await adm.waitForSelector('#painel:not([hidden])');
await adm.click('[data-view="config"]');
await adm.click('.avancado summary');
await adm.click('#btn-seed');
await toastTem(adm, 'exemplo cadastrado');
await adm.waitForTimeout(500);
await adm.fill('[name="whatsapp"]', '(71) 98888-7777');
for (const d of await adm.$$('.horario-linha')) {
  await (await d.$('[data-h="aberto"]')).check();
  await (await d.$('[data-h="abre"]')).fill('00:00');
  await (await d.$('[data-h="fecha"]')).fill('23:59');
}
await adm.click('#cfg-salvar');
await toastTem(adm, 'salvos');


const fotoTeste = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#c84"/><circle cx="100" cy="100" r="70" fill="#e94"/></svg>').toString('base64');
await adm.evaluate(async ({ V, foto }) => {
  const m = await import(`/js/firebase-config.js?${V}`);
  await m.setDoc(m.doc(m.db, 'config', 'loja'), { logoUrl: foto, nome: 'Pizzaria Teste' }, { merge: true });
  await m.updateDoc(m.doc(m.db, 'produtos', 'pizza-grande'), { fotoUrl: foto });
}, { V, foto: fotoTeste });

for (const tema of ['light', 'dark']) {
  console.log(`\n== tema ${tema === 'light' ? 'claro' : 'escuro'} ==`);
  const ctxC = await ctxNovo({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: tema });
  let url = null;
  await ctxC.route('https://api.whatsapp.com/**', (route) => { url = route.request().url(); route.fulfill({ body: 'ok', contentType: 'text/html' }); });
  const cli = await ctxC.newPage(); vigiar(cli, `cliente-${tema}`);
  await cli.goto(`${SITE}/index.html`);
  await cli.waitForSelector('#tela-boasvindas:not([hidden])');
  await cli.waitForFunction(() => document.querySelector('#bv-logo img'));
  await cli.waitForTimeout(800);
  check(await cli.evaluate(() => document.documentElement.classList.contains('natal')), 'classe "natal" no <html>');
  const bv = await cli.evaluate(() => ({
    selo: document.querySelector('.natal-selo')?.textContent, msg: document.querySelector('#tela-boasvindas .bv-msg').textContent,
    rodape: document.querySelector('.natal-rodape')?.textContent, luzes: document.querySelectorAll('#tela-boasvindas > .natal-luzes').length,
    gorro: getComputedStyle(document.querySelector('#bv-logo'), '::before').backgroundImage.includes('svg'),
    btn: getComputedStyle(document.querySelector('#id-btn')).backgroundImage, neve: !!document.getElementById('natal-neve'),
    fonte: getComputedStyle(document.querySelector('#bv-nome-loja')).fontFamily,
  }));
  check(bv.selo === '🎄 Feliz Natal e Boas Festas!' && bv.msg.startsWith('Ho ho ho! Olá!') && bv.rodape.includes('Pizzas especiais de Natal') && bv.luzes === 1, 'boas-vindas: selo, "Ho ho ho!", rodapé e pisca-pisca');
  check(bv.gorro && bv.btn.includes('repeating-linear-gradient') && bv.neve && bv.fonte.startsWith('Lora'), 'gorro no logo, botão listrado (bengala), neve e título em Lora');
  const logo1 = await cli.evaluate(() => { const i = document.querySelector('#bv-logo img'); return { src: i.src.slice(0, 40), f: getComputedStyle(i).filter, o: getComputedStyle(i).opacity }; });
  check(logo1.src.startsWith('data:image/svg+xml;base64') && logo1.f === 'none' && logo1.o === '1', 'logo original, sem filtro');
  // pisca-pisca e neve não bloqueiam toques
  check(await cli.evaluate(() => ['.natal-luzes', '#natal-neve'].every((s) => getComputedStyle(document.querySelector(s)).pointerEvents === 'none')), 'pisca-pisca e neve não recebem toques (pointer-events: none)');
  await cli.screenshot({ path: `${shots}/${tema}-1-boas-vindas.png` });
  await cli.fill('#id-tel', tema === 'light' ? '71999998888' : '71999997777');
  check(await cli.evaluate(() => getComputedStyle(document.querySelector('#id-tel')).borderColor) === 'rgb(245, 197, 66)', 'campo em foco com borda dourada');
  await cli.fill('#id-nome', 'Maria Souza');
  await cli.click('#id-btn');
  await cli.waitForSelector('.produto');
  await cli.waitForTimeout(800);
  const cd = await cli.evaluate(() => ({
    capa: document.querySelector('.natal-capa-txt')?.textContent, arvore: !!document.querySelector('.topo-capa .natal-arvore'),
    luzes: document.querySelectorAll('.topo-capa > .natal-luzes').length, dest: document.querySelector('#destaques h2').textContent,
    faixa: document.querySelectorAll('#carrossel .natal-faixa').length, primeira: !!document.querySelector('#carrossel .destaque:first-child .natal-faixa'),
    ics: [...document.querySelectorAll('nav.abas .ic')].map((x) => x.textContent).join(' '),
    aba: getComputedStyle(document.querySelector('nav.abas')).borderTopColor,
    cat: getComputedStyle(document.querySelector('#cats button.ativa') || document.body).backgroundImage,
    foto: (() => { const i = document.querySelector('#carrossel .destaque img'); return i ? [getComputedStyle(i).filter, getComputedStyle(i).opacity, i.src.slice(0, 26)] : null; })(),
    logo: getComputedStyle(document.querySelector('#logo'), '::before').backgroundImage.includes('svg'),
  }));
  check(cd.capa === 'Feliz Natal! 🎄Sua ceia com sabor de pizza' && cd.arvore && cd.luzes === 1, 'banner: "Feliz Natal! 🎄 / Sua ceia com sabor de pizza", árvore e pisca-pisca');
  check(cd.dest === '⭐ Destaques de Natal' && cd.faixa === 1 && cd.primeira, '"⭐ Destaques de Natal" e faixa "Especial de Natal" só no 1º card');
  check(cd.ics === '🎄 🎁' && cd.aba === 'rgb(245, 197, 66)' && cd.logo, 'menu: 🎄 Início / 🎁 Pedidos, borda dourada; gorro no logo');
  if (!cd.foto) console.log('CARROSSEL', await cli.evaluate(() => document.querySelector('#carrossel').innerHTML.slice(0, 600)));
  check(cd.foto && cd.foto[0] === 'none' && cd.foto[1] === '1' && cd.foto[2].startsWith('data:image/svg+xml;base64'), `foto do produto original, sem filtro (${cd.foto})`);
  check(!cd.cat || cd.cat.includes('repeating-linear-gradient') || cd.cat === 'none', `aba ativa listrada (${cd.cat.slice(0, 30)})`);
  await cli.screenshot({ path: `${shots}/${tema}-2-cardapio.png` });
  await cli.evaluate(() => window.scrollTo(0, 600));
  await cli.waitForTimeout(300);
  await cli.screenshot({ path: `${shots}/${tema}-2b-cardapio-sabores.png` });
  // re-render do cardápio (busca) não duplica nada
  await cli.fill('#busca', 'refri');
  await cli.waitForTimeout(300);
  await cli.fill('#busca', '');
  await cli.waitForTimeout(500);
  check(await cli.evaluate(() => document.querySelectorAll('.natal-faixa').length === 1 && document.querySelector('#destaques h2').textContent === '⭐ Destaques de Natal' && document.querySelectorAll('.natal-capa-txt').length === 1), 'depois de redesenhar o cardápio: nada duplicado');
  // fluxo do pedido
  await cli.click('#cardapio [data-produto="pizza-grande"]');
  await cli.click('[data-sabor="calabresa"]');
  await cli.click('[data-beb="refri-2l"][data-d="1"]');
  await escolherSache(cli); await cli.click('#mp-fin');
  await cli.waitForSelector('#tela-carrinho:not([hidden])');
  await cli.locator('#tela-carrinho label', { hasText: 'Retirar no local' }).click();
  await cli.locator('#pagamentos label', { hasText: 'Pix' }).click();
  await cli.waitForTimeout(400);
  const ca = await cli.evaluate(() => ({
    tit: getComputedStyle(document.querySelector('#tela-carrinho .tela-topo h2'), '::after').content, h2: document.querySelector('#tela-carrinho .tela-topo h2').textContent,
    aviso: document.querySelector('.natal-aviso')?.textContent, luzes: document.querySelectorAll('#tela-carrinho .tela-topo > .natal-luzes').length,
    sel: getComputedStyle(document.querySelector('#pagamentos label:has(input:checked)')).borderColor,
    btn: [getComputedStyle(document.querySelector('#btn-finalizar')).borderColor, getComputedStyle(document.querySelector('#btn-finalizar'), '::before').content, getComputedStyle(document.querySelector('#btn-finalizar')).backgroundColor, document.querySelector('#btn-finalizar').textContent],
    voltar: (() => { const b = document.querySelector('#tela-carrinho .tela-topo [data-fechar]').getBoundingClientRect(); return document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('[data-fechar]') != null; })(),
  }));
  check(ca.tit === '" 🎅"' && ca.h2 === 'Seu pedido' && ca.luzes === 1, 'título "Seu pedido 🎅" (o texto original não muda) e pisca-pisca no topo');
  check(ca.aviso.includes('Falta pouco para a sua ceia!') && ca.aviso.includes('finalize no WhatsApp'), 'aviso verde "🎁 Falta pouco para a sua ceia!"');
  check(ca.sel === 'rgb(245, 197, 66)', 'opção escolhida com borda dourada');
  check(ca.btn[0] === 'rgb(245, 197, 66)' && ca.btn[1] === '"🎄 "' && ['rgb(31, 168, 85)', 'rgb(37, 192, 98)'].includes(ca.btn[2]) && ca.btn[3] === 'Finalizar pedido no WhatsApp', 'botão continua verde, borda dourada e 🎄 (texto original intacto)');
  check(ca.voltar, 'botão ← Voltar continua tocável (o pisca-pisca não cobre)');
  await cli.screenshot({ path: `${shots}/${tema}-3-carrinho.png` });
  await cli.click('#btn-finalizar');
  await cli.waitForTimeout(2500);
  const msg = url ? decodeURIComponent(url.split('text=')[1]) : '';
  check(msg.includes('Código do seu pedido') && msg.includes('Calabresa') && !/Natal|🎄|🎅|Ho ho/.test(msg), 'pedido enviado: mensagem do WhatsApp igual à de sempre (sem enfeite)');
  await ctxC.close();
}
// sem a classe (tema desligado): nada de Natal
const ctxS = await ctxNovo({ viewport: { width: 390, height: 844 } });
await ctxS.route('**/js/natal.js*', (r) => r.fulfill({ body: '', contentType: 'text/javascript' }));
const sem = await ctxS.newPage(); vigiar(sem, 'sem-natal');
await sem.goto(`${SITE}/index.html`);
await sem.waitForSelector('#tela-boasvindas:not([hidden])');
await sem.waitForTimeout(600);
check(await sem.evaluate(() => !document.querySelector('.natal-luzes, .natal-selo, #natal-neve') && getComputedStyle(document.querySelector('#id-btn')).backgroundImage === 'none'), 'sem o natal.js: site volta ao visual normal');

check(!erros.length, `sem erros de JavaScript ${erros.join(' | ')}`);
console.log(`\nRESULTADO: ${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);
