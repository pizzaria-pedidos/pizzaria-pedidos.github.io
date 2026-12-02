// Testa: 📈 gráficos (pizzas, faturamento e lucro, inclusive pedidos antigos) e a coluna 📝 Cadastro em Clientes.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SITE = 'http://127.0.0.1:5500';
const FB = path.join(DIR, 'node_modules/firebase');
const V = 'v=40';
const shots = path.join(DIR, 'shots-graficos');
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
const br = (t) => String(t || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
const dias = (n, h = 20) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d.getTime(); };
// pedido antigo ou de hoje, gravado direto no banco (como se o cliente tivesse pedido naquele dia)
const pedir = (ms, pizzas, extra = {}) => fb(`
  const it = { produtoId: 'pizza-grande', nome: 'Pizza Grande 35cm', tipo: 'pizza', tamanho: 'Grande', sabores: [{ id: 'calabresa', nome: 'Calabresa', preco: 50 }], borda: null, adicionais: [], obs: '', qtd: arg.pizzas, precoUnit: 50, total: 50 * arg.pizzas };
  const beb = { produtoId: 'refri-2l', nome: 'Refrigerante 2L', tipo: 'simples', tamanho: '', sabores: [], borda: null, adicionais: [], obs: '', qtd: 1, precoUnit: 14, total: 14 };
  const itens = arg.extra.semBebida ? [it] : [it, beb];
  const sub = itens.reduce((t, x) => t + x.total, 0);
  const tx = arg.extra.taxa || 0;
  const extra = { ...arg.extra };
  delete extra.semBebida; delete extra.taxa;
  const r = await m.addDoc(m.collection(m.db, 'pedidos'), { numero: 1, clienteTel: '5571933330000', clienteNome: 'Ana Antiga', itens, tipo: tx ? 'entrega' : 'retirada', endereco: null, pagamento: 'pix', troco: null, subtotal: sub, taxaEntrega: tx, total: sub + tx, status: 'concluido', criadoEm: m.Timestamp.fromMillis(arg.ms), ...extra });
  return r.id;`, { ms, pizzas, extra });
await fb(`await m.setDoc(m.doc(m.db, 'clientes', '5571933330000'), { nome: 'Ana Antiga', telefone: '5571933330000', totalPedidos: 4, totalGasto: 300, criadoEm: m.Timestamp.fromMillis(arg), primeiroPedidoEm: m.Timestamp.fromMillis(arg) });`, dias(40, 19));
await fb(`await m.setDoc(m.doc(m.db, 'clientes', '5571922220000'), { nome: 'Beto Semdata', telefone: '5571922220000', totalPedidos: 1, totalGasto: 50, primeiroPedidoEm: m.Timestamp.fromMillis(arg) });`, dias(3, 21));

await pedir(dias(0, 19), 2, { taxa: 5 });                  // hoje: 2 pizzas + refri + entrega 5 = 119
await pedir(dias(0, 20), 1, { status: 'cancelado' });      // cancelado: fica de fora
await pedir(dias(1), 1);                                    // ontem: 1 pizza + refri = 64
await pedir(dias(10), 3, { semBebida: true });              // 10 dias atrás: 3 pizzas = 150
await pedir(dias(40), 1, { semBebida: true });              // 40 dias atrás: 1 pizza = 50

console.log('\n1) 🔒 → 📈 Gráficos (7 dias)');
await adm.click('[data-cu="tab"][data-v="graficos"]');
await adm.waitForSelector('#cu-gr .gr-resumo');
let t = br(await adm.textContent('#cu-gr'));
check(/Hoje: 2 pizzas · R\$ 119,00 · lucro/.test(t), '"Hoje: 2 pizzas · R$ 119,00 · lucro …" (o cancelado fica de fora)');
check(/Pizzas\s*3\b/.test(t) && /Faturamento\s*R\$ 183,00/.test(t), '7 dias: 3 pizzas e R$ 183,00 (hoje + ontem)');
const g = await adm.evaluate(() => ({ svgs: document.querySelectorAll('#cu-gr svg').length, cols: document.querySelectorAll('#cu-gr .gr-b').length,
  fat: document.querySelectorAll('#cu-gr .gr-fat').length, luc: document.querySelectorAll('#cu-gr .gr-luc').length,
  pz: [...document.querySelectorAll('#cu-gr .gr-pz')].map((x) => x.textContent).join(','), alt: Math.round(document.querySelector('#cu-gr svg').getBoundingClientRect().height),
  leg: document.querySelector('#cu-gr .gr-legenda').textContent }));
check(g.svgs === 1 && g.cols === 7 && g.fat === 2 && g.luc === 2 && g.pz === '1,2', `UM gráfico só: 7 dias, faturamento + lucro nos 2 dias com venda, pizzas embaixo (${g.pz})`);
check(g.leg.includes('Faturamento') && g.leg.includes('Lucro') && g.leg.includes('pizzas vendidas'), `legenda: ${g.leg}`);
check(g.alt < 190, `compacto: o gráfico tem ${g.alt}px de altura no celular`);
const lucroHoje = (t.match(/lucro R\$ (-?[\d.,]+)/) || [])[1];
const ult = adm.locator('#cu-gr .gr-b').last();
await ult.hover();
await adm.waitForSelector('#cu-gr .gr-dica:not([hidden])');
const dica = br(await adm.textContent('#cu-gr .gr-dica:not([hidden])'));
check(/^\S{3}, \d\d\/\d\d\/\d{4}: 2 pizzas · R\$ 119,00 · lucro R\$ [\d.,]+$/.test(dica), `toque/mouse no dia mostra as 3 informações: "${dica}"`);
await adm.screenshot({ path: `${shots}/01-7dias.png`, fullPage: true });

