// Testa: ✏️ editar pedido, 📱 corrigir número do cliente e os grifos de borda/observação.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SITE = 'http://127.0.0.1:5500';
const FB = path.join(DIR, 'node_modules/firebase');
const V = 'v=52';
const shots = path.join(DIR, 'shots-editar');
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
const escolherSache = async (pg) => { const b = await pg.$('#mp-saches [data-sache="nenhum"]'); if (b && !(await pg.$('#mp-saches .sel'))) await b.click(); };   // 🧴 obrigatório desde a v51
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
const pedidos = () => fb(`return (await m.getDocs(m.collection(m.db, 'pedidos'))).docs.map((d) => ({ id: d.id, ...d.data() }));`);
const cliente = (tel) => fb(`const s = await m.getDoc(m.doc(m.db, 'clientes', arg)); return s.exists() ? s.data() : null;`, tel);
const custoSalvo = (id) => fb(`return (await m.getDoc(m.doc(m.db, 'custosPedidos', arg))).exists();`, id);
const br = (t) => String(t || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/([a-z])R\$/g, '$1 R$');
await adm.click('[data-cu="sair"]');
await fb(`const h = Object.fromEntries(['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'].map((d) => [d, { aberto: true, abre: '00:00', fecha: '23:59' }]));
  await m.setDoc(m.doc(m.db, 'config', 'loja'), { horarios: h, whatsapp: '5571999990000' }, { merge: true });`);

console.log('\n1) Cliente faz o pedido pelo site (sem borda), com o final do número ERRADO');
const ctxC = await ctxNovo({ ...devices['iPhone 13'] });
await ctxC.route('https://api.whatsapp.com/**', (route) => route.fulfill({ body: 'ok', contentType: 'text/html' }));
const cli = await ctxC.newPage(); vigiar(cli, 'cliente');
await cli.goto(`${SITE}/index.html`);
await cli.fill('#id-tel', '71988887770');            // o certo é ...7777
await cli.fill('#id-nome', 'Carlos Pereira');
await cli.click('#id-btn');
await cli.waitForSelector('.produto');
await cli.click('#cardapio [data-produto="pizza-grande"]');
await cli.click('[data-sabor="calabresa"]');
await cli.fill('#mp-obs', 'Sem cebola, bem assada').catch(() => {});
await escolherSache(cli); await cli.click('#mp-fin');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
await cli.locator('#tela-carrinho label', { hasText: 'Retirar no local' }).click();
await cli.locator('#pagamentos label', { hasText: 'Pix' }).click();
await cli.click('#btn-finalizar');
await cli.waitForTimeout(2500);
await cli.screenshot({ path: `${shots}/00-cli.png` });
let ps = await pedidos();
check(ps.length === 1 && !ps[0].itens[0].borda && ps[0].clienteTel === '5571988887770', 'pedido gravado: pizza sem borda, número 5571988887770');
const P = ps[0];
const total0 = P.total;
let c0 = await cliente('5571988887770');

console.log('\n2) Grifos no painel: borda vermelha e observação azul');
await adm.click('[data-view="pedidos"]');
await adm.waitForSelector('.pedido-card');
const temObs = !!P.itens[0].obs;
if (temObs) {
  const cor = await adm.$eval('.pedido-card mark.obs', (m) => [m.textContent, getComputedStyle(m).backgroundColor]);
  check(cor[0].includes('Sem cebola') && cor[1].startsWith('rgba(59, 130, 246'), `observação grifada em azul claro (${cor[1]})`);
} else check(false, 'campo de observação não encontrado no teste');

