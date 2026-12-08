// Testa: 🚗 transporte: gastos das idas ao fornecedor rateados entre as pizzas vendidas nos últimos 30 dias.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SITE = 'http://127.0.0.1:5500';
const FB = path.join(DIR, 'node_modules/firebase');
const V = 'v=51';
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
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const pedir = (ms, pizzas, extra = {}) => fb(`
  const it = { produtoId: 'pizza-grande', nome: 'Pizza Grande 35cm', tipo: 'pizza', tamanho: 'Grande', sabores: [{ id: 'calabresa', nome: 'Calabresa', preco: 50 }], borda: null, adicionais: [], obs: '', qtd: arg.pizzas, precoUnit: 50, total: 50 * arg.pizzas };
  const r = await m.addDoc(m.collection(m.db, 'pedidos'), { numero: 1, clienteTel: '5571933330000', clienteNome: 'Ana Teste', itens: [it], tipo: 'retirada', endereco: null, pagamento: 'pix', troco: null, subtotal: 50 * arg.pizzas, taxaEntrega: 0, total: 50 * arg.pizzas, status: 'concluido', criadoEm: arg.ms ? m.Timestamp.fromMillis(arg.ms) : m.serverTimestamp(), ...arg.extra });
  return r.id;`, { ms, pizzas, extra });
const custoPed = async (id) => { for (let i = 0; i < 25; i++) { const c = await fb(`const s = await m.getDoc(m.doc(m.db, 'custosPedidos', arg)); return s.exists() ? s.data() : null;`, id); if (c) return c; await adm.waitForTimeout(400); } return null; };
const caixa = async () => br(await adm.textContent('#cu-corpo'));
const abrirAba = async () => { await adm.click('[data-cu="tab"][data-v="balanco"]'); await adm.click('[data-cu="tab"][data-v="transporte"]'); await adm.waitForSelector('#tr-resumo .cartao'); };

console.log('\n1) Aba 🚗 Transporte: valor fixo por pizza');
await adm.click('[data-cu="tab"][data-v="transporte"]');
await adm.waitForSelector('#tr-resumo .cartao');
check(await adm.inputValue('#tr-pp') === '1,00', 'começa com R$ 1,00 de transporte em cada pizza');
check(await adm.inputValue('#tr-data') === iso(0) && (await caixa()).includes('Nenhum gasto registrado'), 'dia da ida já vem com hoje; nenhum gasto ainda');

console.log('\n2) Registrar a ida de hoje (R$ 30)');
await adm.click('#tr-ok');
check((await adm.textContent('#tr-erro')).includes('quanto gastou'), 'sem valor: pede o valor');
await adm.fill('#tr-valor', '30,00');
await adm.fill('#tr-obs', 'Uber até o Atacadão');
await adm.press('#tr-valor', 'Enter');
await adm.waitForFunction(() => document.querySelector('#tr-resumo')?.textContent.includes('Saiu do seu lucro'));
let t = await caixa();
const mesAtual = MES[new Date().getMonth()];
check(t.includes(`${mesAtual[0].toUpperCase()}${mesAtual.slice(1)} de ${new Date().getFullYear()}`) && /Gastou com transporte\s*1 ida ao fornecedor\s*R\$ 30,00/.test(t), `resumo do mês (${mesAtual}): gastou R$ 30,00 em 1 ida`);
check(/Saiu do seu lucro.*R\$ 30,00/.test(t), 'ainda sem pizzas vendidas: os R$ 30 saíram do lucro');
check(t.includes('Uber até o Atacadão'), 'aparece na lista de gastos, com a observação');

