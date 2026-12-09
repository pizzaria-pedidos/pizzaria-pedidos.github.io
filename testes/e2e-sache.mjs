// Testa: 🧴 sachês (maionese / ketchup) obrigatórios na pizza: tela, carrinho, mensagem, pedido e painel.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SITE = 'http://127.0.0.1:5500';
const FB = path.join(DIR, 'node_modules/firebase');
const V = 'v=52';
const shots = path.join(DIR, 'shots-sache');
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
  await ctx.route('https://fonts.googleapis.com/**', (r) => r.fulfill({ body: '', contentType: 'text/css' }));
  await ctx.route('https://fonts.gstatic.com/**', (r) => r.abort());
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

const br = (t) => String(t || '').replace(/ /g, ' ').replace(/\s+/g, ' ');
const pedidos = () => adm.evaluate(async (V) => {
  const m = await import(`/js/firebase-config.js?${V}`);
  return (await m.getDocs(m.collection(m.db, 'pedidos'))).docs.map((d) => ({ id: d.id, ...d.data() }));
}, V);

console.log('\n1) Tela da pizza: 🧴 Sachês, obrigatório, depois da bebida');
const ctxC = await ctxNovo({ ...devices['iPhone 13'] });
let url = null;
await ctxC.route('https://api.whatsapp.com/**', (route) => { url = route.request().url(); route.fulfill({ body: 'ok', contentType: 'text/html' }); });
const cli = await ctxC.newPage(); vigiar(cli, 'cliente');
await cli.goto(`${SITE}/index.html`);
await cli.fill('#id-tel', '71999998888');
await cli.fill('#id-nome', 'Maria Souza');
await cli.click('#id-btn');
await cli.waitForSelector('.produto');
await cli.click('#cardapio [data-produto="pizza-grande"]');
await cli.waitForSelector('#mp-saches [data-sache]');
const ordem = await cli.evaluate(() => [...document.querySelectorAll('#mp-sheet .grupo h3')].map((h) => h.textContent.trim()));
check(ordem.indexOf('🧴 Sachês') === ordem.indexOf('🥤 Bebida') + 1, `seções: ${ordem.join(' → ')}`);
const ops = await cli.$$eval('#mp-saches [data-sache]', (b) => b.map((x) => x.textContent.trim()));
check(ops.join(' | ') === '🚫 Sem sachê | Só maionese | Só ketchup | Maionese e ketchup', `opções: ${ops.join(' | ')}`);
check((await cli.textContent('#mp-grupo-sache')).includes('Obrigatório'), 'marcado como "Obrigatório · escolha 1"');
await cli.click('[data-sabor="calabresa"]');
check(await cli.isDisabled('#mp-add') && await cli.isDisabled('#mp-fin') && (await cli.textContent('#mp-add')) === '🧴 Escolha o sachê', 'escolheu o sabor mas não o sachê: não deixa adicionar ("🧴 Escolha o sachê")');
check(await cli.evaluate(() => document.getElementById('mp-grupo-sache').classList.contains('falta')), 'a seção dos sachês fica destacada');
await cli.locator('#mp-grupo-sache').scrollIntoViewIfNeeded();
await cli.screenshot({ path: `${shots}/01-tela-pizza.png` });
await cli.click('#mp-saches [data-sache="ambos"]');
check(!(await cli.isDisabled('#mp-add')) && (await cli.textContent('#mp-add')).startsWith('Adicionar ·'), 'escolheu "Maionese e ketchup": libera o Adicionar');
await cli.click('#mp-add');
await cli.waitForSelector('#modal-produto', { state: 'hidden' });

console.log('\n2) Carrinho: mostra e deixa trocar o sachê');
await cli.click('#barra-carrinho');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
check(await cli.textContent('.ic-sache .chip.on') === 'Maionese e ketchup', 'item da pizza mostra o sachê escolhido');
await cli.click('.ic-sache [data-ic-sache="ketchup"]');
check(await cli.textContent('.ic-sache .chip.on') === 'Só ketchup', 'trocou no carrinho para "Só ketchup"');
await cli.screenshot({ path: `${shots}/02-carrinho.png` });
await cli.locator('#tela-carrinho label', { hasText: 'Retirar no local' }).click();
await cli.locator('#pagamentos label', { hasText: 'Pix' }).click();
await cli.click('#btn-finalizar');
await cli.waitForTimeout(2500);
const msg = url ? br(decodeURIComponent(url.split('text=')[1])) : '';
check(msg.includes('• 🧴 Sachê: só ketchup'), 'mensagem do WhatsApp: "• 🧴 Sachê: só ketchup"');
let ps = await pedidos();
check(ps.length === 1 && ps[0].itens[0].sache === 'ketchup', 'gravado no pedido: sache = ketchup');

console.log('\n3) Painel: sachê de cada pizza');
await adm.click('[data-view="pedidos"]');
await adm.waitForSelector('.pedido-card mark.sache');
check(br(await adm.textContent('.pedido-card mark.sache')) === '🧴 Sachê: só ketchup', 'card: "🧴 Sachê: só ketchup"');
await adm.locator('.pedido-card').first().screenshot({ path: `${shots}/03-painel.png` });

console.log('\n4) Pizza "Sem sachê" e pedir de novo');
await cli.goto(`${SITE}/index.html`);
await cli.waitForSelector('.produto');
await cli.click('#cardapio [data-produto="pizza-grande"]');
await cli.click('[data-sabor="mussarela"]');
await cli.click('#mp-saches [data-sache="nenhum"]');
await cli.click('#mp-fin');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
await cli.locator('#pagamentos label', { hasText: 'Pix' }).click();
await cli.click('#btn-finalizar');
await cli.waitForTimeout(2500);
ps = await pedidos();
check(ps.some((p) => p.itens[0].sache === 'nenhum'), 'pizza "Sem sachê" gravada como nenhum');
await adm.waitForFunction(() => [...document.querySelectorAll('.pedido-card mark.sache')].some((m) => m.textContent.includes('Sem sachê')));
check(true, 'painel mostra "🧴 Sem sachê"');

console.log('\n5) Carrinho antigo (sem sachê): pede para escolher antes de finalizar');
await cli.goto(`${SITE}/index.html`);
await cli.waitForSelector('.produto');
await cli.evaluate(() => {
  const c = JSON.parse(localStorage.getItem('pz_carrinho') || '[]');
  c.push({ uid: 'velho1', produtoId: 'pizza-grande', sabores: [{ id: 'calabresa' }], borda: null, adicionais: [], obs: '', qtd: 1 });
  localStorage.setItem('pz_carrinho', JSON.stringify(c));
});
await cli.reload();
await cli.waitForSelector('#barra-carrinho:not([hidden])');
await cli.click('#barra-carrinho');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
await cli.locator('#pagamentos label', { hasText: 'Pix' }).click();
check(await cli.isDisabled('#btn-finalizar') && (await cli.textContent('#btn-finalizar')) === '🧴 Escolha o sachê da pizza', 'pizza sem sachê no carrinho: "🧴 Escolha o sachê da pizza" (não finaliza)');
await cli.click('.ic-sache.falta [data-ic-sache="maionese"]');
check(!(await cli.isDisabled('#btn-finalizar')), 'escolheu no carrinho: libera o Finalizar');

check(!erros.length, `sem erros de JavaScript ${erros.join(' | ')}`);
console.log(`\nRESULTADO: ${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);