console.log('\n3) ✏️ Editar pedido: colocar a borda que o cliente esqueceu');
const card = adm.locator('.pedido-card').first();
await card.locator('.pc-mais summary').click();
await card.locator('[data-editar]').click();
await adm.waitForSelector('#ed-itens .ed-item');
check(br(await adm.textContent('#ed-total')).includes(`Total antes R$ ${total0.toFixed(2).replace('.', ',')}`), 'janela "✏️ Editar pedido" com o total de antes');
const opcoes = await adm.$$eval('[data-ed="borda"] option', (os) => os.map((o) => o.textContent));
check(opcoes[0] === 'Sem borda' && opcoes.filter((o) => /Sem borda/.test(o)).length === 1 && opcoes.some((o) => o.startsWith('Catupiry')), `lista de bordas: ${opcoes.join(' | ')}`);
await adm.selectOption('[data-ed="borda"]', 'catupiry');
const novoTotal = total0 + 8;
const fmt = (v) => v.toFixed(2).replace('.', ',');
check(br(await adm.textContent('#ed-total')).includes(`Total novo R$ ${fmt(novoTotal)}`) && br(await adm.textContent('#ed-total')).includes('+ R$ 8,00 a mais'), `total novo R$ ${fmt(novoTotal)} (+ R$ 8,00 da borda)`);
// também acrescenta um refri e um adicional, e depois tira o refri
await adm.selectOption('#ed-novo', 'refri-2l');
check((await adm.$$('#ed-itens .ed-item')).length === 2, 'acrescentou "Refrigerante 2L"');
await adm.click('[data-ed="tirar"][data-i="1"]');
check((await adm.$$('#ed-itens .ed-item')).length === 1, 'tirou o refri de novo');
await adm.fill('[data-ed="obs"][data-i="0"]', 'Sem cebola, bem assada, borda caprichada');
await adm.screenshot({ path: `${shots}/01-editar.png` });
await adm.click('#ed-ok');
await toastTem(adm, 'editado');
await adm.waitForTimeout(1200);
ps = await pedidos();
const E = ps[0];
check(E.itens[0].borda?.id === 'catupiry' && E.itens[0].borda.preco === 8, 'pedido agora tem "Borda: Catupiry" (R$ 8,00)');
check(Math.abs(E.itens[0].precoUnit - (P.itens[0].precoUnit + 8)) < 0.001 && Math.abs(E.total - novoTotal) < 0.001 && Math.abs(E.subtotal - (P.subtotal + 8)) < 0.001, `preço da pizza igual + borda: total ${E.total}`);
check(E.editado?.totalAntes === total0 && E.editado.vezes === 1, 'marcado como editado (guarda o total de antes)');
check(E.itens[0].obs === 'Sem cebola, bem assada, borda caprichada', 'observação mudada');
let c1 = await cliente('5571988887770');
check(Math.abs(c1.totalGasto - (c0.totalGasto + 8)) < 0.001, `histórico do cliente: gastou R$ ${c1.totalGasto} (+8)`);
let cBorda = false;
for (let i = 0; i < 20 && !cBorda; i++) { await adm.waitForTimeout(400); cBorda = await fb(`const s = await m.getDoc(m.doc(m.db, 'custosPedidos', arg)); return s.exists() && s.data().linhas.some((l) => l.desc === 'Borda Catupiry');`, E.id); }
check(cBorda, 'custo do pedido gravado de novo sozinho, já com a borda (antes ficava "sem custo gravado")');
const txtCard = br(await adm.textContent('.pedido-card'));
check(txtCard.includes('Pedido editado no painel · total antes'), 'card: "✏️ Pedido editado no painel · total antes R$ …"');
const corB = await adm.$eval('.pedido-card mark.borda', (m) => [m.textContent, getComputedStyle(m).backgroundColor]);
check(corB[0] === 'Catupiry' && corB[1].startsWith('rgba(239, 68, 68'), `borda grifada em vermelho translúcido (${corB[1]})`);
await adm.screenshot({ path: `${shots}/02-card-editado.png`, fullPage: true });
// balanço com a borda
await adm.click('#btn-cadeado');
await adm.fill('#cu-pin', '1234');
await adm.click('#modal-rodape button[type="submit"]');
await adm.waitForSelector('#v-custos:not([hidden])');
await adm.click('[data-cu="tab"][data-v="balanco"]');
await adm.waitForSelector('#cu-bal .cli-card');
check(br(await adm.textContent('#cu-bal')).includes('Borda Catupiry'), 'Balanço: a borda aparece no pedido');
await adm.click('[data-cu="sair"]');