console.log('\n3) Vendeu 2 pizzas: cada uma leva R$ 1,00 no custo, sem distorcer o dia');
const p1 = await pedir(0, 2);
const c1 = await custoPed(p1);
const l1 = c1?.linhas.find((l) => l.desc.startsWith('🚗'));
check(l1 && br(l1.desc) === '🚗 Transporte (R$ 1,00 por pizza)' && Math.abs(l1.custo - 2) < 0.001, `custo gravado do pedido: "${l1 && br(l1.desc)}" × 2 = R$ ${l1?.custo}`);
await abrirAba();
t = await caixa();
check(/Separado nas pizzas\s*2 pizzas vendidas no mês\s*R\$ 2,00/.test(t) && /Saiu do seu lucro.*R\$ 28,00/.test(t), 'mês: separado R$ 2,00 nas pizzas; R$ 28,00 saíram do lucro');
check(t.includes('seriam R$ 15,00 por pizza') && t.includes('(hoje: R$ 1,00)'), 'dica: para cobrir tudo seriam R$ 15,00 por pizza (R$ 30 ÷ 2)');
await adm.screenshot({ path: `${shots}/01-transporte.png`, fullPage: true });
await adm.click('[data-cu="tab"][data-v="balanco"]');
await adm.waitForSelector('#cu-bal .cli-card');
const bal = br(await adm.textContent('#cu-bal'));
check(bal.includes('2x 🚗 Transporte (R$ 1,00 por pizza)') && bal.includes('custou R$ 2,00'), 'Balanço do dia: só R$ 2,00 de transporte (2 pizzas × R$ 1,00), não os R$ 30');
check(bal.includes('Ida ao fornecedor neste dia: R$ 30,00') && bal.includes('R$ 30,00 · Uber até o Atacadão'), 'Balanço do dia da ida: mostra "🚗 Ida ao fornecedor neste dia: R$ 30,00 · Uber…" (histórico)');
await adm.locator('#cu-bal .cli-card').first().scrollIntoViewIfNeeded();
await adm.screenshot({ path: `${shots}/02-balanco.png` });

console.log('\n4) Mudar o valor por pizza');
await adm.click('[data-cu="tab"][data-v="transporte"]');
await adm.waitForSelector('#tr-pp');
await adm.fill('#tr-pp', '0,75');
await adm.press('#tr-pp', 'Tab');
await toastTem(adm, 'por pizza, a partir dos próximos pedidos');
await adm.waitForTimeout(1200);
check(Math.abs(num2((await fichas(adm)).transporteValor) - 0.75) < 0.001, 'salvo: R$ 0,75 por pizza');
const p2 = await pedir(0, 1);
const l2 = (await custoPed(p2))?.linhas.find((l) => l.desc.startsWith('🚗'));
check(l2 && Math.abs(l2.custo - 0.75) < 0.001, 'pedido novo: R$ 0,75 de transporte');
check(Math.abs((await custoPed(p1)).linhas.find((l) => l.desc.startsWith('🚗')).custo - 2) < 0.001, 'pedido antigo continua com o valor do dia em que foi feito (R$ 1,00 × 2)');
await adm.click('[data-cu="tab"][data-v="lucro"]');
check((await caixa()).includes('já inclui R$ 0,75 de 🚗 transporte'), 'aba Lucro: o custo das pizzas já inclui o transporte');

console.log('\n5) Ida de um mês anterior aparece na tabela dos meses');
await abrirAba();
await adm.fill('#tr-data', iso(40));
await adm.fill('#tr-valor', '12');
await adm.click('#tr-ok');
await adm.waitForFunction(() => document.querySelectorAll('#cu-corpo .tr-meses tbody tr').length >= 1);
const linhaMes = br(await adm.textContent('#cu-corpo .tr-meses tbody tr'));
const m40 = MES[new Date(dias(40)).getMonth()];
check(linhaMes.startsWith(`${m40} de`) && linhaMes.includes('R$ 12,00'), `mês anterior: "${linhaMes}"`);
t = await caixa();
check(/Separado nas pizzas\s*3 pizzas vendidas no mês\s*R\$ 2,75/.test(t) && /Saiu do seu lucro.*R\$ 27,25/.test(t), 'mês atual: separado R$ 2,75 (2 × 1,00 + 1 × 0,75); do lucro R$ 27,25');

