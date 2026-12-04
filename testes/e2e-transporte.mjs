// Testa: 🚗 transporte: gastos das idas ao fornecedor rateados entre as pizzas vendidas nos últimos 30 dias.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SITE = 'http://127.0.0.1:5500';
const FB = path.join(DIR, 'node_modules/firebase');
const V = 'v=44';
const shots = path.join(DIR, 'shots-transporte');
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

// fichas no formato antigo, parecidas com as do Eduardo
const it = (nome, pacote, un, preco, usa) => ({ id: nome, nome, pacote, un, preco, usa });
fs.writeFileSync(path.join(DIR, 'backup-eduardo.json'), JSON.stringify({ custos: { v: 2,
  massa: { rende: 4, itens: [it('Farinha de trigo', 1, 'kg', 4.2, 1000), it('Fermento biológico', 500, 'g', 15, 10), it('Açúcar', 1, 'kg', 4, 20), it('Sal', 1, 'kg', 2, 15), it('Óleo', 900, 'ml', 8, 50)] },
  base: { itens: [it('Molho de tomate', 2, 'kg', 16, 100), it('Mussarela', 1, 'kg', 40, 200), it('Orégano', 100, 'g', 5, 2)] },
  sabores: {
    Calabresa: { itens: [it('Calabresa', 1, 'kg', 30, 150), it('Cebola', 1, 'kg', 6, 50)] },
    Mussarela: { itens: [it('Mussarela', 1, 'kg', 40, 150)] },
    'Frango c/ Catupiry': { itens: [it('Frango', 1, 'kg', 20, 80), it('Catupiry', 1, 'kg', 12, 80)] },
  },
  bordas: {}, bebidas: {} } }));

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
const vigiar = (pg, n) => pg.on('pageerror', (e) => erros.push(`[${n}] ${e.message}`));
const toastTem = (pg, t) => pg.waitForFunction((t) => document.getElementById('toast').textContent.includes(t), t, { timeout: 8000 });
const fichas = (pg) => pg.evaluate(async (V) => {
  const m = await import(`/js/firebase-config.js?${V}`);
  return (await m.getDoc(m.doc(m.db, 'custos', 'fichas'))).data();
}, V);
const ingPor = (cu, nome) => Object.values(cu.ingredientes).find((i) => i.nome === nome);

const ctxA = await ctxNovo({ ...devices['iPhone 13'] });
const adm = await ctxA.newPage(); vigiar(adm, 'admin');
adm.on('dialog', (d) => (d.type() === 'prompt' ? d.accept('5') : d.accept()));   // prompt da % da conta: 5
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
await adm.click('#btn-cadeado');
await adm.fill('#cu-p1', '1234');
await adm.fill('#cu-p2', '1234');
await adm.click('#modal-rodape button[type="submit"]');
await adm.waitForSelector('#v-custos:not([hidden])');
await adm.click('[data-cu="tab"][data-v="fichas"]');
await adm.click('[data-cu="ficha"][data-v="massa"]');
await adm.setInputFiles('#cu-importar', path.join(DIR, 'backup-eduardo.json'));
await toastTem(adm, 'importadas');
await adm.waitForTimeout(1500);

