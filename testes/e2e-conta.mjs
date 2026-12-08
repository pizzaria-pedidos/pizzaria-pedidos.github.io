// Testa: 📒 cliente de conta (paga no fim do mês): fora do balanço do dia, conta em aberto, extrato, fechamento.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');

const DIR = path.dirname(new URL(import.meta.url).pathname);
const SITE = 'http://127.0.0.1:5500';
const FB = path.join(DIR, 'node_modules/firebase');
const V = 'v=49';
const shots = path.join(DIR, 'shots-conta');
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


// 🧾 lê a imagem gerada (comprovante / extrato), guarda em shots-conta e devolve tamanho e links
const salvarImg = async (nome) => {
  await adm.waitForSelector('#modal:not([hidden]) .ext-img img');
  const r = await adm.evaluate(async () => {
    const img = document.querySelector('.ext-img img'); await img.decode();
    const b = await (await fetch(img.src)).blob();
    const u = await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); });
    return { w: img.naturalWidth, h: img.naturalHeight, tipo: b.type, u, baixar: document.getElementById('ext-baixar')?.getAttribute('download'),
      conversa: [...document.querySelectorAll('#modal-rodape a')].map((a) => a.href).find((h) => h.includes('phone=')) || '' };
  });
  fs.writeFileSync(path.join(shots, nome), Buffer.from(r.u.split(',')[1], 'base64'));
  await adm.click('#modal [data-fechar]');
  return r;
};
const RONALD = '5571955550000', MARIA = '5571944440000';
const fb = (fn, arg) => adm.evaluate(async ({ V, fn, arg }) => {
  const m = await import(`/js/firebase-config.js?${V}`);
  // eslint-disable-next-line no-new-func
  return new Function('m', 'arg', `return (async () => { ${fn} })()`)(m, arg);
}, { V, fn, arg });
// cria um pedido como o site do cliente cria
const pedir = (tel, nome, sabores, extra = {}) => fb(`
  const it = { produtoId: 'pizza-grande', nome: 'Pizza Grande 35cm', tipo: 'pizza', tamanho: 'Grande', sabores: arg.sabores, borda: null, adicionais: [], obs: '', qtd: 1, precoUnit: 50, total: 50 };
  const r = await m.addDoc(m.collection(m.db, 'pedidos'), { numero: 1, clienteTel: arg.tel, clienteNome: arg.nome, itens: [it], tipo: 'retirada', endereco: null, pagamento: 'pix', troco: null, subtotal: 50, taxaEntrega: 0, total: 50, status: 'novo', criadoEm: m.serverTimestamp(), ...arg.extra });
  return r.id;`, { tel, nome, sabores, extra });