console.log('\n5b) Pedido sem custo gravado: o Balanço aponta qual é e grava');
const pOntem = await pedir(dias(1), 1);
await adm.click('[data-cu="tab"][data-v="balanco"]');
await adm.waitForSelector('#cu-bal .cli-card');
await adm.click('[data-cu="dia"][data-d="-1"]');
await adm.waitForFunction(() => document.querySelector('#cu-bal')?.textContent.includes('sem o custo gravado'));
const avOntem = br(await adm.textContent('#cu-bal .cu-info'));
const cod = await fb(`return arg;`, pOntem);
check(avOntem.includes('1 pedido sem o custo gravado: Ana Teste (') && await adm.isVisible('#cu-bal .cu-nao-gravado'), `aviso diz QUAL pedido (${avOntem.slice(0, 60)}…) e o card mostra "⚠️ custo não gravado"`);
await adm.locator('#cu-bal .cu-info').scrollIntoViewIfNeeded();
await adm.screenshot({ path: `${shots}/03-sem-custo.png` });
await adm.click('[data-cu="gravarFaltam"]');
await adm.waitForFunction(() => !document.querySelector('#cu-bal .cu-nao-gravado'));
check(!!(await custoPed(pOntem)) && !(await adm.textContent('#cu-bal')).includes('sem o custo gravado'), '"💾 Gravar o custo deste pedido": gravou e o aviso sumiu');
await abrirAba();
check(/lançado em \d\d\/\d\d\/\d{4} às \d\d:\d\d/.test(await caixa()), 'lista de gastos: mostra quando cada gasto foi lançado');

console.log('\n6) Apagar um gasto');
const tr = Object.values((await fichas(adm)).transporte);
await adm.click(`[data-cu="trDel"][data-id="${tr.find((v) => v.valor === 30).id}"]`);
await adm.waitForFunction(() => document.querySelectorAll('#cu-corpo .tr-tab tbody tr').length === 1);
await adm.waitForFunction(() => /Sobrou/.test(document.getElementById('tr-resumo').textContent));
const sob = (await caixa()).match(/Sobrou.*?R\$ ([\d,]+)/)?.[1];
check(sob === '2,75' || sob === '3,50', `apagou a ida de R$ 30: as pizzas do mês separaram mais que o gasto ("✅ Sobrou R$ ${sob}")`);

console.log('\n7) Dois aparelhos: um nunca regrava a lista inteira por cima do outro');
const dif = await adm.evaluate(async (V) => {
  const m = await import(`/js/custos.js?${V}`);
  const d = m._diferencas;
  const ida = { id: 'x1', d: '2026-12-02', valor: 36.03, obs: 'Uber' };
  return {
    vazio: d({ massa: 1 }, { massa: 1, transporte: {} }),
    nova: d({ massa: 1 }, { massa: 1, transporte: { x1: ida } }),
    outra: d({ transporte: { x1: ida } }, { transporte: { x1: ida, x2: { ...ida, id: 'x2' } } }),
  };
}, V);
check(dif.vazio.length === 0, 'aparelho que ainda não tinha a lista de transporte: NÃO grava uma lista vazia por cima (era o que apagava o gasto)');
check(dif.nova.length === 1 && dif.nova[0][0] === 'transporte' && dif.nova[0][1] === 'x1', 'gasto novo é gravado item por item (transporte.x1), nunca a lista inteira');
check(dif.outra.length === 1 && dif.outra[0][1] === 'x2', 'segundo gasto: grava só o novo, sem tocar no que já existe');

check(!erros.length, `sem erros de JavaScript ${erros.join(' | ')}`);
console.log(`\nRESULTADO: ${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);

function num2(v) { return Number(String(v).replace(',', '.')); }