console.log('\n2) 30 dias e por mês: pega os pedidos antigos');
await adm.click('[data-cu="grPeriodo"][data-v="30"]');
await adm.waitForFunction(() => document.querySelectorAll('#cu-gr .gr-b').length === 30);
t = br(await adm.textContent('#cu-gr'));
check(/Pizzas\s*6\b/.test(t) && /Faturamento\s*R\$ 333,00/.test(t), '30 dias: 6 pizzas e R$ 333,00 (inclui o pedido de 10 dias atrás)');
await adm.screenshot({ path: `${shots}/02-30dias.png`, fullPage: true });
await adm.click('[data-cu="grPeriodo"][data-v="meses"]');
await adm.waitForFunction(() => document.querySelector('#cu-gr .gr-resumo') && !document.querySelector('#cu-gr .gr-hoje'));
t = br(await adm.textContent('#cu-gr'));
check(/Pizzas\s*7\b/.test(t) && /Faturamento\s*R\$ 383,00/.test(t), 'por mês (tudo): 7 pizzas e R$ 383,00, desde o pedido de 40 dias atrás');
await adm.click('#cu-gr .gr-tabela summary');
const linhasTab = await adm.$$eval('#cu-gr .gr-tabela tr', (trs) => trs.length - 1);
check(linhasTab >= 2, `"📋 Ver em tabela": ${linhasTab} meses`);
await adm.screenshot({ path: `${shots}/03-meses.png`, fullPage: true });

console.log('\n3) Lucro igual ao do Balanço');
await adm.click('[data-cu="tab"][data-v="balanco"]');
await adm.waitForSelector('#cu-bal .cli-card');
const bal = br(await adm.textContent('#cu-bal'));
const lucroBal = (bal.match(/Dinheiro do lucro\s*R\$ (-?[\d.,]+)/) || [])[1];
check(lucroHoje && lucroHoje === lucroBal, `lucro de hoje no gráfico (R$ ${lucroHoje}) = Balanço (R$ ${lucroBal})`);

console.log('\n4) Clientes: coluna "Cadastro"');
await adm.click('[data-cu="sair"]');
const ctxC = await ctxNovo({ ...devices['iPhone 13'] });
const cli = await ctxC.newPage(); vigiar(cli, 'cliente');
await cli.goto(`${SITE}/index.html`);
await cli.fill('#id-tel', '71911112222');
await cli.fill('#id-nome', 'Carla Nova');
await cli.click('#id-btn');
await cli.waitForSelector('.produto');
await adm.click('[data-view="clientes"]');
await adm.waitForFunction(() => document.querySelector('#tabela-clientes').textContent.includes('Carla Nova'));
const cab = await adm.$$eval('#tabela-clientes thead th', (th) => th.map((x) => x.textContent.trim()));
check(cab.includes('Cadastro') && cab.indexOf('Cadastro') === cab.indexOf('Primeiro pedido') - 1, `coluna nova: ${cab.join(' | ')}`);
const linha = (nome) => adm.$$eval('#tabela-clientes tbody tr', (trs, nome) => { const tr = trs.find((x) => x.textContent.includes(nome)); return [...tr.children].map((td) => td.textContent.trim()); }, nome);
const fmt = (ms) => { const d = new Date(ms); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };
const iC = cab.indexOf('Cadastro');
const carla = await linha('Carla Nova'), ana = await linha('Ana Antiga'), beto = await linha('Beto Semdata');
check(carla[iC].startsWith(fmt(Date.now())) && /\d\d:\d\d$/.test(carla[iC]) && carla[iC + 1] === '—', `Carla (pôs número e nome agora, ainda sem pedido): cadastro ${carla[iC]}`);
check(ana[iC] === `${fmt(dias(40))} 19:00`, `Ana (antiga): cadastro ${ana[iC]}`);
check(beto[iC] === `${fmt(dias(3))} 21:00`, `cadastro antigo sem a data: usa o 1º pedido (${beto[iC]})`);
await adm.click('#tabela-clientes [data-sort="cad"]');
await adm.waitForTimeout(200);
const ordem = await adm.$$eval('#tabela-clientes tbody tr td:first-child b', (b) => b.map((x) => x.textContent));
check(ordem[0] === 'Carla Nova', `ordenar por Cadastro (mais novo primeiro): ${ordem.join(', ')}`);
await adm.screenshot({ path: `${shots}/04-clientes.png`, fullPage: true });
await adm.locator('#tabela-clientes tr', { hasText: 'Ana Antiga' }).click();
await adm.waitForSelector('#modal:not([hidden])');
check(br(await adm.textContent('#modal-corpo')).includes(`Cadastrou-se em ${fmt(dias(40))} às 19:00`), 'ficha do cliente: "📝 Cadastrou-se em … às …"');

check(!erros.length, `sem erros de JavaScript ${erros.join(' | ')}`);
console.log(`\nRESULTADO: ${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);