const pedidos = () => fb(`return (await m.getDocs(m.collection(m.db, 'pedidos'))).docs.map((d) => ({ id: d.id, ...d.data() }));`);
const contas = () => fb(`const s = await m.getDoc(m.doc(m.db, 'custos', 'contas')); return s.exists() ? s.data() : null;`);
const br = (t) => String(t || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').replace(/([^\s])R\$/g, '$1 R$');   // "TotalR$ 1" -> "Total R$ 1"
const reais = (v) => v.toFixed(2).replace('.', ',');

await fb(`for (const [tel, nome] of arg) await m.setDoc(m.doc(m.db, 'clientes', tel), { nome, telefone: tel, totalPedidos: 0, totalGasto: 0 });`, [[RONALD, 'Ronald Ronald'], [MARIA, 'Maria Souza']]);
await adm.click('[data-cu="sair"]');

console.log('\n1) Tornar o Ronald cliente de conta (5%)');
await adm.click('[data-view="clientes"]');
await adm.locator('tr', { hasText: 'Ronald Ronald' }).click();
await adm.waitForSelector('#cli-conta [data-conta-cfg]');
check((await adm.textContent('#cli-conta')).includes('Tornar cliente de conta'), 'cadastro do cliente: botão "📒 Tornar cliente de conta"');
await adm.click('#cli-conta [data-conta-cfg]');   // o prompt já vem com 5 (o teste aceita)
await adm.waitForFunction(() => document.getElementById('cli-conta').textContent.includes('Cliente de conta'));
check((await adm.textContent('#cli-conta')).includes('5%'), 'agora: "📒 Cliente de conta · acréscimo de 5%"');
let ct = await contas();
check(ct?.clientes?.[RONALD]?.ativa === true && ct.clientes[RONALD].taxa === 5, 'salvo em custos/contas');
await adm.click('#modal [data-fechar]');
check((await adm.textContent('tr:has-text("Ronald Ronald")')).includes('📒 Conta'), 'lista de clientes: etiqueta "📒 Conta"');

console.log('\n2) Pedidos do Ronald entram na conta sozinhos; os da Maria não');
await adm.click('[data-view="pedidos"]');
const p1 = await pedir(RONALD, 'Ronald Ronald', [{ id: 'calabresa', nome: 'Calabresa' }]);
const p2 = await pedir(RONALD, 'Ronald Ronald', [{ id: 'mussarela', nome: 'Mussarela' }]);
const p3 = await pedir(MARIA, 'Maria Souza', [{ id: 'calabresa', nome: 'Calabresa' }]);
await adm.waitForFunction(() => document.querySelectorAll('.pedido-card').length === 3);
await adm.waitForTimeout(1500);
let ps = await pedidos();
const por = (id) => ps.find((x) => x.id === id);
check(por(p1).naConta === true && por(p2).naConta === true && por(p3).naConta === undefined, 'Ronald: naConta = sim (2 pedidos) · Maria: normal');
check(await adm.locator('.pedido-card', { hasText: 'Ronald' }).first().locator('.tag-conta').isVisible(), 'card do Ronald: etiqueta "📒 Conta" (aparece normal para fazer a pizza)');
const stats = br(await adm.textContent('#stats'));
check(/Faturamento ?R\$ 50,00/.test(stats) && /Na conta \(fora do faturamento\) ?2 · R\$ 100,00/.test(stats), `faturamento só com a Maria; "📒 Na conta: 2 · R$ 100,00" à parte (${stats})`);
await adm.screenshot({ path: `${shots}/01-pedidos.png`, fullPage: true });

console.log('\n2b) 🧾 Comprovante em imagem do pedido do Ronald');
const cardR = adm.locator('.pedido-card', { hasText: 'Mussarela' });
check(await cardR.locator('[data-comprovante]').isVisible() && (await cardR.locator('[data-comprovante]').textContent()).includes('Comprovante para Ronald'), 'pedido de cliente de conta: botão "🧾 Comprovante para Ronald" no card');
check(!(await adm.locator('.pedido-card', { hasText: 'Maria' }).locator('[data-comprovante]').count()), 'pedido de cliente comum: sem esse botão');
await cardR.locator('[data-comprovante]').click();
const img1 = await salvarImg('img-01-comprovante.png');
check(img1.tipo === 'image/png' && img1.w === 900 && img1.h > 700, `imagem PNG gerada (${img1.w}×${img1.h})`);
check(/^comprovante-[A-Z0-9]{6}\.png$/.test(img1.baixar) && img1.conversa.includes(`phone=${RONALD}`), `"⬇️ Baixar imagem" (${img1.baixar}) e "💬 Abrir conversa" com o Ronald`);

console.log('\n3) Balanço do dia: o Ronald fica de fora');
await adm.click('#btn-cadeado');
await adm.fill('#cu-pin', '1234');
await adm.click('#modal-rodape button[type="submit"]');
await adm.waitForSelector('#v-custos:not([hidden])');
await adm.click('[data-cu="tab"][data-v="balanco"]');
await adm.waitForSelector('#cu-bal .cli-card');
let bal = br(await adm.textContent('#cu-bal'));
check(bal.includes('Vendido em produtos (1 pedido)') && bal.includes('2 pedido(s) de cliente de conta') && bal.includes('não entram'), 'balanço: só 1 pedido (Maria) + aviso "📒 2 pedido(s) de cliente de conta… não entram"');
check((await adm.$$('#cu-bal .cli-card')).length === 1, 'só o card da Maria no "pedido por pedido"');

console.log('\n4) 🤝 Contas: conta em aberto com custo, lucro e acréscimo');
await adm.click('[data-cu="tab"][data-v="contas"]');
await adm.waitForSelector('#cu-contas table');
const lista = br(await adm.textContent('#cu-contas'));
check(lista.includes('Ronald Ronald') && lista.includes('R$ 100,00') && lista.includes('R$ 105,00'), 'lista: Ronald · 2 pedidos · R$ 100,00 em aberto · R$ 105,00 com 5%');
await adm.click(`[data-cu="contaVer"][data-tel="${RONALD}"]`);
await adm.waitForSelector('.conta-lista');
const det = br(await adm.textContent('#cu-contas'));
check((await adm.$$('.conta-lista tr')).length === 3, 'os 2 pedidos listados (data, código, o que pediu, valor)');
check(det.includes('Subtotal (2 pedidos) R$ 100,00') && det.includes('Acréscimo da conta (5%) R$ 5,00') && det.includes('Total a cobrar R$ 105,00'), 'subtotal R$ 100,00 + 5% (R$ 5,00) = R$ 105,00');
const custo = Number((det.match(/Custo \(ingredientes e bebidas\) R\$ ([\d.,]+)/) || [])[1]?.replace('.', '').replace(',', '.'));
const lucro = Number((det.match(/Lucro \(produtos \+ acréscimo − custo\) R\$ ([\d.,]+)/) || [])[1]?.replace('.', '').replace(',', '.'));
check(custo > 0 && Math.abs(lucro - (105 - custo)) < 0.02, `custo R$ ${custo} e lucro R$ ${lucro} (= 105 − custo)`);
await adm.screenshot({ path: `${shots}/02-conta-aberta.png`, fullPage: true });
await fb(`await m.setDoc(m.doc(m.db, 'config', 'loja'), { chavePix: '71993695329', pixNome: 'Eduardo Magalhães', pixBanco: 'Nubank' }, { merge: true });`);
await adm.waitForTimeout(800);
await adm.click(`[data-cu="contaImg"][data-tel="${RONALD}"]`);
const img2 = await salvarImg('img-02-extrato-aberto.png');
check(img2.w === 900 && img2.h > 1000 && img2.conversa.includes(`phone=${RONALD}`) && decodeURIComponent(img2.conversa).includes('TOTAL A PAGAR: R$'), `🖼️ Extrato em imagem da conta em aberto (${img2.w}×${img2.h}), com conversa do Ronald`);

console.log('\n5) Extrato para mandar ao Ronald');
await adm.evaluate(() => { window.__abriu = []; window.open = (u) => { window.__abriu.push(u); return null; }; });
await adm.click(`[data-cu="contaExtrato"][data-tel="${RONALD}"]`);
const abriu = await adm.evaluate(() => window.__abriu[0] || '');
const ext = br(decodeURIComponent(abriu.split('text=')[1] || ''));
check(abriu.includes(`phone=${RONALD}`), 'abre o WhatsApp do Ronald');
check(ext.includes('Extrato da conta') && ext.includes('Calabresa') && ext.includes('Mussarela') && ext.includes('Acréscimo da conta (5%): R$ 5,00') && ext.includes('TOTAL A PAGAR: R$ 105,00'), 'extrato: pedidos, acréscimo de 5% e "TOTAL A PAGAR: R$ 105,00"');

console.log('\n6) Fechar a conta');
await adm.click(`[data-cu="contaFechar"][data-tel="${RONALD}"]`);
await adm.click('#cf-ok');
await toastTem(adm, 'fechada');
await adm.waitForTimeout(1200);
ps = await pedidos();
ct = await contas();
const fid = Object.keys(ct.fechamentos || {})[0];
const F = ct.fechamentos[fid];
check(F && F.total === 105 && F.qtd === 2 && Math.abs(F.custo - custo) < 0.02 && Math.abs(F.lucro - lucro) < 0.02 && F.pago === false, `fechamento guardado: total 105, custo ${F?.custo}, lucro ${F?.lucro}, a receber`);
check(ps.filter((x) => x.contaFechamento === fid).length === 2, 'os 2 pedidos marcados como fechados');
const det2 = br(await adm.textContent('#cu-contas'));
check(det2.includes('Nenhum pedido em aberto') && det2.includes('Contas fechadas') && det2.includes('A receber'), 'conta zerada + "Contas fechadas" com "⏳ A receber"');
await adm.click(`[data-cu="contaPago"][data-fech="${fid}"]`);
await adm.waitForFunction(() => document.getElementById('cu-contas').textContent.includes('✅ Pago'));
check(true, '"✅ Marcar como pago" funciona');
await adm.screenshot({ path: `${shots}/03-conta-fechada.png`, fullPage: true });
await adm.click(`[data-cu="contaImg"][data-fech="${fid}"]`);
const img3 = await salvarImg('img-03-extrato-fechado.png');
check(img3.w === 900 && img3.h > 900, `🖼️ Imagem do extrato da conta fechada (${img3.w}×${img3.h})`);

console.log('\n7) Balanço do dia do fechamento: entra o total da conta');
await adm.click('[data-cu="tab"][data-v="balanco"]');
await adm.waitForSelector('.conta-fechada-card');
bal = br(await adm.textContent('#cu-bal'));
const vendaMaria = 50;   // pizza de 50 (sem borda/adicionais)
check(bal.includes('Conta fechada: Ronald Ronald') && bal.includes(`Vendido em produtos (1 pedido + 1 conta fechada) R$ ${reais(vendaMaria + 105)}`), `balanço de hoje: Maria + conta do Ronald (R$ ${reais(vendaMaria + 105)})`);
await adm.screenshot({ path: `${shots}/04-balanco.png`, fullPage: true });

console.log('\n8) Desfazer o fechamento');
await adm.click('[data-cu="tab"][data-v="contas"]');
await adm.waitForSelector(`[data-cu="contaDesfazer"][data-fech="${fid}"]`);   // continua aberta na conta do Ronald
await adm.click(`[data-cu="contaDesfazer"][data-fech="${fid}"]`);
await toastTem(adm, 'desfeito');
await adm.waitForTimeout(1000);
ps = await pedidos();
check(!(await contas()).fechamentos?.[fid] && ps.filter((x) => x.contaFechamento).length === 0, 'pedidos voltam para a conta em aberto');

console.log('\n9) Tirar um pedido da conta / deixar de ser conta');
await adm.click('[data-cu="sair"]');
await adm.click('[data-view="pedidos"]');
const card1 = adm.locator('.pedido-card', { hasText: 'Mussarela' });
await card1.locator('.pc-mais summary').click();
await card1.locator('[data-conta]').click();
await toastTem(adm, 'tirado da conta');
await adm.waitForTimeout(1500);
check((await pedidos()).find((x) => x.id === p2).naConta === false, '"📒 Tirar da conta": o pedido volta ao faturamento do dia e não é marcado de novo');
await adm.click('[data-view="clientes"]');
await adm.locator('tr', { hasText: 'Ronald Ronald' }).click();
await adm.waitForSelector('#cli-conta [data-conta-sair]');
await adm.click('#cli-conta [data-conta-sair]');
await adm.waitForFunction(() => document.getElementById('cli-conta')?.textContent.includes('Tornar cliente de conta'));
await adm.click('#modal [data-fechar]');
await adm.click('[data-view="pedidos"]');
const p4 = await pedir(RONALD, 'Ronald Ronald', [{ id: 'calabresa', nome: 'Calabresa' }]);
await adm.waitForTimeout(2000);
check((await pedidos()).find((x) => x.id === p4).naConta === undefined, 'deixou de ser conta: pedido novo dele entra normal no dia');

check(!erros.length, `sem erros de JavaScript ${erros.join(' | ')}`);
console.log(`\nRESULTADO: ${ok} ok, ${falhas} falha(s)`);
await browser.close();
process.exit(falhas ? 1 : 0);
