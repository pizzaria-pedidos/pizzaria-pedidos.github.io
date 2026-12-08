// Testa: 💳 taxa do cartão (Ajustes → carrinho → mensagem → painel → Balanço).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SITE = 'http://127.0.0.1:5500';
const FB = path.join(DIR, 'node_modules/firebase');
const V = 'v=51';
const shots = path.join(DIR, 'shots-cartao');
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

const br = (t) => String(t || '').replace(/ /g, ' ').replace(/\s+/g, ' ').replace(/([a-z])R\$/g, '$1 R$');
const pedidos = () => adm.evaluate(async (V) => {
  const m = await import(`/js/firebase-config.js?${V}`);
  return (await m.getDocs(m.collection(m.db, 'pedidos'))).docs.map((d) => ({ id: d.id, ...d.data() }));
}, V);

console.log('\n1) Ajustes: campo "💳 Taxa do cartão"');
await adm.click('[data-view="config"]');
check(await adm.isVisible('#form-config [name="taxaCartao"]'), 'campo "💳 Taxa do cartão (R$)" em Entrega e pagamento');
await adm.fill('#form-config [name="taxaCartao"]', '1,00');
await adm.click('#cfg-salvar');
await toastTem(adm, 'salvos');
const L = await adm.evaluate(async (V) => {
  const m = await import(`/js/firebase-config.js?${V}`);
  return (await m.getDoc(m.doc(m.db, 'config', 'loja'))).data();
}, V);
check(L.taxaCartao === 1, `salvo: taxaCartao = ${L.taxaCartao}`);

console.log('\n2) Cliente: pizza + guaraná, escolhe cartão');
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
await cli.click('[data-sabor="calabresa"]');
await cli.click('[data-beb="refri-2l"][data-d="1"]');
await escolherSache(cli); await cli.click('#mp-fin');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
await cli.locator('#tela-carrinho label', { hasText: 'Retirar no local' }).click();
const sem = br(await cli.textContent('#resumo'));
const subtotal = Number((sem.match(/Subtotal R\$ ([\d.,]+)/) || [])[1].replace('.', '').replace(',', '.'));
await cli.locator('#pagamentos label', { hasText: 'Pix' }).click();
check(!(await cli.isVisible('#info-cartao')) && !br(await cli.textContent('#resumo')).includes('Taxa do cartão'), 'no Pix: sem taxa do cartão');
await cli.locator('#pagamentos label', { hasText: 'Cartão' }).click();
const fmt = (v) => v.toFixed(2).replace('.', ',');
check(await cli.isVisible('#info-cartao') && (await cli.textContent('#info-cartao')) === 'Obs.: pagamentos no cartão têm taxa de R$ 1,00.', `aviso: "${await cli.textContent('#info-cartao')}"`);
const res = br(await cli.textContent('#resumo'));
check(res.includes('Taxa do cartão R$ 1,00') && res.includes(`Total R$ ${fmt(subtotal + 1)}`), `carrinho: subtotal R$ ${fmt(subtotal)} + taxa do cartão R$ 1,00 = R$ ${fmt(subtotal + 1)}`);
await cli.locator('#info-cartao').scrollIntoViewIfNeeded();
await cli.screenshot({ path: `${shots}/01-carrinho-cartao.png` });
await cli.click('#btn-finalizar');
await cli.waitForTimeout(2500);
const msg = url ? br(decodeURIComponent(url.split('text=')[1])) : '';
check(msg.includes('Taxa do cartão: R$ 1,00') && msg.includes(`*TOTAL: R$ ${fmt(subtotal + 1)}*`), 'mensagem do WhatsApp: "Taxa do cartão: R$ 1,00" e o total com a taxa');
let ps = await pedidos();
check(ps.length === 1 && ps[0].pagamento === 'cartao' && Math.abs(ps[0].total - (ps[0].subtotal + 1)) < 0.001 && ps[0].subtotal === subtotal, 'pedido gravado: total = subtotal + R$ 1,00 (sem mudar as regras do banco)');

console.log('\n3) Painel: mostra a taxa do cartão');
await adm.click('[data-view="pedidos"]');
await adm.waitForSelector('.pedido-card');
const card = br(await adm.textContent('.pedido-card'));
check(card.includes('Cartão (taxa do cartão R$ 1,00)') && card.includes('(cartão R$ 1,00)') && card.includes(`R$ ${fmt(subtotal + 1)}`), 'card: "💳 Cartão (taxa do cartão R$ 1,00)" e Total com a taxa');
check(br(await adm.textContent('#stats')).includes(`Faturamento R$ ${fmt(subtotal + 1)}`), 'faturamento do dia inclui a taxa');
await adm.screenshot({ path: `${shots}/02-painel.png`, fullPage: true });