const fb = (fn, arg) => adm.evaluate(async ({ V, fn, arg }) => {
  const m = await import(`/js/firebase-config.js?${V}`);
  return new Function('m', 'arg', `return (async () => { ${fn} })()`)(m, arg);
}, { V, fn, arg });
const br = (t) => String(t || '').replace(/ /g, ' ').replace(/\s+/g, ' ');
const dias = (n, h = 20) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d.getTime(); };
const iso = (n) => { const d = new Date(dias(n)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const pedir = (ms, pizzas, extra = {}) => fb(`
  const it = { produtoId: 'pizza-grande', nome: 'Pizza Grande 35cm', tipo: 'pizza', tamanho: 'Grande', sabores: [{ id: 'calabresa', nome: 'Calabresa', preco: 50 }], borda: null, adicionais: [], obs: '', qtd: arg.pizzas, precoUnit: 50, total: 50 * arg.pizzas };
  const r = await m.addDoc(m.collection(m.db, 'pedidos'), { numero: 1, clienteTel: '5571933330000', clienteNome: 'Ana Teste', itens: [it], tipo: 'retirada', endereco: null, pagamento: 'pix', troco: null, subtotal: 50 * arg.pizzas, taxaEntrega: 0, total: 50 * arg.pizzas, status: 'concluido', criadoEm: arg.ms ? m.Timestamp.fromMillis(arg.ms) : m.serverTimestamp(), ...arg.extra });
  return r.id;`, { ms, pizzas, extra });
const fichasTr = () => fb(`return (await m.getDoc(m.doc(m.db, 'custos', 'fichas'))).data().transporte || {};`);
const custoPed = (id) => fb(`const s = await m.getDoc(m.doc(m.db, 'custosPedidos', arg)); return s.exists() ? s.data() : null;`, id);
const caixa = async () => br(await adm.textContent('#cu-corpo'));
const valorPorPizza = async () => (br(await adm.textContent('#cu-corpo .cu-big')) || '').trim();

// pedidos antigos: 10 dias (3 pizzas), 2 dias (1 pizza), cancelado (fora), 40 dias (fora dos 30 dias)
await pedir(dias(10), 3);
await pedir(dias(2), 1);
await pedir(dias(3), 2, { status: 'cancelado' });
await pedir(dias(40), 5);
// recarrega o painel para os pedidos antigos entrarem na conta do dia
await adm.reload();
await adm.waitForSelector('#painel:not([hidden])');
await adm.click('#btn-cadeado');
await adm.fill('#cu-pin', '1234');
await adm.click('#modal-rodape button[type="submit"]');
await adm.waitForSelector('#v-custos:not([hidden])');

console.log('\n1) Aba 🚗 Transporte');
await adm.click('[data-cu="tab"][data-v="transporte"]');
await adm.waitForSelector('#tr-form');
await adm.waitForFunction(() => /Pizzas vendidas nos últimos 30 dias\s*4/.test(document.getElementById('cu-corpo').textContent));
let t = await caixa();
check(t.includes('Nenhum gasto registrado') && (await valorPorPizza()) === 'R$ 0,00', 'sem gastos: R$ 0,00 por pizza; 4 pizzas nos últimos 30 dias (cancelado e pedido de 40 dias ficam de fora)');
check(await adm.inputValue('#tr-data') === iso(0), 'dia da ida já vem com a data de hoje');

console.log('\n2) Registrar gastos');
await adm.click('#tr-ok');
check((await adm.textContent('#tr-erro')).includes('quanto gastou'), 'sem valor: pede o valor');
await adm.fill('#tr-valor', '20,00');
await adm.fill('#tr-obs', 'Uber até o Atacadão');
await adm.click('#tr-ok');
await adm.waitForFunction(() => document.querySelector('#cu-corpo .cu-big')?.textContent.replace(/\s/g, ' ').includes('5,00'));
t = await caixa();
check((await valorPorPizza()) === 'R$ 5,00' && t.includes('R$ 20,00 ÷ 4 pizzas = R$ 5,00 por pizza'), 'gasto de R$ 20,00 ÷ 4 pizzas = R$ 5,00 por pizza');
check(t.includes('Uber até o Atacadão'), 'aparece na lista com a observação');
// ida antiga (35 dias) fica fora da conta; ida de 5 dias atrás entra
await adm.fill('#tr-data', iso(35));
await adm.fill('#tr-valor', '12');
await adm.click('#tr-ok');
await adm.waitForFunction(() => document.getElementById('cu-corpo').textContent.includes('fora da conta'));
await adm.fill('#tr-data', iso(5));
await adm.fill('#tr-valor', '8');
await adm.press('#tr-valor', 'Enter');   // Enter também registra
await adm.waitForFunction(() => document.querySelector('#cu-corpo .cu-big')?.textContent.includes('7,00'));
t = await caixa();
check((await valorPorPizza()) === 'R$ 7,00' && t.includes('R$ 28,00 ÷ 4 pizzas'), 'R$ 20 + R$ 8 (a de 35 dias fica fora) = R$ 28 ÷ 4 = R$ 7,00 por pizza');
check((await adm.$$('#cu-corpo .tr-tab tbody tr')).length === 3 && t.includes('(fora da conta)'), 'lista com as 3 idas; a de 35 dias marcada "(fora da conta)"');
await adm.waitForTimeout(1500);
const tr = Object.values(await fichasTr());
check(tr.length === 3 && tr.some((v) => v.valor === 20 && v.d === iso(0) && v.obs === 'Uber até o Atacadão'), 'salvo no banco (área de custos)');
await adm.screenshot({ path: `${shots}/01-transporte.png`, fullPage: true });

console.log('\n3) Pedido novo: o custo já leva a parcela do transporte');
const novo = await pedir(0, 2);
await adm.waitForFunction(() => document.querySelector('#cu-corpo .cu-big')?.textContent.includes('4,67'));
check((await valorPorPizza()) === 'R$ 4,67', 'vendeu 2 pizzas hoje: R$ 28 ÷ 6 = R$ 4,67 por pizza (atualizou sozinho)');
let cp = null;
for (let i = 0; i < 20 && !cp; i++) { await adm.waitForTimeout(400); cp = await custoPed(novo); }
const lt = cp?.linhas.find((l) => l.desc.startsWith('🚗 Transporte'));
check(lt && Math.abs(lt.custo - 9.34) < 0.001 && br(lt.desc) === '🚗 Transporte (R$ 4,67 por pizza)', `custo gravado do pedido: "${lt && br(lt.desc)}" = R$ ${lt?.custo}`);
await adm.click('[data-cu="tab"][data-v="balanco"]');
await adm.waitForSelector('#cu-bal .cli-card');
const bal = br(await adm.textContent('#cu-bal'));
check(bal.includes('2x 🚗 Transporte (R$ 4,67 por pizza)') && bal.includes('custou R$ 9,34'), 'Balanço: linha "🚗 Transporte" no pedido, entrando no custo do dia');
await adm.locator('#cu-bal .cli-card').first().scrollIntoViewIfNeeded();
await adm.screenshot({ path: `${shots}/02-balanco.png` });
await adm.click('[data-cu="tab"][data-v="lucro"]');
check((await caixa()).includes('já inclui R$ 4,67 de 🚗 transporte'), 'aba Lucro: o custo das pizzas já inclui o transporte');

console.log('\n4) Apagar um gasto');
await adm.click('[data-cu="tab"][data-v="transporte"]');
await adm.waitForSelector('.tr-tab');
const idOito = tr.find((v) => v.valor === 8).id;
await adm.click(`[data-cu="trDel"][data-id="${idOito}"]`);
await adm.waitForFunction(() => document.querySelector('#cu-corpo .cu-big')?.textContent.includes('3,33'));
check((await valorPorPizza()) === 'R$ 3,33' && (await adm.$$('#cu-corpo .tr-tab tbody tr')).length === 2, 'apagou o de R$ 8: R$ 20 ÷ 6 = R$ 3,33 por pizza');
const custoAntigo = (await custoPed(novo)).linhas.find((l) => l.desc.startsWith('🚗')).custo;
check(Math.abs(custoAntigo - 9.34) < 0.001, 'pedido já feito guarda o valor do dia em que foi feito (não muda sozinho)');

check(!erros.length, `sem erros de JavaScript ${erros.join(' | ')}`);
console.log(`\nRESULTADO: ${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);