console.log('\n4) 📱 Corrigir o número do cliente');
await adm.click('[data-view="pedidos"]');
const card2 = adm.locator('.pedido-card').first();
await card2.locator('.pc-mais summary').click();
await card2.locator('[data-corrigir-tel]').click();
await adm.waitForSelector('#form-tel');
await adm.fill('#form-tel [name="tel"]', '71988887777');
await adm.dispatchEvent('#form-tel [name="tel"]', 'input');
await adm.screenshot({ path: `${shots}/03-corrigir.png` });
await adm.click('#tel-ok');
await toastTem(adm, 'Número corrigido');
await adm.waitForTimeout(1500);
ps = await pedidos();
check(ps[0].clienteTel === '5571988887777', 'pedido passou para o número certo');
const cN = await cliente('5571988887777'), cV = await cliente('5571988887770');
check(cN && cN.nome === 'Carlos Pereira' && cN.totalPedidos === 1 && Math.abs(cN.totalGasto - c1.totalGasto) < 0.001 && cN.ultimosPedidos?.[0] === ps[0].id, 'cadastro no número certo, com pedidos e total gasto');
check(cV?.trocadoPara === '5571988887777', 'no número errado ficou só o aviso "corrigido para…"');
await adm.waitForSelector('#modal:not([hidden]) #cli-tel-corrigir');
check(br(await adm.textContent('#modal-corpo')).includes('(71) 98888-7777'), 'abre o cadastro do cliente já com o número certo');
await adm.click('#modal [data-fechar]');
await adm.click('[data-view="clientes"]');
const linhas = await adm.$$eval('#tabela-clientes tbody tr', (trs) => trs.map((t) => t.textContent));
check(linhas.length === 1 && linhas[0].includes('98888-7777'), 'lista de clientes: só 1 Carlos, com o número certo');
await adm.click('[data-view="pedidos"]');
const href = await adm.locator('.pedido-card').first().locator('a.link[href*="phone="]').getAttribute('href');
check(href.includes('5571988887777'), 'WhatsApp do pedido vai para o número certo');

console.log('\n5) O celular do cliente passa sozinho para o número certo');
await cli.goto(`${SITE}/index.html`);
await cli.waitForSelector('.produto');
await cli.waitForFunction(() => JSON.parse(localStorage.getItem('pz_cliente') || '{}').tel === '5571988887777', null, { timeout: 8000 }).catch(() => {});
check(await cli.evaluate(() => JSON.parse(localStorage.getItem('pz_cliente')).tel) === '5571988887777', 'aparelho do cliente agora usa 5571988887777');
await cli.click('#cardapio [data-produto="refri-lata"]');
await escolherSache(cli); await cli.click('#mp-fin');
await cli.waitForSelector('#tela-carrinho:not([hidden])');
await cli.locator('#pagamentos label', { hasText: 'Pix' }).click();
await cli.click('#btn-finalizar');
await cli.waitForTimeout(2500);
ps = await pedidos();
check(ps.length === 2 && ps.every((p) => p.clienteTel === '5571988887777'), 'pedido novo dele já chega no número certo');
check((await cliente('5571988887777')).totalPedidos === 2, 'cadastro certo: 2 pedidos');

console.log('\n6) Quem é dono do número "errado" consegue usar o site normalmente');
const ctxD = await ctxNovo({ ...devices['iPhone 13'] });
await ctxD.route('https://api.whatsapp.com/**', (route) => route.fulfill({ body: 'ok', contentType: 'text/html' }));
const dono = await ctxD.newPage(); vigiar(dono, 'dono');
await dono.goto(`${SITE}/index.html`);
await dono.fill('#id-tel', '71988887770');
await dono.fill('#id-nome', 'Joana Lima');
await dono.click('#id-btn');
await dono.waitForFunction(() => document.getElementById('id-erro').textContent.includes('Confira'));
check(true, 'primeira vez: "⚠️ Confira o seu número…"');
await dono.click('#id-btn');
await dono.waitForSelector('.produto');
await dono.click('#cardapio [data-produto="refri-lata"]');
await escolherSache(dono); await dono.click('#mp-fin');
await dono.waitForSelector('#tela-carrinho:not([hidden])');
await dono.locator('#tela-carrinho label', { hasText: 'Retirar no local' }).click().catch(() => {});
await dono.locator('#pagamentos label', { hasText: 'Pix' }).click();
await dono.click('#btn-finalizar');
await dono.waitForTimeout(2500);
const cj = await cliente('5571988887770');
check(cj && cj.nome === 'Joana Lima' && cj.totalPedidos === 1 && !cj.trocadoPara, 'confirmou: pedido feito e cadastro dela gravado (o aviso some)');
await dono.goto(`${SITE}/index.html`);
await dono.waitForSelector('.produto');
await dono.waitForTimeout(1500);
check(await dono.evaluate(() => JSON.parse(localStorage.getItem('pz_cliente')).tel) === '5571988887770', 'o aparelho dela continua com o número dela');

check(!erros.length, `sem erros de JavaScript ${erros.join(' | ')}`);
console.log(`\nRESULTADO: ${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);