console.log('\n4) Editar o pedido não perde a taxa do cartão');
const c1 = adm.locator('.pedido-card').first();
await c1.locator('.pc-mais summary').click();
await c1.locator('[data-editar]').click();
await adm.waitForSelector('#ed-itens .ed-item');
await adm.selectOption('[data-ed="borda"]', 'catupiry');
await adm.click('#ed-ok');
await toastTem(adm, 'editado');
await adm.waitForTimeout(1000);
ps = await pedidos();
check(Math.abs(ps[0].total - (subtotal + 8 + 1)) < 0.001, `editado com borda: total ${ps[0].total} (= produtos + borda + R$ 1,00 do cartão)`);

console.log('\n5) Pedido no Pix não tem taxa');
await cli.goto(`${SITE}/index.html`);
await cli.waitForSelector('.produto');
await cli.click('#cardapio [data-produto="refri-lata"]');
await escolherSache(cli); await cli.click('#mp-fin');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
await cli.locator('#pagamentos label', { hasText: 'Pix' }).click();
await cli.click('#btn-finalizar');
await cli.waitForTimeout(2500);
ps = await pedidos();
const px = ps.find((p) => p.pagamento === 'pix');
check(px && px.total === px.subtotal, 'Pix: total = subtotal');

console.log('\n6) Taxa 0 = sem aviso');
await adm.click('[data-view="config"]');
await adm.fill('#form-config [name="taxaCartao"]', '');
await adm.click('#cfg-salvar');
await toastTem(adm, 'salvos');
await cli.goto(`${SITE}/index.html`);
await cli.waitForSelector('.produto');
await cli.click('#cardapio [data-produto="refri-lata"]');
await escolherSache(cli); await cli.click('#mp-fin');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
await cli.locator('#pagamentos label', { hasText: 'Cartão' }).click();
check(!(await cli.isVisible('#info-cartao')) && !br(await cli.textContent('#resumo')).includes('Taxa do cartão'), 'taxa vazia: cartão sem taxa e sem aviso');

console.log('\n7) 🪙 Troco calculado sozinho (dinheiro)');
// carrinho: refri lata (R$ 6,00) + pizza com calabresa
await cli.click('#tela-carrinho .tela-topo [data-fechar]');
await cli.click('#cardapio [data-produto="pizza-grande"]');
await cli.click('[data-sabor="calabresa"]');
await escolherSache(cli); await cli.click('#mp-fin');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
await cli.locator('#tela-carrinho label', { hasText: 'Retirar no local' }).click();
await cli.locator('#pagamentos label', { hasText: 'Dinheiro' }).click();
const totCx = Number((br(await cli.textContent('#resumo')).match(/Total R\$ ([\d.,]+)/) || [])[1].replace('.', '').replace(',', '.'));
await cli.fill('#troco', '10');
check((await cli.textContent('#troco-info')).includes('Menor que o total'), `carrinho: troco para R$ 10 avisa "⚠️ Menor que o total"`);
await cli.fill('#troco', '100');
const info = br(await cli.textContent('#troco-info'));
check(info === `🪙 Seu troco: R$ ${fmt(100 - totCx)}`, `carrinho: "${info}" (R$ 100 − R$ ${fmt(totCx)})`);
url = null;
await cli.click('#btn-finalizar');
await cli.waitForTimeout(2500);
const msgT = url ? br(decodeURIComponent(url.split('text=')[1])) : '';
check(msgT.includes(`Dinheiro (troco para R$ 100,00 → troco de R$ ${fmt(100 - totCx)})`), 'mensagem do WhatsApp: "troco para R$ 100,00 → troco de R$ …"');
await adm.click('[data-view="pedidos"]');
await adm.waitForFunction(() => document.querySelector('.pc-troco'));
const cardT = br(await adm.textContent('.pc-troco'));
check(cardT === `🪙 Dar de troco: R$ ${fmt(100 - totCx)} (paga com R$ 100,00)`, `painel: "${cardT}"`);
await adm.locator('.pedido-card', { has: adm.locator('.pc-troco') }).screenshot({ path: `${shots}/03-troco.png` });
// editou o pedido (borda +R$ 8): o troco acompanha
const cT = adm.locator('.pedido-card', { has: adm.locator('.pc-troco') });
await cT.locator('.pc-mais summary').click();
await cT.locator('[data-editar]').click();
await adm.waitForSelector('#ed-itens .ed-item');
await adm.selectOption('[data-ed="borda"]', 'catupiry');
await adm.click('#ed-ok');
await toastTem(adm, 'editado');
await adm.waitForTimeout(800);
check(br(await adm.textContent('.pc-troco')).startsWith(`🪙 Dar de troco: R$ ${fmt(100 - totCx - 8)}`), `editou (borda +R$ 8,00): troco vira R$ ${fmt(100 - totCx - 8)}`);

check(!erros.length, `sem erros de JavaScript ${erros.join(' | ')}`);
console.log(`\nRESULTADO: ${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);
