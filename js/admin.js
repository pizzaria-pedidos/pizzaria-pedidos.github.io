// =====================================================================
//  Painel de controle (somente admin autenticado)
// =====================================================================
import {
  app, db, configurado, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  onSnapshot, query, where, orderBy, writeBatch, increment, serverTimestamp, Timestamp, deleteField, arrayRemove,
} from './firebase-config.js?v=52';
// Mesma versão do SDK usada em firebase-config.js
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import * as U from './utils.js?v=52';
import { iniciarCustos, pararCustos, sairCustos, abrirCadeado, custosCardapioMudou } from './custos.js?v=52';
import * as C from './contas.js?v=52';
import * as X from './extrato-img.js?v=52';

const { esc, fmtBRL } = U;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const auth = getAuth(app);

const S = {
  user: null,
  loja: U.mesclarLoja(),
  categorias: [], produtos: [], sabores: [], bordas: [], adicionais: [],
  clientes: [], pedidos: [], novos: [],
  view: 'pedidos',
  col: 'categorias',
  cliSort: { col: 'ult', dir: -1 },
  som: U.lsGet('pz_admin_som', true),
  somTipo: U.lsGet('pz_admin_som_tipo', 'padrao'),
  unsubs: [],
  unsubDia: null,
  cfgPreenchida: false,
};

if (!configurado) $('#aviso-config').hidden = false;

// =====================================================================
//  Login
// =====================================================================
const ERROS_LOGIN = {
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'E-mail inválido.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde alguns minutos.',
  'auth/network-request-failed': 'Sem conexão com a internet.',
};
$('#form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  garantirAudio();       // o toque em "Entrar" já libera o som
  pedirNotificacao();    // e pede (uma vez só) para mostrar notificações de pedido novo
  const btn = $('#login-btn');
  btn.disabled = true;
  btn.textContent = 'Entrando…';
  $('#login-erro').textContent = '';
  try {
    await signInWithEmailAndPassword(auth, $('#login-email').value.trim(), $('#login-senha').value);
  } catch (err) {
    $('#login-erro').textContent = ERROS_LOGIN[err.code] || `Não foi possível entrar (${err.code || err.message}).`;
  }
  btn.disabled = false;
  btn.textContent = 'Entrar';
});
$('#btn-sair').addEventListener('click', () => { if (confirm('Sair do painel?')) signOut(auth); });

onAuthStateChanged(auth, (user) => {
  if (user) iniciarPainel(user);
  else {
    pararTudo();
    $('#painel').hidden = true;
    $('#tela-login').hidden = false;
  }
});

function pararTudo() {
  S.unsubs.forEach((u) => u());
  S.unsubs = [];
  S.unsubDia?.();
  S.unsubDia = null;
  S.cfgPreenchida = false;
  pararCustos();
  C.pararContas();
}

function tratarErro(e) {
  console.error(e);
  if (e?.code === 'permission-denied') {
    const av = $('#aviso-permissao');
    av.hidden = false;
    av.innerHTML = `🔒 Sem permissão no banco de dados. Confira se o UID abaixo está no arquivo <b>firestore.rules</b> e se as regras foram publicadas:<br><code>${esc(S.user?.uid)}</code>`;
  } else if (e?.code === 'failed-precondition') {
    U.toast('Índice do Firestore ausente — veja o console do navegador.', 'erro-t');
  }
}

// =====================================================================
//  Inicialização / listeners em tempo real
// =====================================================================
function iniciarPainel(user) {
  pararTudo();
  S.user = user;
  $('#tela-login').hidden = true;
  $('#painel').hidden = false;
  $('#cfg-uid').textContent = user.uid;

  S.unsubs.push(onSnapshot(doc(db, 'config', 'loja'), (s) => {
    S.loja = U.mesclarLoja(s.data());
    $('#menu-nome').textContent = S.loja.nome;
    renderBotaoLoja();
    renderBotaoEntrega();
    renderBotaoTempo();
    if (S.view === 'cardapio') renderCrud();
    if (!S.cfgPreenchida) preencherConfig();
    if (S.view === 'clientes') renderClientes();
  }, tratarErro));

  ['categorias', 'produtos', 'sabores', 'bordas', 'adicionais'].forEach((c) => {
    S.unsubs.push(onSnapshot(collection(db, c), (snap) => {
      S[c] = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(U.porOrdem);
      if (S.view === 'cardapio') renderCrud();
      custosCardapioMudou();
    }, tratarErro));
  });

  S.unsubs.push(onSnapshot(collection(db, 'clientes'), (snap) => {
    // os cadastros com trocadoPara são só o aviso de "número corrigido" (ver abrirCorrigirTel)
    S.clientes = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => !c.trocadoPara);
    if (S.view === 'clientes') renderClientes();
    if (S.view === 'pedidos') renderPedidos();
  }, tratarErro));

  iniciarCustos({ S, tratarErro, abrirModal, fecharModal, mostrarView });
  C.ouvirContas(tratarErro);
  ouvirNovos();
  if (!$('#f-data').value) $('#f-data').value = hojeISO();
  setasData();
  ouvirDia();
  mostrarView((location.hash.slice(1) || 'pedidos').split('/')[0]);
  atualizarAvisoSom();
  renderBotaoSom();
}

const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ---------- Navegação ----------
function mostrarView(v) {
  if (!['pedidos', 'cardapio', 'clientes', 'config'].includes(v)) v = 'pedidos';
  sairCustos();
  S.view = v;
  $$('.view').forEach((el) => (el.hidden = el.id !== `v-${v}`));
  $$('.menu [data-view]').forEach((b) => b.classList.toggle('ativo', b.dataset.view === v));
  history.replaceState(null, '', `#${v}`);
  if (v === 'pedidos') renderPedidos();
  if (v === 'cardapio') renderCrud();
  if (v === 'clientes') renderClientes();
  if (v === 'config') preencherConfig();
  window.scrollTo({ top: 0 });
}
$('#btn-cadeado').addEventListener('click', abrirCadeado);
$('.menu').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (b) mostrarView(b.dataset.view);
});

// =====================================================================
//  Som de alerta (gerado via Web Audio — sem arquivo)
// =====================================================================
let audioCtx = null;
function garantirAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().then(avisoSomDepoisDoToque);
  } catch { /* sem áudio */ }
  avisoSomDepoisDoToque();
}
// A faixa "ativar o som" só some DEPOIS do toque terminar: se sumisse no meio, a tela subia
// e o toque caía em outro botão (ex.: o primeiro toque no 👁️ depois de abrir o painel).
// (nunca por tempo: um cronômetro podia esconder a faixa no meio de OUTRO toque)
function avisoSomDepoisDoToque() {
  document.addEventListener('click', () => setTimeout(atualizarAvisoSom, 0), { once: true });
}
// qualquer toque, clique ou tecla já libera o som (o navegador exige um gesto da pessoa)
['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, () => { garantirAudio(); pedirNotificacao(); }, { passive: true }));
const somLivre = () => !!audioCtx && audioCtx.state === 'running';
function atualizarAvisoSom() {
  // com as notificações do sistema permitidas, o aviso de pedido novo toca mesmo com o som do
  // navegador bloqueado — aí não precisa mostrar faixa nenhuma
  const notifOk = 'Notification' in window && Notification.permission === 'granted';
  const precisa = S.user && S.som && !somLivre() && !notifOk;
  $('#ativar-som').hidden = !precisa;
}
// Notificação do Windows/Android: aparece e toca o som do sistema mesmo sem nenhum toque na tela
// e mesmo com o painel minimizado ou em outra aba.
function pedirNotificacao() {
  try {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().then(atualizarAvisoSom).catch(() => {});
  } catch { /* navegador sem notificações */ }
}
function notificarPedido(p) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const n = new Notification(`🍕 Novo pedido ${U.codigoPedido(p.id)}`, {
      body: `${p.clienteNome}${p.origem === 'balcao' ? ' · 🏪 balcão' : ''}`, tag: `pedido-${p.id}`, renotify: true, requireInteraction: true,
    });
    n.onclick = () => { window.focus(); mostrarView('pedidos'); n.close(); };
  } catch { /* alguns celulares só aceitam notificação por service worker */ }
}
/** Toca uma nota: frequência (Hz), início (s), duração (s), forma da onda, volume */
function nota(freq, inicio, dur, tipo = 'sine', vol = 0.5) {
  const t0 = audioCtx.currentTime + inicio;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = tipo;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(audioCtx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}
// Sons de pedido novo (gerados pelo navegador — não precisa de arquivo de áudio)
const SONS = {
  padrao: { nome: 'Plim-plim (padrão)', tocar: () => [0, 0.22, 0.44, 0.9, 1.12, 1.34].forEach((t, i) => nota(i % 3 === 2 ? 1318 : i % 3 === 1 ? 1046 : 784, t, 0.2, 'triangle', 0.5)) },
  campainha: { nome: 'Campainha (dim-dom)', tocar: () => [0, 1.1].forEach((t) => { nota(659, t, 0.9, 'sine', 0.6); nota(523, t + 0.45, 1.1, 'sine', 0.6); }) },
  sino: { nome: 'Sino', tocar: () => [0, 0.7, 1.4].forEach((t) => { nota(880, t, 1.2, 'sine', 0.5); nota(1760, t, 0.6, 'sine', 0.15); nota(2637, t, 0.3, 'sine', 0.08); }) },
  alarme: { nome: 'Alarme (bem chamativo)', tocar: () => { for (let i = 0; i < 12; i++) nota(i % 2 ? 660 : 990, i * 0.15, 0.13, 'square', 0.25); } },
  bipes: { nome: 'Bipes rápidos', tocar: () => { for (let i = 0; i < 6; i++) nota(1250, i * 0.13 + (i >= 3 ? 0.35 : 0), 0.08, 'sine', 0.55); } },
  melodia: { nome: 'Melodia', tocar: () => [[523, 0], [659, 0.15], [784, 0.3], [1047, 0.45], [784, 0.7], [1047, 0.85]].forEach(([f, t]) => nota(f, t, 0.24, 'triangle', 0.45)) },
};
function tocarAlerta(tipo = S.somTipo, forcar = false) {
  if (!forcar) navigator.vibrate?.([300, 120, 300]);
  if ((!S.som && !forcar) || !audioCtx || audioCtx.state !== 'running') return;
  (SONS[tipo] || SONS.padrao).tocar();
}
function ouvirSom(tipo) {
  garantirAudio();
  const tocar = () => tocarAlerta(tipo, true);
  if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().then(tocar).catch(() => {});
  else setTimeout(tocar, 50);
}
$('#ativar-som').addEventListener('click', () => { garantirAudio(); setTimeout(tocarAlerta, 100); });
function renderBotaoSom() {
  $('#btn-som').textContent = S.som ? `🔔 Som: ${(SONS[S.somTipo] || SONS.padrao).nome.replace(/ \(.*\)/, '')}` : '🔕 Som desligado';
}
$('#btn-som').addEventListener('click', () => {
  garantirAudio();
  abrirModal('🔔 Som de pedido novo', `
    <label class="check" style="margin-bottom:6px"><input type="checkbox" id="som-ligado" ${S.som ? 'checked' : ''}> <b>Tocar som quando chegar pedido</b></label>
    <p class="cu-dica" style="margin-bottom:10px">Escolha o som e toque em ▶ para ouvir. Vale só para <b>este aparelho</b> (o PC e o celular podem ter sons diferentes).</p>
    <div class="lista-sons">${Object.entries(SONS).map(([k, s]) => `
      <div class="som-linha">
        <label class="check"><input type="radio" name="som-tipo" value="${k}" ${S.somTipo === k ? 'checked' : ''}> ${s.nome}</label>
        <button type="button" class="btn btn-sec btn-peq" data-ouvir="${k}">▶ Ouvir</button>
      </div>`).join('')}</div>`,
  '<button type="button" class="btn btn-primario btn-bloco" data-fechar>Pronto</button>');
  const corpo = $('#modal-corpo');
  corpo.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ouvir]');
    if (b) ouvirSom(b.dataset.ouvir);
  });
  corpo.addEventListener('change', (e) => {
    if (e.target.id === 'som-ligado') { S.som = e.target.checked; U.lsSet('pz_admin_som', S.som); }
    if (e.target.name === 'som-tipo') { S.somTipo = e.target.value; U.lsSet('pz_admin_som_tipo', S.somTipo); ouvirSom(S.somTipo); }
    renderBotaoSom();
    atualizarAvisoSom();
  });
});

// =====================================================================
//  Pedidos
// =====================================================================
function ouvirNovos() {
  let pronto = false;
  S.unsubs.push(onSnapshot(
    query(collection(db, 'pedidos'), where('status', '==', 'novo')),
    { includeMetadataChanges: true },
    (snap) => {
      S.novos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      marcarContas(S.novos);
      const n = S.novos.length;
      $('#badge-novos').hidden = !n;
      $('#badge-novos').textContent = n;
      document.title = n ? `(${n}) Novo pedido! — Painel` : 'Painel da pizzaria';
      if (!pronto) {
        if (!snap.metadata.fromCache) pronto = true; // ignora o que já existia ao abrir
        return;
      }
      const chegaram = snap.docChanges().filter((c) => c.type === 'added').map((c) => ({ id: c.doc.id, ...c.doc.data() }));
      if (chegaram.length) {
        tocarAlerta();
        const p = chegaram[0];
        // som bloqueado pelo navegador, ou painel minimizado/em outra aba: notificação do sistema (com som)
        if (!somLivre() || document.hidden) notificarPedido(p);
        U.toast(`🍕 Novo pedido ${U.codigoPedido(p.id)} — ${p.clienteNome}`);
      }
    },
    tratarErro,
  ));
}

function ouvirDia() {
  S.unsubDia?.();
  const valor = $('#f-data').value || hojeISO();
  const [y, m, d] = valor.split('-').map(Number);
  const ini = new Date(y, m - 1, d);
  const fim = new Date(y, m - 1, d + 1);
  S.pedidos = [];
  renderPedidos(true);
  S.unsubDia = onSnapshot(
    query(
      collection(db, 'pedidos'),
      where('criadoEm', '>=', Timestamp.fromDate(ini)),
      where('criadoEm', '<', Timestamp.fromDate(fim)),
      orderBy('criadoEm', 'desc'),
    ),
    (snap) => {
      S.pedidos = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
      marcarContas(S.pedidos);
      S.pedidosOk = true;
      renderPedidos();
    },
    tratarErro,
  );
}
$('#f-data').addEventListener('change', () => { S.pedidosOk = false; ouvirDia(); setasData(); });
// ◀ ▶ trocar de dia sem abrir o calendário (o ▶ para no dia de hoje) + "Hoje" para voltar
function setasData() {
  const v = $('#f-data').value || hojeISO();
  $('#f-data-prox').disabled = v >= hojeISO();
  $('#f-data-hoje').hidden = v === hojeISO();
}
function mudarDia(n) {
  const [a, m, d] = ($('#f-data').value || hojeISO()).split('-').map(Number);
  const x = new Date(a, m - 1, d + n);
  const iso = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (iso > hojeISO()) return;
  $('#f-data').value = iso;
  $('#f-data').dispatchEvent(new Event('change'));
}
$('#f-data-ant').addEventListener('click', () => mudarDia(-1));
$('#f-data-prox').addEventListener('click', () => mudarDia(1));
$('#f-data-hoje').addEventListener('click', () => { $('#f-data').value = hojeISO(); $('#f-data').dispatchEvent(new Event('change')); });
$('#f-status').addEventListener('change', () => renderPedidos());

function itensHTML(itens) {
  return `<ul class="pc-itens">${itens.map((it) => {
    // grifos para achar rápido: sabores em amarelo, borda em vermelho, observação em azul
    const det = [];
    if (it.sabores?.length) det.push(`<span class="det">Sabores: ${it.sabores.map((s) => `<mark class="sabor">${esc(s.nome)}</mark>`).join(' ')}</span>`);
    if (it.borda) det.push(`<span class="det">Borda: <mark class="borda">${esc(it.borda.nome)}</mark></span>`);
    if (it.adicionais?.length) det.push(`<span class="det">${esc(`Adicionais: ${it.adicionais.map((a) => `${a.qtd}x ${a.nome}`).join(', ')}`)}</span>`);
    if (it.sache) det.push(`<span class="det"><mark class="sache${it.sache === 'nenhum' ? ' sache-nao' : ''}">🧴 ${esc(U.textoSache(it.sache))}</mark></span>`);
    if (it.obs) det.push(`<span class="det"><mark class="obs">⚠️ Obs: ${esc(it.obs)}</mark></span>`);
    return `<li><b>${it.qtd}x ${esc(it.nome)}</b> — ${fmtBRL(it.total)}${det.join('')}</li>`;
  }).join('')}</ul>`;
}
function enderecoTexto(p) {
  if (p.tipo !== 'entrega' || !p.endereco) return '🏃 Retirada no local';
  const e = p.endereco;
  return `🛵 ${e.rua ? `${e.rua}, ${e.numero} — ${e.bairro}` : `${e.bairro}, nº ${e.numero}`}${e.complemento ? ` · ${e.complemento}` : ''}${e.referencia ? ` · Ref.: ${e.referencia}` : ''}`;
}
/** 🪙 linha do troco no card: "Paga com R$ 50,00 → dar R$ 2,00 de troco" */
function trocoHTML(p) {
  const t = U.trocoDe(p);
  if (t === null) return '';
  if (t < 0) return `<div class="pc-troco pc-troco-erro">⚠️ Disse que paga com <b>${fmtBRL(p.troco)}</b>, menos que o total (${fmtBRL(U.valorRecebido(p))}). Confira com o cliente.</div>`;
  return `<div class="pc-troco">🪙 Dar de troco: <b class="pc-troco-v">${fmtBRL(t)}</b> <small>(paga com ${fmtBRL(p.troco)})</small></div>`;
}
function pagamentoTexto(p) {
  // com troco informado, o valor aparece na linha 🪙 "Dar de troco" logo abaixo (trocoHTML)
  if (p.pagamento === 'dinheiro') return `💵 Dinheiro${p.troco ? '' : ' (sem troco)'}`;
  return `${p.pagamento === 'pix' ? '⚡' : '💳'} ${U.PAGAMENTOS[p.pagamento] || p.pagamento}${U.taxaCartaoDe(p) ? ` (taxa do cartão ${fmtBRL(U.taxaCartaoDe(p))})` : ''}`;
}

const apelidoDe = (tel) => (S.clientes.find((c) => c.id === tel)?.apelido || '').trim();
const apelidoHTML = (tel) => (apelidoDe(tel) ? ` <span class="apelido">“${esc(apelidoDe(tel))}”</span>` : '');

/**
 * Só no painel: qual pedido deste cliente é este (1º, 2º, 8º…), desde quando
 * ele compra e quanto já gastou. A posição vem da lista dos últimos pedidos
 * que fica no cadastro do cliente (mais novo primeiro).
 */
function historicoClienteHTML(tel, pedidoId) {
  const c = S.clientes.find((x) => x.id === tel);
  if (!c) return '';
  const n = c.totalPedidos || 0;
  const i = (c.ultimosPedidos || []).indexOf(pedidoId);
  const ordem = Math.max(1, i >= 0 ? n - i : n);
  if (ordem === 1) return '<div class="pc-hist"><span class="tag tag-novo">🆕 Cliente novo · 1º pedido</span></div>';
  const desde = U.fmtMesAno(U.toDate(c.primeiroPedidoEm) || U.toDate(c.criadoEm));
  return `<div class="pc-hist">${etiqueta(c).html} <span>⭐ ${ordem}º pedido${desde ? ` · cliente desde ${desde}` : ''} · já gastou ${fmtBRL(c.totalGasto || 0)}</span></div>`;
}

// ---------- Tempo desde que o pedido foi feito (só pedidos em andamento) ----------
// Cronômetro: corre desde que o pedido chega até você tocar em "✅ Pedido pronto"
const AGUARDANDO = ['novo', 'preparo'];
/** "40 a 60 minutos" → 60 · "1h30" → 90 · "1 hora" → 60 · texto vazio → 0 */
function minutosMax(txt) {
  const s = U.norm(txt);
  let max = 0, x;
  const re = /(\d+)\s*(?:h|hora|horas)\s*(\d+)?|(\d+)/g;
  while ((x = re.exec(s))) max = Math.max(max, x[1] ? Number(x[1]) * 60 + Number(x[2] || 0) : Number(x[3]));
  return max;
}
/** milissegundos → "12:34" (min:seg) ou "1:02:03" (h:min:seg) */
function relogio(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), seg = t % 60;
  const dd = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${dd(m)}:${dd(seg)}` : `${m}:${dd(seg)}`;
}
function atualizarEsperas() {
  document.querySelectorAll('[data-desde]').forEach((el) => {
    const passou = Date.now() - Number(el.dataset.desde);
    const min = passou / 60000;
    const limite = minutosMax(U.tempoEspera(S.loja, el.dataset.tipo));
    el.classList.toggle('alerta', !!limite && min >= limite * 0.8 && min <= limite);
    el.classList.toggle('atrasado', !!limite && min > limite);
    el.textContent = `⏱️ ${relogio(passou)}${limite && min > limite ? ' · atrasado' : ''}`;
  });
}
setInterval(atualizarEsperas, 1000);

/** Duração entre duas datas, em min:seg */
const duracao = (a, b) => relogio(b - a);
/** Tempos registrados: quanto levou para ficar pronto e quando o cliente foi avisado */
function temposHTML(p) {
  const c = U.toDate(p.criadoEm), pr = U.toDate(p.prontoEm), inf = U.toDate(p.informadoEm), co = U.toDate(p.concluidoEm);
  if (!c || (!pr && !inf && !co)) return '';
  const partes = [];
  if (pr) partes.push(`✅ ficou pronto em <b>${duracao(c, pr)}</b>`);
  if (inf) partes.push(`📲 cliente avisado às <b>${U.fmtHoraMin(inf)}</b>`);
  else if (co && !pr) partes.push(`🏁 concluído em <b>${duracao(c, co)}</b>`);
  return `<div class="pc-tempos">${partes.join(' · ')}</div>`;
}
/** Link do WhatsApp do cliente já com a mensagem de "pedido pronto" */
function linkInformar(p) {
  const nome = apelidoDe(p.clienteTel) || String(p.clienteNome || '').split(' ')[0];
  const msg = U.mensagemPronto(S.loja, p, { nome, codigo: U.codigoPedido(p.id) });
  return linkZap(p.clienteTel, msg);
}
// No computador: abre direto o WhatsApp Web e SEMPRE na mesma aba ("whatsapp"), em vez de
// uma aba nova a cada aviso. No celular: o link de sempre, que abre o aplicativo.
const NO_PC = !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
function linkZap(tel, msg = '') {
  if (!NO_PC) return U.linkWhats(tel, msg);
  const num = String(tel || '').replace(/\D/g, '');
  return `https://web.whatsapp.com/send?phone=${num}${msg ? `&text=${encodeURIComponent(msg)}` : ''}`;
}
// sem rel="noopener": com ele o navegador não reaproveita a aba pelo nome
const alvoZap = () => (NO_PC ? 'target="whatsapp"' : 'target="_blank" rel="noopener"');

function pedidoHTML(p, comAcoes = true) {
  const fluxo = U.fluxoStatus(p.tipo);
  const opcoes = [...fluxo, 'cancelado']
    .map((st) => `<option value="${st}" ${st === p.status ? 'selected' : ''}>${U.STATUS[st].nome}</option>`).join('');
  const correndo = AGUARDANDO.includes(p.status) && !U.toDate(p.prontoEm) && U.toDate(p.criadoEm);
  // 1 botão principal: ✅ Pedido pronto → 📲 Informar cliente → (concluído) avisar de novo
  let principal = '';
  if (AGUARDANDO.includes(p.status)) {
    principal = `<button type="button" class="btn btn-pronto" data-pronto="${esc(p.id)}">✅ Pedido pronto</button>`;
  } else if (['saiu', 'pronto'].includes(p.status) && !p.clienteTel) {
    // balcão sem WhatsApp: não tem para quem mandar mensagem, só concluir
    principal = `<button type="button" class="btn btn-pronto" data-avancar="${esc(p.id)}" data-para="concluido">🏁 Entregue ao cliente</button>`;
  } else if (['saiu', 'pronto'].includes(p.status)) {
    principal = `<a class="btn btn-whats" data-informar="${esc(p.id)}" href="${esc(linkInformar(p))}" ${alvoZap()}>📲 Informar cliente</a>`;
  } else if (p.status === 'concluido' && p.clienteTel) {
    principal = `<a class="btn btn-sec btn-peq" data-reavisar="${esc(p.id)}" href="${esc(linkInformar(p))}" ${alvoZap()}>📲 Avisar de novo</a>`;
  }
  return `<article class="pedido-card ${esc(p.status)}">
    <div class="pc-topo">
      <span class="pc-num">${U.codigoPedido(p.id)}</span>${p.origem === 'balcao' ? '<span class="tag tag-balcao">🏪 Balcão</span>' : ''}${p.naConta ? `<span class="tag tag-conta">📒 ${p.contaFechamento ? 'Conta fechada' : 'Conta'}</span>` : ''}
      <span class="pc-hora">${U.fmtHoraMin(U.toDate(p.criadoEm))}${comAcoes ? '' : ` · ${U.fmtData(U.toDate(p.criadoEm))}`}</span>
      <span class="status st-${esc(p.status)}">${U.STATUS[p.status]?.nome || esc(p.status)}</span>
    </div>
    ${comAcoes && correndo ? `<div class="pc-espera" data-desde="${U.toDate(p.criadoEm).getTime()}" data-tipo="${esc(p.tipo)}"></div>` : ''}
    ${temposHTML(p)}
    <div class="pc-cliente">${esc(p.clienteNome)}${p.clienteTel ? `${apelidoHTML(p.clienteTel)} <small>${U.fmtTel(p.clienteTel)}</small>` : ' <small>(sem WhatsApp)</small>'}</div>
    ${comAcoes && p.clienteTel ? historicoClienteHTML(p.clienteTel, p.id) : ''}
    <div class="pc-bloco">${esc(enderecoTexto(p))}</div>
    ${itensHTML(p.itens || [])}
    ${p.editado ? `<div class="pc-editado">✏️ Pedido editado no painel · total antes ${fmtBRL(p.editado.totalAntes)}</div>` : ''}
    <div class="pc-bloco">${esc(pagamentoTexto(p))}${trocoHTML(p)}</div>
    <div class="pc-total${p.ajuste ? ' riscado' : ''}"><span>Total${p.taxaEntrega || U.taxaCartaoDe(p) ? ` <small style="font-weight:600">(${[p.taxaEntrega ? `entrega ${fmtBRL(p.taxaEntrega)}` : '', U.taxaCartaoDe(p) ? `cartão ${fmtBRL(U.taxaCartaoDe(p))}` : ''].filter(Boolean).join(' · ')})</small>` : ''}</span><span>${fmtBRL(p.total)}</span></div>
    ${p.ajuste ? `<div class="pc-ajuste"><span>💸 Recebido</span><span>${fmtBRL(U.valorRecebido(p))}</span></div>
    <small class="pc-ajuste-det">${U.descontoAjuste(p) >= 0 ? 'Desconto de' : 'Recebeu a mais'} ${fmtBRL(Math.abs(U.descontoAjuste(p)))}${p.ajuste.motivo ? ` · ${esc(p.ajuste.motivo)}` : ''}</small>` : ''}
    ${comAcoes ? `<div class="pc-acoes">${principal}${p.naConta && p.clienteTel && p.status !== 'cancelado' ? `<button type="button" class="btn btn-sec btn-peq btn-comprovante" data-comprovante="${esc(p.id)}">🧾 Comprovante para ${esc(apelidoDe(p.clienteTel) || String(p.clienteNome || '').split(' ')[0])}</button>` : ''}</div>
    <details class="pc-mais"><summary>⋯ Mais opções</summary>
      <label class="campo"><span>Mudar status / cancelar</span><select data-status="${esc(p.id)}" aria-label="Mudar status">${opcoes}</select></label>
      ${p.contaFechamento ? '' : `<button type="button" class="btn btn-sec btn-peq" data-editar="${esc(p.id)}">✏️ Editar pedido (borda, itens, obs.)</button>`}
      <button type="button" class="btn btn-sec btn-peq" data-ajustar="${esc(p.id)}">💸 ${p.ajuste ? 'Mudar o ajuste de valor' : 'Ajustar valor'}</button>
      ${p.clienteTel ? `<a class="link" href="${esc(linkZap(p.clienteTel))}" ${alvoZap()}>Conversar no WhatsApp (sem mensagem)</a>
      <button type="button" class="link" data-corrigir-tel="${esc(p.clienteTel)}">📱 Corrigir o número do cliente</button>` : ''}
      ${p.clienteTel && !p.contaFechamento ? `<button type="button" class="link" data-conta="${esc(p.id)}">${p.naConta ? '📒 Tirar da conta (entra no balanço do dia)' : '📒 Lançar na conta (sai do balanço do dia)'}</button>` : ''}
      <button type="button" class="link link-perigo" data-excluir="${esc(p.id)}">🗑️ Excluir pedido</button>
    </details>` : ''}
  </article>`;
}

/** Média de tempo até "pronto" dos pedidos que já ficaram prontos */
function preparoMedio(lista) {
  const ts = lista.map((p) => [U.toDate(p.criadoEm), U.toDate(p.prontoEm)]).filter(([c, pr]) => c && pr).map(([c, pr]) => pr - c);
  if (!ts.length) return '—';
  const media = ts.reduce((a, b) => a + b, 0) / ts.length;
  return duracao(0, media);
}

// ---------- 👁️ Esconder os valores (R$) da tela de Pedidos — vale só neste aparelho ----------
let ocultar = U.lsGet('pz_ocultar_valores', false);
const RS = /R\$[\s\u00a0]*-?[\d.]+,\d{2}/g;
function mascararValores() {
  const v = $('#v-pedidos');
  if (!v) return;
  v.classList.toggle('valores-ocultos', ocultar);
  const b = $('#btn-olho');
  if (b) { b.textContent = ocultar ? '🙈' : '👁️'; b.setAttribute('aria-pressed', String(ocultar)); b.title = ocultar ? 'Mostrar os valores (R$)' : 'Esconder os valores (R$) desta tela'; }
  if (!ocultar) return;
  // (atenção: RS tem a flag "g"; usar .test() com ela pulava valores alternados — por isso o teste é sem "g")
  const TEM = new RegExp(RS.source);
  const w = document.createTreeWalker(v, NodeFilter.SHOW_TEXT);
  const nos = [];
  while (w.nextNode()) if (TEM.test(w.currentNode.nodeValue)) nos.push(w.currentNode);
  nos.forEach((n) => { n.nodeValue = n.nodeValue.replace(RS, 'R$ •••'); });
}
$('#btn-olho').addEventListener('click', () => {
  ocultar = !ocultar;
  U.lsSet('pz_ocultar_valores', ocultar);
  renderPedidos();   // redesenha com os valores (ou escondidos)
  mascararValores();
});

function renderPedidos(carregando = false) {
  if (S.view !== 'pedidos') return;
  const validos = S.pedidos.filter((p) => p.status !== 'cancelado' && !C.foraDoDia(p));
  const fat = validos.reduce((t, p) => t + U.valorRecebido(p), 0);
  const naConta = S.pedidos.filter((p) => p.status !== 'cancelado' && C.foraDoDia(p));
  $('#stats').innerHTML = `
    <div class="stat"><small>Pedidos</small><strong>${validos.length}</strong></div>
    <div class="stat"><small>Faturamento</small><strong>${fmtBRL(fat)}</strong></div>
    <div class="stat"><small>Ticket médio</small><strong>${fmtBRL(validos.length ? fat / validos.length : 0)}</strong></div>
    <div class="stat"><small>⏱️ Preparo médio</small><strong>${preparoMedio(validos)}</strong></div>
    ${naConta.length ? `<div class="stat stat-conta"><small>📒 Na conta (fora do faturamento)</small><strong>${naConta.length} · ${fmtBRL(naConta.reduce((t, p) => t + U.valorRecebido(p), 0))}</strong></div>` : ''}`;
  const filtro = $('#f-status').value;
  const lista = S.pedidos.filter((p) => !filtro || p.status === filtro);
  const el = $('#lista-pedidos-admin');
  if (carregando || !S.pedidosOk) {
    el.innerHTML = '<span class="sk sk-card"></span><span class="sk sk-card"></span>';
    mascararValores();
    return;
  }
  el.innerHTML = lista.length
    ? lista.map((p) => pedidoHTML(p)).join('')
    : `<p class="vazio"><span class="emoji">🍕</span>${filtro ? 'Nenhum pedido com esse status.' : 'Nenhum pedido neste dia ainda.'}</p>`;
  atualizarEsperas();
  mascararValores();
}

async function mudarStatus(id, novo, extra = {}) {
  const p = S.pedidos.find((x) => x.id === id);
  if (!p || p.status === novo) return;
  if (novo === 'cancelado' && !confirm(`Cancelar o pedido ${U.codigoPedido(p.id)} de ${p.clienteNome}?`)) {
    renderPedidos();
    return;
  }
  const batch = writeBatch(db);
  // registra a hora em que ficou pronto e em que foi concluído (para saber quanto tempo levou)
  const upd = { status: novo, atualizadoEm: serverTimestamp(), ...extra };
  if (['saiu', 'pronto'].includes(novo) && !p.prontoEm) upd.prontoEm = serverTimestamp();
  if (novo === 'concluido' && !p.concluidoEm) upd.concluidoEm = serverTimestamp();
  batch.update(doc(db, 'pedidos', id), upd);
  // pedido cancelado não conta nas estatísticas do cliente
  const cli = p.clienteTel ? doc(db, 'clientes', p.clienteTel) : null;   // balcão sem WhatsApp não tem cadastro
  if (!cli) { /* nada a ajustar no cliente */ } else if (novo === 'cancelado' && p.status !== 'cancelado') {
    batch.set(cli, { totalPedidos: increment(-1), totalGasto: increment(-(p.total || 0)) }, { merge: true });
  } else if (p.status === 'cancelado' && novo !== 'cancelado') {
    batch.set(cli, { totalPedidos: increment(1), totalGasto: increment(p.total || 0) }, { merge: true });
  }
  try {
    await batch.commit();
    U.toast(`Pedido ${U.codigoPedido(p.id)} → ${U.STATUS[novo].nome}`);
  } catch (e) {
    tratarErro(e);
    U.toast('Não foi possível atualizar o status.', 'erro-t');
  }
}
$('#lista-pedidos-admin').addEventListener('click', (e) => {
  const pr = e.target.closest('[data-pronto]');
  if (pr) {
    const p = S.pedidos.find((x) => x.id === pr.dataset.pronto);
    if (p) mudarStatus(p.id, p.tipo === 'retirada' ? 'pronto' : 'saiu'); // para o cronômetro (grava prontoEm)
    return;
  }
  // o link já abre o WhatsApp com a mensagem; aqui só marca como avisado/concluído
  const inf = e.target.closest('[data-informar]');
  if (inf) { mudarStatus(inf.dataset.informar, 'concluido', { informadoEm: serverTimestamp() }); return; }
  const ed = e.target.closest('[data-editar]');
  if (ed) { abrirEditar(ed.dataset.editar); return; }
  const tf = e.target.closest('[data-corrigir-tel]');
  if (tf) { abrirCorrigirTel(tf.dataset.corrigirTel); return; }
  const aj = e.target.closest('[data-ajustar]');
  if (aj) { abrirAjuste(aj.dataset.ajustar); return; }
  const ex = e.target.closest('[data-excluir]');
  if (ex) { confirmarExcluirPedido(ex.dataset.excluir); return; }
  const cp = e.target.closest('[data-comprovante]');
  if (cp) { enviarComprovante(cp.dataset.comprovante, cp); return; }
  const ct = e.target.closest('[data-conta]');
  if (ct) { alternarConta(ct.dataset.conta); return; }
  const b = e.target.closest('[data-avancar]');
  if (b) mudarStatus(b.dataset.avancar, b.dataset.para);
});

// ---------- 🗑️ Excluir pedido (pedidos de teste, lançados por engano) ----------
// Apaga o pedido e o custo gravado dele; se o cliente tem cadastro, desconta das estatísticas dele.
function confirmarExcluirPedido(id) {
  const p = S.pedidos.find((x) => x.id === id);
  if (!p) return;
  abrirModal(`🗑️ Excluir pedido ${U.codigoPedido(p.id)}`, `
    <p style="margin-bottom:12px">Excluir o pedido de <b>${esc(p.clienteNome)}</b> · ${U.fmtHoraMin(U.toDate(p.criadoEm))} · ${fmtBRL(p.total)}?</p>
    <p class="cu-dica" style="margin-bottom:12px">Use para <b>pedido de teste</b> ou lançado por engano: ele some da lista, do faturamento e do Balanço${p.clienteTel ? ' e é descontado do histórico do cliente' : ''}. Para pedido de verdade que não foi feito, prefira <b>Cancelado</b> (fica registrado).</p>
    <p class="erro" id="ex-erro"></p>
    <p style="font-weight:800;color:var(--erro)">Isso não pode ser desfeito.</p>`,
  `<button type="button" class="btn btn-sec" data-fechar>Voltar</button>
   <button type="button" class="btn btn-perigo" id="ex-ok">🗑️ Excluir definitivamente</button>`);
  $('#ex-ok').addEventListener('click', async (e) => {
    e.target.disabled = true;
    e.target.textContent = 'Excluindo…';
    const b = writeBatch(db);
    b.delete(doc(db, 'pedidos', p.id));
    b.delete(doc(db, 'custosPedidos', p.id));
    // cliente cadastrado: tira o pedido das contas dele (pedido cancelado já tinha sido descontado)
    if (p.clienteTel && S.clientes.some((c) => c.id === p.clienteTel)) {
      const upd = { ultimosPedidos: arrayRemove(p.id) };
      if (p.status !== 'cancelado') Object.assign(upd, { totalPedidos: increment(-1), totalGasto: increment(-(p.total || 0)) });
      b.update(doc(db, 'clientes', p.clienteTel), upd);
    }
    try {
      await b.commit();
      fecharModal();
      U.toast(`Pedido ${U.codigoPedido(p.id)} excluído`);
    } catch (err) {
      tratarErro(err);
      $('#ex-erro').textContent = 'Não foi possível excluir. Confira a internet e tente de novo.';
      e.target.disabled = false;
      e.target.textContent = '🗑️ Excluir definitivamente';
    }
  });
}

// ---------- 💸 Ajustar valor (desconto, cortesia, divergência…) ----------
// O pedido original (itens e total) fica intacto; o ajuste é guardado à parte em pedidos/{id}.ajuste
// e entra no faturamento e no Balanço (a venda cai, o custo continua o mesmo).
function abrirAjuste(id) {
  const p = S.pedidos.find((x) => x.id === id);
  if (!p) return;
  abrirModal(`💸 Ajustar valor · ${U.codigoPedido(p.id)}`, `
    <p class="cu-dica" style="margin-bottom:12px">Use quando o cliente pagou um valor diferente do pedido (desconto, cortesia, erro…). O pedido continua guardado como foi feito; o <b>faturamento</b> e o <b>Balanço</b> passam a usar o valor recebido.</p>
    <form id="form-ajuste" novalidate>
      <div class="cu-item" style="margin-bottom:12px"><span>Total do pedido</span><b>${fmtBRL(p.total)}</b></div>
      <label class="campo"><span>Valor que você recebeu (R$)</span>
        <input class="input" name="recebido" inputmode="decimal" required value="${p.ajuste ? esc(String(p.ajuste.recebido).replace('.', ',')) : ''}" placeholder="Ex.: 65,76"></label>
      <p class="cu-dica" id="aj-dif"></p>
      <label class="campo"><span>Motivo (opcional)</span>
        <input class="input" name="motivo" maxlength="60" value="${esc(p.ajuste?.motivo || '')}" placeholder="Ex.: divergência no pedido"></label>
      <p class="erro" id="aj-erro" role="alert"></p>
    </form>`,
  `${p.ajuste ? '<button type="button" class="btn btn-sec" id="aj-tirar">Tirar ajuste</button>' : '<button type="button" class="btn btn-sec" data-fechar>Cancelar</button>'}
   <button type="submit" form="form-ajuste" class="btn btn-primario">Salvar ajuste</button>`);
  const f = $('#form-ajuste');
  const dif = () => {
    const v = U.parseMoney(f.elements.recebido.value);
    const d = U.round2(p.total - v);
    $('#aj-dif').innerHTML = f.elements.recebido.value.trim() && v >= 0
      ? (d > 0 ? `Desconto de <b>${fmtBRL(d)}</b>` : d < 0 ? `Recebeu <b>${fmtBRL(-d)}</b> a mais` : 'Igual ao total do pedido')
      : '';
  };
  f.elements.recebido.addEventListener('input', () => { $('#aj-erro').textContent = ''; dif(); });
  dif();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const txt = f.elements.recebido.value.trim();
    const v = U.round2(U.parseMoney(txt));
    if (!txt || !(v >= 0)) { $('#aj-erro').textContent = 'Digite o valor recebido. Ex.: 65,76'; f.elements.recebido.focus(); return; }
    if (v === U.round2(p.total)) { $('#aj-erro').textContent = 'É igual ao total do pedido. Para desfazer um ajuste, use "Tirar ajuste".'; return; }
    try {
      await updateDoc(doc(db, 'pedidos', p.id), {
        ajuste: { recebido: v, desconto: U.round2(p.total - v), motivo: f.elements.motivo.value.trim().slice(0, 60), em: serverTimestamp() },
      });
      fecharModal();
      U.toast(`Ajuste salvo: recebido ${fmtBRL(v)} ✓`);
    } catch (err) { tratarErro(err); U.toast('Erro ao salvar o ajuste.', 'erro-t'); }
  });
  $('#aj-tirar')?.addEventListener('click', async () => {
    if (!confirm('Tirar o ajuste? O pedido volta a contar pelo total original.')) return;
    try {
      await updateDoc(doc(db, 'pedidos', p.id), { ajuste: deleteField() });
      fecharModal();
      U.toast('Ajuste removido ✓');
    } catch (err) { tratarErro(err); U.toast('Erro ao tirar o ajuste.', 'erro-t'); }
  });
  setTimeout(() => f.elements.recebido.focus(), 50);
}

// ---------- ✏️ Editar pedido (cliente esqueceu a borda, trocou a bebida…) ----------
// Mexe nos itens do próprio pedido: borda, adicionais, quantidade, observação, tirar ou
// acrescentar item. O preço da pizza que o cliente pagou fica o mesmo; só soma/tira a
// diferença da borda e dos adicionais. O total, o histórico do cliente e o custo
// (recalculado no Balanço) acompanham. Fica marcado "✏️ Editado" com o total de antes.
const precoBaseItem = (it) => U.round2((it.precoUnit || 0) - (it.borda?.preco || 0) - (it.adicionais || []).reduce((t, a) => t + (a.preco || 0) * (a.qtd || 0), 0));
function recalcItem(it) {
  it.precoUnit = U.round2(it.base + (it.borda?.preco || 0) + (it.adicionais || []).reduce((t, a) => t + (a.preco || 0) * (a.qtd || 0), 0));
  it.total = U.round2(it.precoUnit * it.qtd);
}
function abrirEditar(id) {
  const p = S.pedidos.find((x) => x.id === id);
  if (!p) return;
  if (p.contaFechamento) { U.toast('Este pedido está numa conta já fechada. Desfaça o fechamento em 🔒 → 🤝 Contas para editar.', 'erro-t'); return; }
  const ED = (p.itens || []).map((it) => ({ ...it, borda: it.borda ? { ...it.borda } : null, adicionais: (it.adicionais || []).map((a) => ({ ...a })), base: precoBaseItem(it) }));
  const simples = S.produtos.filter((x) => x.tipo !== 'pizza' && x.preco > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  abrirModal(`✏️ Editar pedido ${U.codigoPedido(p.id)}`, `
    <p class="cu-dica" style="margin-bottom:12px">Use quando o cliente esqueceu algo (ex.: a borda) e já pagou por ele. O preço da pizza continua o mesmo; o total muda só com o que você mexer.</p>
    <div id="ed-itens"></div>
    ${simples.length ? `<div class="ed-add"><select class="input" id="ed-novo" aria-label="Acrescentar item"><option value="">➕ Acrescentar item (bebida, etc.)…</option>
      ${simples.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)} — ${fmtBRL(x.preco)}</option>`).join('')}</select></div>` : ''}
    <div class="ed-total" id="ed-total"></div>
    ${p.ajuste ? `<p class="cu-dica">💸 Este pedido tem ajuste de valor (recebido ${fmtBRL(U.valorRecebido(p))}). O ajuste continua; se o valor recebido mudou, corrija depois em "💸 Mudar o ajuste".</p>` : ''}
    <p class="erro" id="ed-erro" role="alert"></p>`,
  `<button type="button" class="btn btn-sec" data-fechar>Cancelar</button>
   <button type="button" class="btn btn-primario" id="ed-ok">Salvar alterações</button>`);
  const sub = () => U.round2(ED.reduce((t, it) => t + it.total, 0));
  const desenhar = () => {
    $('#ed-itens').innerHTML = ED.map((it, i) => {
      const prod = S.produtos.find((x) => x.id === it.produtoId);
      const pizza = it.tipo === 'pizza';
      const bordas = S.bordas.filter((b) => (b.disponivel !== false || b.id === it.borda?.id) && !(!b.preco && /sem borda/i.test(b.nome)));
      const adics = S.adicionais.filter((a) => a.disponivel !== false || it.adicionais.some((x) => x.id === a.id));
      return `<div class="ed-item" data-i="${i}">
        <div class="ed-topo"><b>${esc(it.nome)}</b><span>${fmtBRL(it.total)}</span></div>
        ${it.sabores?.length ? `<div class="det">Sabores: ${it.sabores.map((s2) => `<mark class="sabor">${esc(s2.nome)}</mark>`).join(' ')}</div>` : ''}
        <div class="ed-linha"><span>Quantidade</span>
          <span class="ed-qtd"><button type="button" class="btn-icone" data-ed="menos" data-i="${i}" aria-label="Menos">−</button><b>${it.qtd}</b><button type="button" class="btn-icone" data-ed="mais" data-i="${i}" aria-label="Mais">+</button></span>
          <button type="button" class="link link-perigo" data-ed="tirar" data-i="${i}">Tirar item</button></div>
        ${pizza && prod?.usaBordas !== false && bordas.length ? `<label class="campo"><span>Borda</span><select class="input" data-ed="borda" data-i="${i}">
          <option value="">Sem borda</option>${bordas.map((b) => `<option value="${esc(b.id)}" ${b.id === it.borda?.id ? 'selected' : ''}>${esc(b.nome)} (+${fmtBRL(b.id === it.borda?.id ? it.borda.preco : b.preco)})</option>`).join('')}</select></label>` : ''}
        ${pizza && prod?.usaAdicionais !== false && adics.length ? `<div class="campo"><span>Adicionais</span>${adics.map((a) => {
          const q = it.adicionais.find((x) => x.id === a.id)?.qtd || 0;
          return `<div class="ed-linha ed-adic"><span>${esc(a.nome)} <small>(+${fmtBRL(a.preco)})</small></span><span class="ed-qtd"><button type="button" class="btn-icone" data-ed="adMenos" data-i="${i}" data-a="${esc(a.id)}" aria-label="Menos ${esc(a.nome)}">−</button><b>${q}</b><button type="button" class="btn-icone" data-ed="adMais" data-i="${i}" data-a="${esc(a.id)}" aria-label="Mais ${esc(a.nome)}">+</button></span></div>`;
        }).join('')}</div>` : ''}
        <label class="campo"><span>Observação</span><input class="input" data-ed="obs" data-i="${i}" maxlength="140" value="${esc(it.obs || '')}" placeholder="Ex.: sem cebola"></label>
      </div>`;
    }).join('') || '<p class="vazio">Nenhum item. Acrescente um item ou cancele o pedido em "Mudar status".</p>';
    const novoTotal = U.round2(sub() + (p.taxaEntrega || 0) + U.taxaCartaoDe(p));
    const d = U.round2(novoTotal - p.total);
    $('#ed-total').innerHTML = `<div class="cu-item"><span>Total antes</span><b>${fmtBRL(p.total)}</b></div>
      <div class="cu-item"><span>Total novo${p.taxaEntrega || U.taxaCartaoDe(p) ? ` <small>(com ${[p.taxaEntrega ? `entrega ${fmtBRL(p.taxaEntrega)}` : '', U.taxaCartaoDe(p) ? `cartão ${fmtBRL(U.taxaCartaoDe(p))}` : ''].filter(Boolean).join(' e ')})</small>` : ''}</span><b>${fmtBRL(novoTotal)}</b></div>
      ${d ? `<p class="cu-dica" style="margin-top:4px">${d > 0 ? `+ ${fmtBRL(d)} a mais` : `− ${fmtBRL(-d)} a menos`}</p>` : ''}`;
  };
  desenhar();
  const mexer = (e) => {
    const el = e.target.closest('[data-ed]');
    if (!el || !$('#ed-itens')) return;
    const it = ED[Number(el.dataset.i)];
    const acao = el.dataset.ed;
    if (acao === 'obs') { if (e.type === 'input') it.obs = el.value.slice(0, 140); return; }
    if (e.type === 'input') return;
    if (acao === 'borda') {
      if (e.type !== 'change') return;
      const b = S.bordas.find((x) => x.id === el.value);
      it.borda = b ? (b.id === it.borda?.id ? it.borda : { id: b.id, nome: b.nome, preco: U.round2(b.preco || 0) }) : null;
    } else if (e.type !== 'click') return;
    else if (acao === 'mais') it.qtd++;
    else if (acao === 'menos') it.qtd = Math.max(1, it.qtd - 1);
    else if (acao === 'tirar') ED.splice(Number(el.dataset.i), 1);
    else if (acao === 'adMais' || acao === 'adMenos') {
      const a = S.adicionais.find((x) => x.id === el.dataset.a);
      let x = it.adicionais.find((y) => y.id === el.dataset.a);
      if (acao === 'adMais') { if (!x && a) { x = { id: a.id, nome: a.nome, preco: U.round2(a.preco || 0), qtd: 0 }; it.adicionais.push(x); } if (x) x.qtd++; }
      else if (x) { x.qtd--; if (x.qtd <= 0) it.adicionais = it.adicionais.filter((y) => y !== x); }
    }
    if (ED.includes(it)) recalcItem(it);
    desenhar();
  };
  ['click', 'change', 'input'].forEach((t) => $('#ed-itens').addEventListener(t, mexer));
  $('#ed-novo')?.addEventListener('change', (e) => {
    const x = S.produtos.find((y) => y.id === e.target.value);
    e.target.value = '';
    if (!x) return;
    const ja = ED.find((it) => it.produtoId === x.id && it.tipo !== 'pizza');
    if (ja) { ja.qtd++; recalcItem(ja); } else {
      const it = { produtoId: x.id, nome: x.nome, tipo: 'simples', tamanho: '', sabores: [], borda: null, adicionais: [], obs: '', qtd: 1, base: U.round2(x.preco) };
      recalcItem(it);
      ED.push(it);
    }
    desenhar();
  });
  $('#ed-ok').addEventListener('click', async (e) => {
    if (!ED.length) { $('#ed-erro').textContent = 'O pedido ficou sem itens. Para desistir do pedido, use "Mudar status → Cancelado".'; return; }
    const itens = ED.map(({ base, ...it }) => ({ ...it, obs: (it.obs || '').trim() }));
    const subtotal = sub();
    const total = U.round2(subtotal + (p.taxaEntrega || 0) + U.taxaCartaoDe(p));   // a taxa do cartão continua
    if (JSON.stringify(itens) === JSON.stringify(p.itens)) { fecharModal(); return; }
    e.target.disabled = true;
    e.target.textContent = 'Salvando…';
    const b = writeBatch(db);
    b.update(doc(db, 'pedidos', p.id), {
      itens, subtotal, total,
      editado: { em: serverTimestamp(), totalAntes: p.editado?.totalAntes ?? p.total, vezes: (p.editado?.vezes || 0) + 1 },
    });
    // o custo gravado era do pedido antigo: apaga para o Balanço calcular de novo
    b.delete(doc(db, 'custosPedidos', p.id));
    const dif = U.round2(total - p.total);
    if (dif && p.status !== 'cancelado' && p.clienteTel && S.clientes.some((c) => c.id === p.clienteTel)) {
      b.update(doc(db, 'clientes', p.clienteTel), { totalGasto: increment(dif) });
    }
    try {
      await b.commit();
      fecharModal();
      U.toast(`Pedido ${U.codigoPedido(p.id)} editado ✓ · total ${fmtBRL(total)}`);
    } catch (err) {
      tratarErro(err);
      $('#ed-erro').textContent = 'Não foi possível salvar. Confira a internet e tente de novo.';
      e.target.disabled = false;
      e.target.textContent = 'Salvar alterações';
    }
  });
}

$('#lista-pedidos-admin').addEventListener('change', (e) => {
  if (e.target.dataset.status) mudarStatus(e.target.dataset.status, e.target.value);
});

// ---------- Abrir / fechar loja ----------
function renderBotaoLoja() {
  const st = U.statusLoja(S.loja);
  $$('[data-toggle-loja]').forEach((b) => {
    if (st.manual) {
      b.className = `btn ${b.id === 'cfg-fechar' ? 'btn-bloco' : 'btn-peq'} btn-loja-fechada`;
      b.textContent = st.abre ? `🔒 Fechada por você até ${st.abre} — toque para reabrir agora` : '🔒 Loja fechada manualmente — toque para reabrir';
    } else {
      b.className = `btn ${b.id === 'cfg-fechar' ? 'btn-bloco' : 'btn-peq'} ${st.aberta ? 'btn-loja-aberta' : 'btn-loja-fechada'}`;
      b.textContent = `${st.aberta ? '🟢' : '🔴'} ${st.texto} · Fechar agora`;
    }
  });
}
setInterval(() => S.user && renderBotaoLoja(), 60_000);

// ---------- Ligar / desligar entrega (ex.: "hoje só retirada") ----------
// ---------- Tempo de espera (botão rápido na tela de Pedidos) ----------
function renderBotaoTempo() {
  const l = S.loja;
  const partes = [l.entregaAtiva !== false && l.tempoEntrega ? `🛵 ${l.tempoEntrega}` : '', l.tempoRetirada ? `🏃 ${l.tempoRetirada}` : ''].filter(Boolean);
  $('#btn-tempo').textContent = partes.length ? `⏱️ ${partes.join(' · ')}` : '⏱️ Definir tempo de espera';
}
$('#btn-tempo').addEventListener('click', () => {
  abrirModal('⏱️ Tempo de espera', `
    <p class="cu-dica" style="margin-bottom:12px">Vai no fim da mensagem que o cliente te envia pelo WhatsApp, e ele também vê antes de finalizar. Deixe em branco para não mostrar.</p>
    <form id="form-tempo" novalidate>
      <label class="campo"><span>🛵 Entrega</span><input class="input" name="tempoEntrega" maxlength="40" placeholder="Ex.: 40 a 60 minutos" value="${esc(S.loja.tempoEntrega || '')}"></label>
      <label class="campo"><span>🏃 Retirada</span><input class="input" name="tempoRetirada" maxlength="40" placeholder="Ex.: 20 a 30 minutos" value="${esc(S.loja.tempoRetirada || '')}"></label>
      <div class="chips" style="margin-top:4px">${['30 a 45 minutos', '40 a 60 minutos', '1 hora', '1h30'].map((t) => `<button type="button" class="chip" data-tempo-rapido="${t}">${t}</button>`).join('')}</div>
      <small class="cu-dica">Toque num atalho para preencher a <b>entrega</b>.</small>
    </form>`,
  `<button type="button" class="btn btn-sec" data-fechar>Cancelar</button>
   <button type="submit" form="form-tempo" class="btn btn-primario">Salvar</button>`);
  const f = $('#form-tempo');
  f.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tempo-rapido]');
    if (b) f.elements.tempoEntrega.value = b.dataset.tempoRapido;
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const dados = {
      tempoEntrega: f.elements.tempoEntrega.value.trim().slice(0, 40),
      tempoRetirada: f.elements.tempoRetirada.value.trim().slice(0, 40),
    };
    try {
      await setDoc(doc(db, 'config', 'loja'), dados, { merge: true });
      fecharModal();
      U.toast('Tempo de espera atualizado ⏱️');
    } catch (err) { tratarErro(err); U.toast('Erro ao salvar.', 'erro-t'); }
  });
  setTimeout(() => f.elements.tempoEntrega.focus(), 50);
});

function renderBotaoEntrega() {
  const on = S.loja.entregaAtiva !== false;
  $$('[data-toggle-entrega]').forEach((b) => {
    b.className = `btn ${b.id === 'cfg-entrega' ? 'btn-bloco' : 'btn-peq'} ${on ? 'btn-loja-aberta' : 'btn-loja-fechada'}`;
    b.textContent = on ? '🛵 Entrega ligada · Desligar' : '🏃 Só retirada hoje · Ligar entrega';
  });
}
$$('[data-toggle-entrega]').forEach((b) => b.addEventListener('click', async () => {
  const ligar = S.loja.entregaAtiva === false;
  if (!ligar && !confirm('Desligar a entrega? Os clientes só vão conseguir pedir para RETIRAR no local até você ligar de novo.')) return;
  try {
    await setDoc(doc(db, 'config', 'loja'), { entregaAtiva: ligar }, { merge: true });
    U.toast(ligar ? 'Entrega ligada 🛵' : 'Entrega desligada — só retirada 🏃');
  } catch (e) { tratarErro(e); U.toast('Erro ao salvar.', 'erro-t'); }
}));
$$('[data-toggle-loja]').forEach((b) => b.addEventListener('click', async () => {
  // "Fechar agora" vale só até a próxima abertura do horário; depois a loja volta a abrir sozinha
  const fechar = !U.statusLoja(S.loja).manual;
  const ate = fechar ? U.fechadoAteAgora(S.loja) : null;
  const quando = ate ? U.proximaAbertura(S.loja, new Date(ate - 60000))?.texto : '';
  if (fechar && !confirm(`Fechar a loja agora? Os clientes não vão conseguir finalizar pedidos${ate ? ' até a próxima abertura do horário. Depois ela abre sozinha.' : ' até você reabrir.'}`)) return;
  try {
    await setDoc(doc(db, 'config', 'loja'), fechar ? { fechadoManual: true, fechadoAte: ate } : { fechadoManual: false, fechadoAte: deleteField() }, { merge: true });
    U.toast(fechar ? `Loja fechada 🔒${quando ? ' — abre sozinha no próximo horário' : ''}` : 'Loja reaberta (segue o horário) 🟢');
  } catch (e) { tratarErro(e); U.toast('Erro ao salvar.', 'erro-t'); }
}));

// =====================================================================
//  Cardápio (CRUD genérico)
// =====================================================================
/** Tamanhos das pizzas LIGADAS (ex.: só Grande). Se todas estiverem desligadas, mostra todas. */
function tamanhosPizza() {
  const pizzas = S.produtos.filter((p) => p.tipo === 'pizza' && p.tamanho);
  const ligadas = pizzas.filter((p) => p.disponivel !== false);
  return [...new Set((ligadas.length ? ligadas : pizzas).map((p) => p.tamanho))];
}
const nomeCategoria = (id) => S.categorias.find((c) => c.id === id)?.nome || 'Sem categoria';

const SCHEMAS = {
  categorias: {
    singular: 'categoria', toggle: 'ativo',
    campos: [
      { k: 'nome', t: 'text', label: 'Nome', req: true, ph: 'Ex.: Pizzas' },
      { k: 'ativo', t: 'bool', label: 'Ativa (aparece no cardápio)', def: true },
    ],
    sub: (c) => `${S.produtos.filter((p) => p.categoriaId === c.id).length} produto(s)`,
  },
  produtos: {
    singular: 'produto', toggle: 'disponivel',
    campos: [
      { k: 'nome', t: 'text', label: 'Nome', req: true, ph: 'Ex.: Pizza Grande 35cm' },
      { k: 'descricao', t: 'textarea', label: 'Descrição curta' },
      { k: 'categoriaId', t: 'categoria', label: 'Categoria', req: true },
      { k: 'tipo', t: 'select', label: 'Tipo', def: 'simples', opcoes: { simples: 'Item simples (bebida, porção…)', pizza: 'Pizza (cliente escolhe sabores)' } },
      { k: 'fotoUrl', t: 'foto', label: 'Foto' },
      { k: 'preco', t: 'money', label: 'Preço (R$)', ajuda: 'Em pizzas, o preço vem dos sabores. Este valor só é usado se o sabor não tiver preço para este tamanho.' },
      { k: 'tamanho', t: 'text', label: 'Tamanho', pizza: true, ph: 'Ex.: Grande', ajuda: 'Nome usado na tabela de preços dos sabores (ex.: Média, Grande).' },
      { k: 'fatias', t: 'int', label: 'Nº de fatias', pizza: true, def: 8 },
      { k: 'maxSabores', t: 'int', label: 'Máximo de sabores', pizza: true, def: 2, min: 1 },
      { k: 'usaBordas', t: 'bool', label: 'Oferecer bordas', pizza: true, def: true },
      { k: 'usaAdicionais', t: 'bool', label: 'Oferecer adicionais', pizza: true, def: true },
      { k: 'saboresPermitidos', t: 'sabores', label: 'Sabores permitidos', pizza: true, ajuda: 'Nenhum marcado = todos os sabores.' },
      { k: 'destaque', t: 'bool', label: '⭐ Mostrar nos destaques', def: false },
      { k: 'disponivel', t: 'bool', label: 'Disponível', def: true },
    ],
    sub: (p) => [
      nomeCategoria(p.categoriaId),
      p.tipo === 'pizza' ? `🍕 ${p.tamanho || 'sem tamanho'} · até ${p.maxSabores || 1} sabores` : fmtBRL(p.preco),
      p.destaque ? '⭐ destaque' : '',
    ].filter(Boolean).join(' · '),
  },
  sabores: {
    singular: 'sabor', toggle: 'disponivel',
    campos: [
      { k: 'nome', t: 'text', label: 'Nome', req: true, ph: 'Ex.: Calabresa' },
      { k: 'ingredientes', t: 'textarea', label: 'Descrição / ingredientes (o cliente vê no cardápio)', ph: 'Ex.: Molho, mussarela, calabresa, cebola e orégano' },
      { k: 'grupo', t: 'grupoSabor', label: 'Grupo de preço' },
      { k: 'precos', t: 'precos', label: 'Preço próprio (R$)' },
      { k: 'fotoUrl', t: 'foto', label: 'Foto do sabor' },
      { k: 'disponivel', t: 'bool', label: 'Disponível', def: true },
    ],
    sub: (s) => [
      [nomeGrupoSabor(s.grupo), Object.entries(s.precos || {}).filter(([t]) => tamanhosPizza().includes(t)).map(([t, v]) => `${t} ${fmtBRL(v)}`).join(' · ') || 'sem preço'].join(' · '),
      s.ingredientes || '⚠️ sem descrição',
    ].join(' — '),
  },
  bordas: {
    singular: 'borda', toggle: 'disponivel',
    campos: [
      { k: 'nome', t: 'text', label: 'Nome', req: true, ph: 'Ex.: Catupiry' },
      { k: 'preco', t: 'money', label: 'Preço adicional (R$)' },
      { k: 'disponivel', t: 'bool', label: 'Disponível', def: true },
    ],
    sub: (b) => (b.preco ? `+ ${fmtBRL(b.preco)}` : 'Grátis'),
  },
  adicionais: {
    singular: 'adicional', toggle: 'disponivel',
    campos: [
      { k: 'nome', t: 'text', label: 'Nome', req: true, ph: 'Ex.: Bacon extra' },
      { k: 'preco', t: 'money', label: 'Preço (R$)' },
      { k: 'disponivel', t: 'bool', label: 'Disponível', def: true },
    ],
    sub: (a) => `+ ${fmtBRL(a.preco)}`,
  },
};

S.filtroCat = '';
$('#subabas').addEventListener('click', (e) => {
  const b = e.target.closest('[data-col]');
  if (!b) return;
  S.col = b.dataset.col;
  $$('#subabas button').forEach((x) => x.classList.toggle('ativo', x === b));
  $('#crud-busca').value = '';
  renderCrud();
});
$('#crud-busca').addEventListener('input', () => renderCrud());
$('#crud-novo').addEventListener('click', () => abrirForm(S.col, null));

function itensDaColecao() {
  const b = U.norm($('#crud-busca').value.trim());
  let itens = [...S[S.col]];
  if (S.col === 'produtos') {
    const ordemCat = (id) => S.categorias.find((c) => c.id === id)?.ordem ?? 9999;
    itens.sort((a, c) => ordemCat(a.categoriaId) - ordemCat(c.categoriaId) || U.porOrdem(a, c));
    if (S.filtroCat) itens = itens.filter((p) => p.categoriaId === S.filtroCat);
  }
  if (b) itens = itens.filter((x) => U.norm(`${x.nome} ${x.ingredientes || ''} ${x.descricao || ''}`).includes(b));
  return itens;
}

/** Grupo usado para reordenar (produtos reordenam dentro da categoria) */
function grupoDe(item) {
  const todos = S.col === 'produtos'
    ? S.produtos.filter((p) => p.categoriaId === item.categoriaId)
    : [...S[S.col]];
  return todos.sort(U.porOrdem);
}

// ---------- Grupos de preço dos sabores ----------
const gruposSabor = () => S.loja.gruposSabor || [];
const nomeGrupoSabor = (id) => gruposSabor().find((g) => g.id === id)?.nome || 'Sem grupo';
function precosValidos(precos) {
  return Object.fromEntries(Object.entries(precos || {}).filter(([t, v]) => tamanhosPizza().includes(t) && v > 0));
}
const textoPrecoGrupo = (g) => Object.entries(precosValidos(g.precos)).map(([t, v]) => `${tamanhosPizza().length > 1 ? `${t} ` : ''}${fmtBRL(v)}`).join(' · ');

function gruposHTML() {
  const tams = tamanhosPizza();
  return `<div class="cartao grupos-preco">
    <h3>💰 Preço por grupo</h3>
    <p class="cu-dica">Mude o preço uma vez e ele vai para <b>todos</b> os sabores do grupo. Em cada sabor da lista abaixo, escolha o grupo dele.</p>
    ${gruposSabor().map((g) => {
      const n = S.sabores.filter((s) => s.grupo === g.id).length;
      return `<div class="grupo-linha" data-g="${esc(g.id)}">
        <label class="campo grupo-nome"><span>Grupo</span><input class="input" data-gnome value="${esc(g.nome)}" maxlength="30"></label>
        ${tams.map((t) => `<label class="campo grupo-preco"><span>${tams.length > 1 ? `Preço ${esc(t)}` : `Preço (pizza ${esc(t)})`}</span>
          <input class="input" inputmode="decimal" data-gpreco data-tam="${esc(t)}" value="${esc(U.moneyInput(g.precos?.[t]))}" placeholder="0,00"></label>`).join('')}
        <div class="grupo-acoes">
          <button type="button" class="btn btn-primario btn-peq" data-aplicar-grupo="${esc(g.id)}">Salvar e aplicar (${n} sabor${n === 1 ? '' : 'es'})</button>
          <button type="button" class="btn-icone" data-excluir-grupo="${esc(g.id)}" aria-label="Excluir grupo ${esc(g.nome)}" title="Excluir grupo">✕</button>
        </div>
      </div>`;
    }).join('')}
    <button type="button" class="btn btn-sec btn-peq" data-novo-grupo>+ Novo grupo</button>
  </div>`;
}

async function salvarGrupos(grupos, batch = writeBatch(db)) {
  batch.set(doc(db, 'config', 'loja'), { gruposSabor: grupos }, { merge: true });
  await batch.commit();
}
async function aplicarGrupo(gid) {
  const linha = document.querySelector(`.grupo-linha[data-g="${CSS.escape(gid)}"]`);
  const g = gruposSabor().find((x) => x.id === gid);
  if (!linha || !g) return;
  const nome = linha.querySelector('[data-gnome]').value.trim() || g.nome;
  const precos = { ...(g.precos || {}) };
  linha.querySelectorAll('[data-gpreco]').forEach((i) => {
    const n = U.parseMoney(i.value);
    if (n > 0) precos[i.dataset.tam] = n; else delete precos[i.dataset.tam];
  });
  const grupos = gruposSabor().map((x) => (x.id === gid ? { ...x, nome, precos } : x));
  const alvo = S.sabores.filter((s) => s.grupo === gid);
  const pv = precosValidos(precos);
  const b = writeBatch(db);
  alvo.forEach((s) => b.update(doc(db, 'sabores', s.id), { precos: { ...(s.precos || {}), ...pv } }));
  try {
    document.activeElement?.blur();
    await salvarGrupos(grupos, b);
    U.toast(`${nome}: preço aplicado a ${alvo.length} sabor(es) ✓`);
  } catch (e) { tratarErro(e); U.toast('Erro ao salvar.', 'erro-t'); }
}
async function atribuirGrupo(sid, gid) {
  const s = S.sabores.find((x) => x.id === sid);
  if (!s) return;
  const g = gruposSabor().find((x) => x.id === gid);
  const dados = { grupo: gid };
  if (g) dados.precos = { ...(s.precos || {}), ...precosValidos(g.precos) };
  try {
    await updateDoc(doc(db, 'sabores', sid), dados);
    U.toast(g ? `${s.nome} → ${g.nome}${textoPrecoGrupo(g) ? ` (${textoPrecoGrupo(g)})` : ''}` : `${s.nome}: preço próprio`);
  } catch (e) { tratarErro(e); U.toast('Erro ao salvar.', 'erro-t'); }
}

function renderCrud() {
  if (S.view !== 'cardapio') return;
  const sch = SCHEMAS[S.col];
  const itens = itensDaColecao();
  const busca = $('#crud-busca').value.trim();

  // filtros/ações extras
  let extra = '';
  if (S.col === 'produtos') {
    extra = `<select class="input" id="crud-cat" aria-label="Filtrar por categoria"><option value="">Todas as categorias</option>${
      S.categorias.map((c) => `<option value="${esc(c.id)}" ${S.filtroCat === c.id ? 'selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>`;
  }
  if (S.col === 'sabores' && !busca) extra = gruposHTML();
  if (S.col === 'sabores' && busca && itens.length) {
    extra = `<span>${itens.length} sabor(es) com “${esc(busca)}”:</span>
      <button type="button" class="btn btn-perigo btn-peq" data-massa="false">Desativar todos</button>
      <button type="button" class="btn btn-sec btn-peq" data-massa="true">Ativar todos</button>`;
  }
  if (S.col === 'sabores' && !tamanhosPizza().length) {
    extra += '<p class="aviso">Cadastre primeiro um <b>produto do tipo pizza</b> com tamanho (ex.: Grande) para definir os preços dos sabores.</p>';
  }
  const digitandoExtra = $('#crud-extra').contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
  if (!digitandoExtra) {
    $('#crud-extra').innerHTML = extra;
    $('#crud-extra').hidden = !extra;
  }

  if (!itens.length) {
    $('#crud-lista').innerHTML = `<p class="vazio"><span class="emoji">📋</span>${busca ? 'Nada encontrado.' : `Nenhum(a) ${sch.singular} cadastrado(a). Toque em “+ Novo”.`}</p>`;
    return;
  }
  let catAtual = null;
  $('#crud-lista').innerHTML = itens.map((it) => {
    let cab = '';
    if (S.col === 'produtos' && it.categoriaId !== catAtual) {
      catAtual = it.categoriaId;
      cab = `<p class="crud-grupo">${esc(nomeCategoria(catAtual))}</p>`;
    }
    const grupo = grupoDe(it);
    const idx = grupo.findIndex((x) => x.id === it.id);
    const on = it[sch.toggle] !== false;
    return `${cab}<div class="crud-item ${on ? '' : 'off'}">
      <div class="crud-ordem">
        <button type="button" data-mover="-1" data-id="${esc(it.id)}" ${idx <= 0 || busca ? 'disabled' : ''} aria-label="Subir">▲</button>
        <button type="button" data-mover="1" data-id="${esc(it.id)}" ${idx >= grupo.length - 1 || busca ? 'disabled' : ''} aria-label="Descer">▼</button>
      </div>
      <div class="crud-info"><strong>${esc(it.nome)}</strong><small>${esc(sch.sub(it))}</small></div>
      ${S.col === 'sabores' ? `<select class="input sel-grupo" data-grupo-sabor="${esc(it.id)}" aria-label="Grupo de preço de ${esc(it.nome)}">${
        gruposSabor().map((g) => `<option value="${esc(g.id)}" ${it.grupo === g.id ? 'selected' : ''}>${esc(g.nome)}</option>`).join('')
      }<option value="" ${!gruposSabor().some((g) => g.id === it.grupo) ? 'selected' : ''}>Preço próprio</option></select>` : ''}
      <label class="switch" title="${on ? 'Desativar' : 'Ativar'}"><input type="checkbox" data-toggle="${esc(it.id)}" ${on ? 'checked' : ''} aria-label="${esc(it.nome)} ${sch.toggle === 'ativo' ? 'ativa' : 'disponível'}"><span></span></label>
      <button type="button" class="btn btn-sec btn-peq" data-editar="${esc(it.id)}">Editar</button>
    </div>`;
  }).join('');
}

$('#crud-lista').addEventListener('change', (e) => {
  const sid = e.target.dataset.grupoSabor;
  if (sid) atribuirGrupo(sid, e.target.value);
});
$('#crud-extra').addEventListener('click', async (e) => {
  const ap = e.target.closest('[data-aplicar-grupo]');
  if (ap) return aplicarGrupo(ap.dataset.aplicarGrupo);
  if (e.target.closest('[data-novo-grupo]')) {
    const nome = (prompt('Nome do novo grupo (ex.: Doces):') || '').trim();
    if (!nome) return;
    const id = `${U.norm(nome).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'grupo'}-${Date.now().toString(36)}`;
    try { await salvarGrupos([...gruposSabor(), { id, nome: nome.slice(0, 30), precos: {} }]); U.toast(`Grupo “${nome}” criado`); }
    catch (err) { tratarErro(err); U.toast('Erro ao salvar.', 'erro-t'); }
    return;
  }
  const ex = e.target.closest('[data-excluir-grupo]');
  if (ex) {
    const g = gruposSabor().find((x) => x.id === ex.dataset.excluirGrupo);
    const n = S.sabores.filter((s) => s.grupo === g.id).length;
    if (!confirm(`Excluir o grupo “${g.nome}”?${n ? `\n\nOs ${n} sabor(es) dele continuam com o preço atual, como “preço próprio”.` : ''}`)) return;
    const b = writeBatch(db);
    S.sabores.filter((s) => s.grupo === g.id).forEach((s) => b.update(doc(db, 'sabores', s.id), { grupo: '' }));
    try { await salvarGrupos(gruposSabor().filter((x) => x.id !== g.id), b); U.toast('Grupo excluído'); }
    catch (err) { tratarErro(err); U.toast('Erro ao salvar.', 'erro-t'); }
  }
});
$('#crud-extra').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.closest('.grupo-linha')) {
    e.preventDefault();
    aplicarGrupo(e.target.closest('.grupo-linha').dataset.g);
  }
});
$('#crud-extra').addEventListener('change', (e) => {
  if (e.target.id === 'crud-cat') { S.filtroCat = e.target.value; renderCrud(); }
});
$('#crud-extra').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-massa]');
  if (!b) return;
  const valor = b.dataset.massa === 'true';
  const itens = itensDaColecao();
  const batch = writeBatch(db);
  itens.forEach((s) => batch.update(doc(db, 'sabores', s.id), { disponivel: valor }));
  try {
    await batch.commit();
    U.toast(`${itens.length} sabor(es) ${valor ? 'ativado(s)' : 'desativado(s)'}`);
  } catch (err) { tratarErro(err); U.toast('Erro ao salvar.', 'erro-t'); }
});

$('#crud-lista').addEventListener('change', async (e) => {
  const id = e.target.dataset.toggle;
  if (!id) return;
  const campo = SCHEMAS[S.col].toggle;
  try {
    await updateDoc(doc(db, S.col, id), { [campo]: e.target.checked });
  } catch (err) { tratarErro(err); U.toast('Erro ao salvar.', 'erro-t'); e.target.checked = !e.target.checked; }
});
$('#crud-lista').addEventListener('click', async (e) => {
  const ed = e.target.closest('[data-editar]');
  if (ed) return abrirForm(S.col, S[S.col].find((x) => x.id === ed.dataset.editar));
  const mv = e.target.closest('[data-mover]');
  if (mv) {
    const item = S[S.col].find((x) => x.id === mv.dataset.id);
    const grupo = grupoDe(item);
    const i = grupo.findIndex((x) => x.id === item.id);
    const j = i + Number(mv.dataset.mover);
    if (j < 0 || j >= grupo.length) return;
    [grupo[i], grupo[j]] = [grupo[j], grupo[i]];
    const batch = writeBatch(db);
    grupo.forEach((x, k) => batch.update(doc(db, S.col, x.id), { ordem: k }));
    try { await batch.commit(); } catch (err) { tratarErro(err); U.toast('Erro ao reordenar.', 'erro-t'); }
  }
});

// ---------- Formulário genérico ----------
function campoHTML(c, v) {
  const cls = c.pizza ? 'so-pizza' : '';
  const ajuda = c.ajuda ? `<small>${esc(c.ajuda)}</small>` : '';
  switch (c.t) {
    case 'foto':
      return fotoCampoHTML(c.k, v || '', c.label, cls);
    case 'textarea':
      return `<label class="campo ${cls}"><span>${c.label}</span><textarea name="${c.k}" maxlength="300" placeholder="${esc(c.ph || '')}">${esc(v || '')}</textarea>${ajuda}</label>`;
    case 'money':
      return `<label class="campo ${cls}"><span>${c.label}</span><input name="${c.k}" inputmode="decimal" placeholder="0,00" value="${esc(U.moneyInput(v))}">${ajuda}</label>`;
    case 'int':
      return `<label class="campo ${cls}"><span>${c.label}</span><input name="${c.k}" type="number" inputmode="numeric" min="${c.min ?? 0}" value="${esc(v ?? '')}">${ajuda}</label>`;
    case 'bool':
      return `<label class="check ${cls}"><input type="checkbox" name="${c.k}" ${v ? 'checked' : ''}> ${c.label}</label>`;
    case 'select':
      return `<label class="campo ${cls}"><span>${c.label}</span><select name="${c.k}">${Object.entries(c.opcoes).map(([k, n]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${n}</option>`).join('')}</select>${ajuda}</label>`;
    case 'categoria':
      return `<label class="campo ${cls}"><span>${c.label}</span><select name="${c.k}"><option value="">Escolha…</option>${S.categorias.map((cat) => `<option value="${esc(cat.id)}" ${v === cat.id ? 'selected' : ''}>${esc(cat.nome)}</option>`).join('')}</select>${ajuda}</label>`;
    case 'grupoSabor':
      return `<label class="campo"><span>${c.label}</span><select name="${c.k}">${
        gruposSabor().map((g) => `<option value="${esc(g.id)}" ${v === g.id ? 'selected' : ''}>${esc(g.nome)}${textoPrecoGrupo(g) ? ` — ${textoPrecoGrupo(g)}` : ' — (sem preço ainda)'}</option>`).join('')
      }<option value="" ${!v ? 'selected' : ''}>Sem grupo — preço próprio</option></select>
      <small>O preço vem do grupo (Cardápio → Sabores → “Preço por grupo”). Para um preço diferente só deste sabor, escolha “Sem grupo”.</small></label>`;
    case 'precos': {
      // só os tamanhos ligados; preços de tamanhos desligados ficam guardados (não aparecem)
      const tams = tamanhosPizza();
      return `<div class="campo campo-precos ${cls}"><span>${c.label}</span>${tams.length
        ? `<div class="precos-tamanho">${tams.map((t) => `<label class="campo" style="margin:0"><span style="font-weight:600">${esc(t)}</span><input data-tam="${esc(t)}" inputmode="decimal" placeholder="não vende" value="${esc(U.moneyInput(v?.[t]))}"></label>`).join('')}</div><small>Deixe vazio para não oferecer o sabor naquele tamanho.</small>`
        : '<small>Nenhum tamanho de pizza cadastrado ainda (crie um produto do tipo pizza).</small>'}</div>`;
    }
    case 'sabores':
      return `<div class="campo ${cls}"><span>${c.label}</span><div class="lista-checks">${
        S.sabores.map((s) => `<label class="check"><input type="checkbox" name="saboresPermitidos" value="${esc(s.id)}" ${(v || []).includes(s.id) ? 'checked' : ''}> ${esc(s.nome)}</label>`).join('') || '<small>Nenhum sabor cadastrado.</small>'
      }</div>${ajuda}</div>`;
    default:
      return `<label class="campo ${cls}"><span>${c.label}${c.req ? ' *' : ''}</span><input name="${c.k}" type="${c.t === 'url' ? 'url' : 'text'}" maxlength="${c.t === 'url' ? 500 : 80}" placeholder="${esc(c.ph || '')}" value="${esc(v || '')}">${ajuda}</label>`;
  }
}

// ---------- Campo de foto: escolher da galeria (ou colar link) ----------
function fotoCampoHTML(nome, valor, rotulo, cls = '') {
  const link = valor && !valor.startsWith('data:') ? valor : '';
  return `<div class="campo campo-foto ${cls}" data-foto-campo="${esc(nome)}">
    <span>${esc(rotulo)}</span>
    <div class="foto-box">
      <div class="foto-prev" data-emoji="📷">${valor ? `<img src="${esc(valor)}" alt="" onerror="this.remove()">` : ''}</div>
      <div class="foto-acoes">
        <label class="btn btn-sec btn-peq">📷 ${valor ? 'Trocar foto' : 'Escolher da galeria'}<input type="file" accept="image/*" data-foto-arquivo hidden></label>
        <button type="button" class="btn btn-perigo btn-peq" data-foto-remover ${valor ? '' : 'hidden'}>Remover foto</button>
        <small class="foto-status"></small>
      </div>
    </div>
    <input type="hidden" name="${esc(nome)}" value="${esc(valor)}">
    <details class="foto-link"><summary>ou colar o link de uma imagem</summary>
      <input class="input" data-foto-link placeholder="https://…" value="${esc(link)}"></details>
  </div>`;
}
function fotoAtualizar(campo, valor) {
  campo.querySelector('input[type="hidden"]').value = valor;
  campo.querySelector('.foto-prev').innerHTML = valor ? `<img src="${esc(valor)}" alt="" onerror="this.remove()">` : '';
  campo.querySelector('[data-foto-remover]').hidden = !valor;
  campo.querySelector('label.btn').firstChild.textContent = `📷 ${valor ? 'Trocar foto' : 'Escolher da galeria'}`;
}
document.addEventListener('change', async (e) => {
  const inp = e.target.closest('[data-foto-arquivo]');
  if (!inp || !inp.files[0]) return;
  const campo = inp.closest('[data-foto-campo]');
  const st = campo.querySelector('.foto-status');
  st.textContent = 'Preparando a foto…';
  try {
    const logo = campo.dataset.fotoCampo === 'logoUrl';
    const dados = await U.comprimirImagem(inp.files[0], logo ? 400 : 640, logo ? 80 : 120);
    fotoAtualizar(campo, dados);
    campo.querySelector('[data-foto-link]').value = '';
    st.textContent = `Foto pronta (${Math.round(dados.length / 1370)} KB). Toque em Salvar.`;
  } catch (err) {
    st.textContent = err.message;
  }
  inp.value = '';
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-foto-remover]');
  if (!b) return;
  const campo = b.closest('[data-foto-campo]');
  fotoAtualizar(campo, '');
  campo.querySelector('[data-foto-link]').value = '';
  campo.querySelector('.foto-status').textContent = 'Foto removida. Toque em Salvar.';
});
document.addEventListener('input', (e) => {
  const l = e.target.closest('[data-foto-link]');
  if (l) fotoAtualizar(l.closest('[data-foto-campo]'), l.value.trim());
});

function abrirModal(titulo, corpo, rodape) {
  $('#modal-titulo').textContent = titulo;
  $('#modal-corpo').innerHTML = corpo;
  $('#modal-rodape').innerHTML = rodape;
  $('#modal-rodape').hidden = !rodape;
  $('#modal').hidden = false;
  document.body.classList.add('travado');
}
function fecharModal() {
  $('#modal').hidden = true;
  document.body.classList.remove('travado');
}
$('#modal').addEventListener('click', (e) => {
  if (e.target.id === 'modal' || e.target.closest('[data-fechar]')) fecharModal();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) fecharModal(); });

function abrirForm(col, item) {
  const sch = SCHEMAS[col];
  const v = item || {};
  if (!item && col === 'produtos' && S.filtroCat) v.categoriaId = S.filtroCat;
  const corpo = `<form id="form-crud" class="form-grade" novalidate>${
    sch.campos.map((c) => campoHTML(c, v[c.k] ?? c.def)).join('')
  }<p class="erro" id="crud-erro"></p></form>`;
  const rodape = `${item ? '<button type="button" class="btn btn-perigo" id="crud-excluir">Excluir</button>' : ''}
    <button type="button" class="btn btn-sec" data-fechar>Cancelar</button>
    <button type="button" class="btn btn-primario" id="crud-salvar">Salvar</button>`;
  abrirModal(`${item ? 'Editar' : 'Novo(a)'} ${sch.singular}`, corpo, rodape);

  const form = $('#form-crud');
  const atualizarTipo = () => {
    const pizza = form.elements.tipo?.value === 'pizza';
    $$('.so-pizza', form).forEach((el) => (el.hidden = !pizza));
  };
  form.elements.tipo?.addEventListener('change', atualizarTipo);
  atualizarTipo();
  const atualizarGrupo = () => {
    const proprio = !form.elements.grupo?.value;
    $$('.campo-precos', form).forEach((el) => (el.hidden = form.elements.grupo && !proprio));
  };
  form.elements.grupo?.addEventListener('change', atualizarGrupo);
  atualizarGrupo();
  form.addEventListener('submit', (e) => e.preventDefault());

  $('#crud-salvar').addEventListener('click', () => salvarForm(col, item, form));
  $('#crud-excluir')?.addEventListener('click', () => excluirItem(col, item));
  setTimeout(() => form.elements.nome?.focus(), 50);
}

async function salvarForm(col, item, form) {
  const sch = SCHEMAS[col];
  const erro = $('#crud-erro');
  const dados = {};
  const pizza = form.elements.tipo?.value === 'pizza';
  for (const c of sch.campos) {
    if (c.pizza && !pizza) continue;
    const el = form.elements[c.k];
    switch (c.t) {
      case 'money': dados[c.k] = U.parseMoney(el.value); break;
      case 'int': dados[c.k] = Math.max(c.min ?? 0, parseInt(el.value, 10) || c.def || 0); break;
      case 'bool': dados[c.k] = el.checked; break;
      case 'precos':
        // mantém guardado o preço dos tamanhos desligados (ex.: Média) — se religar, volta
        dados.precos = Object.fromEntries(Object.entries(item?.precos || {})
          .filter(([t]) => !$$('[data-tam]', form).some((i) => i.dataset.tam === t)));
        $$('[data-tam]', form).forEach((i) => {
          const n = U.parseMoney(i.value);
          if (n > 0) dados.precos[i.dataset.tam] = n;
        });
        break;
      case 'grupoSabor': dados.grupo = el.value; break;
      case 'sabores':
        dados.saboresPermitidos = $$('input[name="saboresPermitidos"]:checked', form).map((i) => i.value);
        break;
      default: dados[c.k] = (el?.value || '').trim();
    }
  }
  if (!dados.nome) { erro.textContent = 'Informe o nome.'; return; }
  if (col === 'produtos') {
    if (!dados.categoriaId) { erro.textContent = 'Escolha a categoria.'; return; }
    if (pizza && !dados.tamanho) { erro.textContent = 'Informe o tamanho da pizza (ex.: Grande).'; return; }
    if (!pizza && !(dados.preco > 0)) { erro.textContent = 'Informe o preço.'; return; }
  }
  if (col === 'sabores' && dados.grupo) {
    // preço vem do grupo
    const g = gruposSabor().find((x) => x.id === dados.grupo);
    const pg = precosValidos(g?.precos);
    if (!Object.keys(pg).length && !confirm(`O grupo “${g?.nome}” ainda não tem preço. Defina em “Preço por grupo”, senão o sabor não aparece para o cliente. Salvar mesmo assim?`)) return;
    dados.precos = { ...dados.precos, ...pg };
  }
  if (col === 'sabores' && !Object.keys(dados.precos).length && tamanhosPizza().length) {
    if (!confirm('Esse sabor está sem preço em todos os tamanhos e não vai aparecer para o cliente. Salvar mesmo assim?')) return;
  }

  const btn = $('#crud-salvar');
  btn.disabled = true;
  try {
    if (item) {
      await updateDoc(doc(db, col, item.id), dados);
    } else {
      const ordem = Math.max(-1, ...S[col].map((x) => x.ordem ?? 0)) + 1;
      await addDoc(collection(db, col), { ...dados, ordem });
    }
    fecharModal();
    U.toast('Salvo ✓');
  } catch (e) {
    tratarErro(e);
    erro.textContent = 'Não foi possível salvar. Verifique a conexão e as permissões.';
    btn.disabled = false;
  }
}

async function excluirItem(col, item) {
  let aviso = `Excluir “${item.nome}”? Isso não pode ser desfeito.`;
  if (col === 'categorias') {
    const n = S.produtos.filter((p) => p.categoriaId === item.id).length;
    if (n) aviso += `\n\nAtenção: ${n} produto(s) dessa categoria vão sumir do cardápio.`;
  }
  aviso += '\n\nDica: para tirar do cardápio só por um tempo, use o botão de ativar/desativar.';
  if (!confirm(aviso)) return;
  try {
    await deleteDoc(doc(db, col, item.id));
    fecharModal();
    U.toast('Excluído');
  } catch (e) { tratarErro(e); U.toast('Erro ao excluir.', 'erro-t'); }
}

// =====================================================================
//  Clientes
// =====================================================================
function etiqueta(c) {
  const n = c.totalPedidos || 0;
  if (n >= S.loja.limiteVip) return { k: 'vip', html: '<span class="tag tag-vip">⭐ VIP</span>' };
  if (n >= S.loja.limiteRecorrente) return { k: 'recorrente', html: '<span class="tag tag-recorrente">Recorrente</span>' };
  if (n >= 1) return { k: 'novo', html: '<span class="tag tag-novo">Novo</span>' };
  return { k: 'zero', html: '<span class="tag tag-zero">Sem pedidos</span>' };
}
// dias de calendário (pedido às 23h de ontem = "ontem", e não "hoje" só porque passaram menos de 24 h)
function diasSemPedir(ult) {
  return U.diasCalendario(ult);
}

function linhasClientes() {
  return S.clientes.map((c) => {
    const ult = U.toDate(c.ultimoPedidoEm);
    const dias = diasSemPedir(ult);
    return {
      ...c,
      telefone: c.telefone || c.id,
      totalPedidos: c.totalPedidos || 0,
      totalGasto: U.round2(c.totalGasto || 0),
      ticket: c.totalPedidos ? c.totalGasto / c.totalPedidos : 0,
      prim: U.toDate(c.primeiroPedidoEm),
      // 📅 quando a pessoa se cadastrou (pôs o número e o nome e entrou no cardápio); cadastro antigo sem a data: o 1º pedido
      cad: U.toDate(c.criadoEm) || U.toDate(c.primeiroPedidoEm),
      ult,
      dias,
      sumido: dias != null && dias > S.loja.diasSumido,
      etq: etiqueta(c),
    };
  });
}

function renderClientes() {
  if (S.view !== 'clientes') return;
  const b = U.norm($('#cli-busca').value.trim());
  const dig = $('#cli-busca').value.replace(/\D/g, '');
  const filtro = $('#cli-filtro').value;
  let rows = linhasClientes();
  if (b) rows = rows.filter((r) => U.norm(`${r.nome} ${r.apelido || ''}`).includes(b) || (dig && r.telefone.includes(dig)));
  if (filtro === 'sumido') rows = rows.filter((r) => r.sumido);
  else if (filtro) rows = rows.filter((r) => r.etq.k === filtro);

  const { col, dir } = S.cliSort;
  rows.sort((a, c) => {
    let x = a[col], y = c[col];
    if (x instanceof Date || y instanceof Date) { x = x?.getTime() ?? -Infinity; y = y?.getTime() ?? -Infinity; }
    if (typeof x === 'string') return x.localeCompare(y, 'pt-BR') * dir;
    return ((x ?? 0) - (y ?? 0)) * dir;
  });

  $$('#tabela-clientes [data-sort]').forEach((bt) => {
    bt.classList.toggle('ord', bt.dataset.sort === col);
    bt.classList.toggle('asc', bt.dataset.sort === col && dir === 1);
  });
  const sumidos = linhasClientes().filter((r) => r.sumido).length;
  $('#cli-resumo').textContent = `${S.clientes.length} clientes${sumidos ? ` · ${sumidos} sumidos` : ''}`;

  $('#tabela-clientes tbody').innerHTML = rows.length
    ? rows.map((r) => `<tr data-cli="${esc(r.id)}" class="${r.sumido ? 'sumido' : ''}">
        <td><b>${esc(r.nome)}</b>${apelidoHTML(r.id)} ${r.etq.html} ${C.contaDe(r.id) ? '<span class="tag tag-conta">📒 Conta</span>' : ''} ${r.sumido ? `<span class="tag tag-sumido">sumido há ${r.dias}d</span>` : ''}</td>
        <td>${U.fmtTel(r.telefone)}</td>
        <td class="num">${r.totalPedidos}</td>
        <td class="num">${fmtBRL(r.totalGasto)}</td>
        <td class="num">${fmtBRL(r.ticket)}</td>
        <td>${r.cad ? `${U.fmtData(r.cad)} <small style="color:var(--texto-2)">${U.fmtHoraMin(r.cad)}</small>` : '—'}</td>
        <td>${U.fmtData(r.prim)}</td>
        <td>${r.ult ? `${U.fmtData(r.ult)} <small style="color:var(--texto-2)">(${U.textoDias(r.dias)})</small>` : '—'}</td>
      </tr>`).join('')
    : '<tr><td colspan="8" class="vazio">Nenhum cliente encontrado.</td></tr>';
}
$('#cli-busca').addEventListener('input', renderClientes);
$('#cli-filtro').addEventListener('change', renderClientes);
$('#tabela-clientes thead').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sort]');
  if (!b) return;
  const col = b.dataset.sort;
  S.cliSort = { col, dir: S.cliSort.col === col ? -S.cliSort.dir : col === 'nome' ? 1 : -1 };
  renderClientes();
});
$('#tabela-clientes tbody').addEventListener('click', (e) => {
  const tr = e.target.closest('[data-cli]');
  if (tr) abrirCliente(tr.dataset.cli);
});

// ---------- Apagar cliente (ex.: cadastro de teste) ----------
async function confirmarApagarCliente(r) {
  let peds = [];
  try {
    const snap = await getDocs(query(collection(db, 'pedidos'), where('clienteTel', '==', r.telefone)));
    peds = snap.docs.map((d) => d.id);
  } catch (err) { tratarErro(err); }
  abrirModal('Apagar cliente', `
    <p style="margin-bottom:12px">Apagar <b>${esc(r.nome)}</b>${r.apelido ? ` “${esc(r.apelido)}”` : ''} · ${U.fmtTel(r.telefone)}?</p>
    <p class="cu-dica" style="margin-bottom:12px">O cadastro some da lista de clientes. Se essa pessoa abrir o link de novo, vai aparecer como cliente novo.</p>
    ${peds.length ? `<label class="check" style="align-items:flex-start;margin-bottom:8px"><input type="checkbox" id="cli-apagar-pedidos" style="margin-top:2px">
      <span>Apagar também os <b>${peds.length} pedido(s)</b> deste cliente<br><small style="color:var(--texto-2);font-weight:600">Marque para cadastros de <b>teste</b> (somem do faturamento e do Balanço). Para cliente de verdade, deixe desmarcado para não perder o histórico de vendas.</small></span></label>` : ''}
    <p class="erro" id="cli-apagar-erro"></p>
    <p style="font-weight:800;color:var(--erro)">Isso não pode ser desfeito.</p>`,
    `<button type="button" class="btn btn-sec" data-fechar>Cancelar</button>
     <button type="button" class="btn btn-perigo" id="cli-apagar-ok">🗑️ Apagar definitivamente</button>`);
  $('#cli-apagar-ok').addEventListener('click', async (e) => {
    const comPedidos = !!$('#cli-apagar-pedidos')?.checked;
    e.target.disabled = true;
    e.target.textContent = 'Apagando…';
    const b = writeBatch(db);
    b.delete(doc(db, 'clientes', r.id));
    if (comPedidos) peds.forEach((id) => { b.delete(doc(db, 'pedidos', id)); b.delete(doc(db, 'custosPedidos', id)); });
    try {
      await b.commit();
      fecharModal();
      U.toast(`${r.nome} apagado${comPedidos && peds.length ? ` (com ${peds.length} pedido(s))` : ''}`);
    } catch (err) {
      tratarErro(err);
      $('#cli-apagar-erro').textContent = 'Não foi possível apagar. Confira a internet e tente de novo.';
      e.target.disabled = false;
      e.target.textContent = '🗑️ Apagar definitivamente';
    }
  });
}

// ---------- 📱 Corrigir número do cliente (digitou o final errado) ----------
// O cadastro é guardado pelo número, então "corrigir" = mudar tudo para o número certo:
// o cadastro, TODOS os pedidos dele, a conta 📒 (se tiver). Se o número certo já tem
// cadastro, os dois são juntados. No número errado fica só um aviso (trocadoPara):
// quando o celular do cliente abrir o site de novo, ele passa sozinho para o número certo.
function abrirCorrigirTel(telVelho) {
  const r = S.clientes.find((c) => c.id === telVelho);
  if (!r) { U.toast('Cliente não encontrado na lista.', 'erro-t'); return; }
  abrirModal('📱 Corrigir número', `
    <p style="margin-bottom:10px"><b>${esc(r.nome)}</b> · número de agora: <b>${U.fmtTel(telVelho)}</b></p>
    <form id="form-tel" novalidate>
      <label class="campo"><span>Número certo (com DDD)</span>
        <input class="input" name="tel" inputmode="tel" autocomplete="off" value="${esc(U.fmtTel(telVelho))}"></label>
      <p class="cu-dica" id="tel-info">Tudo do cliente passa para o número certo: cadastro, pedidos, histórico${C.contaDe(telVelho) ? ' e a conta 📒' : ''}. Quando ele abrir o site de novo no celular dele, já entra com o número certo.</p>
      <p class="erro" id="tel-erro" role="alert"></p>
    </form>`,
  `<button type="button" class="btn btn-sec" data-fechar>Cancelar</button>
   <button type="submit" form="form-tel" class="btn btn-primario" id="tel-ok">Salvar número</button>`);
  const f = $('#form-tel');
  const inp = f.elements.tel;
  inp.addEventListener('input', () => {
    inp.value = U.mascaraTel(inp.value);
    $('#tel-erro').textContent = '';
    const novo = U.normTel(inp.value);
    const outro = novo && novo !== telVelho && S.clientes.find((c) => c.id === novo);
    $('#tel-erro').innerHTML = outro ? `<span style="color:var(--texto)">⚠️ Esse número já é de <b>${esc(outro.nome)}</b>. Se for a mesma pessoa, salve: os dois cadastros viram um só (pedidos e totais somados).</span>` : '';
  });
  setTimeout(() => { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }, 50);
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const novo = U.normTel(inp.value);
    if (!novo) { $('#tel-erro').textContent = 'Número inválido. Digite com DDD, ex.: (71) 99999-1234'; inp.focus(); return; }
    if (novo === telVelho) { $('#tel-erro').textContent = 'É o mesmo número. Mude os dígitos errados.'; return; }
    const btn = $('#tel-ok');
    btn.disabled = true;
    btn.textContent = 'Corrigindo…';
    try {
      await corrigirTel(telVelho, novo);
      fecharModal();
      U.toast(`Número corrigido: ${U.fmtTel(novo)} ✓`);
      setTimeout(() => abrirCliente(novo), 300);
    } catch (err) {
      tratarErro(err);
      $('#tel-erro').textContent = 'Não foi possível corrigir. Confira a internet e tente de novo.';
      btn.disabled = false;
      btn.textContent = 'Salvar número';
    }
  });
}
async function corrigirTel(velho, novo) {
  const [sV, sN, pV, pN] = await Promise.all([
    getDoc(doc(db, 'clientes', velho)), getDoc(doc(db, 'clientes', novo)),
    getDocs(query(collection(db, 'pedidos'), where('clienteTel', '==', velho))),
    getDocs(query(collection(db, 'pedidos'), where('clienteTel', '==', novo))),
  ]);
  const a = sV.exists() ? sV.data() : {};
  const b = sN.exists() && !sN.data().trocadoPara ? sN.data() : null;
  const ms = (t) => U.toDate(t)?.getTime() ?? null;
  const menor = (x, y) => ((ms(x) ?? Infinity) <= (ms(y) ?? Infinity) ? x : y);
  const maior = (x, y) => ((ms(x) ?? -Infinity) >= (ms(y) ?? -Infinity) ? x : y);
  const todos = [...pV.docs, ...pN.docs].map((d) => ({ id: d.id, t: ms(d.data().criadoEm) || 0 })).sort((x, y) => y.t - x.t);
  const junto = { ...a, telefone: novo };
  delete junto.trocadoPara; delete junto.trocadoEm;
  if (b) {
    Object.assign(junto, {
      nome: b.nome || a.nome, apelido: b.apelido || a.apelido || '',
      totalPedidos: (a.totalPedidos || 0) + (b.totalPedidos || 0),
      totalGasto: U.round2((a.totalGasto || 0) + (b.totalGasto || 0)),
      criadoEm: menor(a.criadoEm, b.criadoEm), primeiroPedidoEm: menor(a.primeiroPedidoEm, b.primeiroPedidoEm),
      ultimoPedidoEm: maior(a.ultimoPedidoEm, b.ultimoPedidoEm),
      ultimoEndereco: (ms(b.ultimoPedidoEm) || 0) >= (ms(a.ultimoPedidoEm) || 0) ? (b.ultimoEndereco || a.ultimoEndereco) : (a.ultimoEndereco || b.ultimoEndereco),
    });
  }
  if (todos.length) junto.ultimosPedidos = todos.map((x) => x.id).slice(0, 20);
  Object.keys(junto).forEach((k) => junto[k] === undefined && delete junto[k]);
  // pedidos primeiro (em lotes de até 400), depois o cadastro
  const ids = pV.docs.map((d) => d.id);
  for (let i = 0; i < ids.length; i += 400) {
    const bt = writeBatch(db);
    ids.slice(i, i + 400).forEach((id) => bt.update(doc(db, 'pedidos', id), { clienteTel: novo }));
    await bt.commit();
  }
  const bt = writeBatch(db);
  bt.set(doc(db, 'clientes', novo), junto);
  // no número errado fica só o aviso (sem criadoEm: se o dono de verdade desse número
  // fizer um pedido, o site dele consegue regravar o cadastro do zero)
  bt.set(doc(db, 'clientes', velho), { nome: a.nome || 'Número corrigido', telefone: velho, totalPedidos: 0, totalGasto: 0, trocadoPara: novo, trocadoEm: serverTimestamp() });
  await bt.commit();
  // 📒 conta: passa para o número novo
  const cc = C.CONTAS.clientes[velho];
  const fechs = Object.entries(C.CONTAS.fechamentos).filter(([, x]) => x.tel === velho);
  if (cc || fechs.length) {
    await setDoc(doc(db, 'custos', 'contas'), {
      clientes: { ...(cc ? { [novo]: { ...(C.CONTAS.clientes[novo] || {}), ...cc } } : {}), [velho]: deleteField() },
      fechamentos: Object.fromEntries(fechs.map(([id]) => [id, { tel: novo }])),
    }, { merge: true });
  }
}

async function abrirCliente(id) {
  const r = linhasClientes().find((x) => x.id === id);
  if (!r) return;
  const e = r.ultimoEndereco;
  abrirModal(r.apelido ? `${r.nome} “${r.apelido}”` : r.nome, `
    <p style="margin-bottom:10px">${r.etq.html} ${r.sumido ? `<span class="tag tag-sumido">sumido há ${r.dias} dias</span>` : ''}</p>
    <div class="stats">
      <div class="stat"><small>Pedidos</small><strong>${r.totalPedidos}</strong></div>
      <div class="stat"><small>Total gasto</small><strong>${fmtBRL(r.totalGasto)}</strong></div>
      <div class="stat"><small>Ticket médio</small><strong>${fmtBRL(r.ticket)}</strong></div>
    </div>
    <div class="pc-bloco" style="margin-bottom:8px">📱 ${U.fmtTel(r.telefone)} <button type="button" class="link" id="cli-tel-corrigir">✏️ Corrigir número</button><br>
      📝 Cadastrou-se em ${r.cad ? `${U.fmtData(r.cad)} às ${U.fmtHoraMin(r.cad)}` : '—'}<br>
      📅 Cliente desde ${U.fmtData(r.prim || U.toDate(r.criadoEm))} · último pedido ${U.fmtData(r.ult)}</div>
    <div class="pc-bloco" style="margin-bottom:16px">📍 ${e ? esc(enderecoTexto({ tipo: 'entrega', endereco: e }).replace(/^🛵 /, '')) : 'Nenhum endereço salvo'}</div>
    <div class="cartao-conta" id="cli-conta"></div>
    <h3 style="margin-bottom:10px">Histórico de pedidos</h3>
    <div id="cli-historico" class="lista-pedidos" style="grid-template-columns:1fr"><span class="sk sk-card"></span></div>`,
    `<button type="button" class="btn btn-perigo" id="cli-apagar">🗑️ Apagar cliente</button>
     <a class="btn btn-whats" href="${esc(U.linkWhats(r.telefone))}" target="_blank" rel="noopener">Chamar no WhatsApp</a>`);
  $('#cli-apagar').addEventListener('click', () => confirmarApagarCliente(r));
  $('#cli-tel-corrigir').addEventListener('click', () => abrirCorrigirTel(r.id));
  renderContaCliente(r);
  try {
    const snap = await getDocs(query(collection(db, 'pedidos'), where('clienteTel', '==', r.telefone)));
    const peds = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (U.toDate(b.criadoEm)?.getTime() || 0) - (U.toDate(a.criadoEm)?.getTime() || 0));
    $('#cli-historico').innerHTML = peds.length
      ? peds.map((p) => pedidoHTML(p, false)).join('')
      : '<p class="vazio">Nenhum pedido ainda.</p>';
  } catch (err) {
    tratarErro(err);
    $('#cli-historico').innerHTML = '<p class="erro">Não foi possível carregar o histórico.</p>';
  }
}

// =====================================================================
//  Ajustes
// =====================================================================
function preencherConfig() {
  const f = $('#form-config');
  const l = S.loja;
  S.cfgPreenchida = true;
  f.elements.nome.value = l.nome;
  $('#cfg-logo').innerHTML = fotoCampoHTML('logoUrl', l.logoUrl || '', 'Logo da pizzaria');
  f.elements.whatsapp.value = l.whatsapp ? U.fmtTel(l.whatsapp) : '';
  f.elements.endereco.value = l.endereco;
  f.elements.taxaEntrega.value = U.moneyInput(l.taxaEntrega);
  f.elements.pedidoMinimo.value = U.moneyInput(l.pedidoMinimo);
  f.elements.tempoEntrega.value = l.tempoEntrega || '';
  f.elements.tempoRetirada.value = l.tempoRetirada || '';
  f.elements.chavePix.value = l.chavePix;
  f.elements.pixNome.value = l.pixNome || '';
  f.elements.pixBanco.value = l.pixBanco || '';
  f.elements.taxaCartao.value = l.taxaCartao ? String(l.taxaCartao.toFixed(2)).replace('.', ',') : '';
  f.elements.msgProntoEntrega.value = l.msgProntoEntrega || U.MSG_PRONTO_PADRAO.entrega;
  f.elements.msgProntoRetirada.value = l.msgProntoRetirada || U.MSG_PRONTO_PADRAO.retirada;
  f.elements.ocultarIndisponiveis.checked = !!l.ocultarIndisponiveis;
  f.elements.limiteRecorrente.value = l.limiteRecorrente;
  f.elements.limiteVip.value = l.limiteVip;
  f.elements.diasSumido.value = l.diasSumido;
  $('#cfg-regra').innerHTML = Object.entries(U.REGRAS_PRECO)
    .map(([k, r]) => `<option value="${k}" ${l.regraPrecoPizza === k ? 'selected' : ''}>${r.nome}</option>`).join('');
  $('#cfg-pagamentos').innerHTML = Object.entries(U.PAGAMENTOS)
    .map(([k, n]) => `<label class="check"><input type="checkbox" name="pagamentos" value="${k}" ${l.pagamentos.includes(k) ? 'checked' : ''}> ${n}</label>`).join('');
  $('#cfg-horarios').innerHTML = U.ORDEM_SEMANA.map((d) => {
    const h = l.horarios[d] || {};
    return `<div class="horario-linha" data-dia="${d}">
      <label class="check"><input type="checkbox" data-h="aberto" ${h.aberto ? 'checked' : ''}> ${U.DIAS_NOME[d]}</label>
      <input type="time" data-h="abre" value="${esc(h.abre || '18:00')}" aria-label="${U.DIAS_NOME[d]} abre">
      <input type="time" data-h="fecha" value="${esc(h.fecha || '23:00')}" aria-label="${U.DIAS_NOME[d]} fecha">
    </div>`;
  }).join('');
  renderBairrosCfg();
  $('#cfg-horarios').insertAdjacentHTML('beforeend', '<small style="color:var(--texto-2)">Se fechar depois da meia-noite (ex.: 18:00 → 01:00), funciona normalmente.</small>');
  renderBotaoLoja();
}

// ---------- 🏘️ Bairros de entrega (salvam na hora, sem precisar do botão Salvar) ----------
function renderBairrosCfg() {
  const lista = U.bairrosLoja(S.loja);
  $('#cfg-bairros').innerHTML = `
    <p class="campo" style="margin-bottom:6px"><span>🏘️ Bairros de entrega (cada um com a sua taxa)</span></p>
    ${lista.map((b) => `<div class="bairro-linha">
      <input class="input" data-bairro-nome="${esc(b.id)}" value="${esc(b.nome)}" maxlength="40" aria-label="Nome do bairro">
      <input class="input" data-bairro-taxa="${esc(b.id)}" value="${esc(U.moneyInput(b.taxa) || '0')}" inputmode="decimal" aria-label="Taxa de ${esc(b.nome)}">
      <button type="button" class="btn-icone" data-bairro-del="${esc(b.id)}" aria-label="Excluir ${esc(b.nome)}">✕</button></div>`).join('')}
    <div class="bairro-linha">
      <input class="input" id="nb-nome" maxlength="40" placeholder="Nome do bairro">
      <input class="input" id="nb-taxa" inputmode="decimal" placeholder="Taxa R$">
      <button type="button" class="btn btn-sec btn-peq" id="nb-add">+ Adicionar</button></div>
    <small class="cu-dica" style="display:block">${lista.length
      ? `O cliente escolhe o bairro numa lista e a taxa entra sozinha. <b>Só dá para pedir entrega nestes bairros:</b> se o bairro dele não estiver aqui, ele não consegue finalizar com entrega e é orientado a retirar no local ou falar com vocês no WhatsApp. (A taxa única acima não é usada.)`
      : 'Nenhum bairro cadastrado: vale a <b>taxa única</b> acima e o cliente digita o bairro.'}</small>`;
}
async function salvarBairros(lista, msg) {
  lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  try {
    await setDoc(doc(db, 'config', 'loja'), { bairros: lista }, { merge: true });
    S.loja.bairros = lista;
    renderBairrosCfg();
    if (msg) U.toast(msg);
  } catch (err) { tratarErro(err); U.toast('Erro ao salvar os bairros.', 'erro-t'); }
}
function adicionarBairro() {
  const nome = $('#nb-nome').value.trim().replace(/\s+/g, ' ');
  const taxa = U.parseMoney($('#nb-taxa').value);
  if (!nome) { U.toast('Digite o nome do bairro.', 'erro-t'); $('#nb-nome').focus(); return; }
  const lista = U.bairrosLoja(S.loja).map((b) => ({ ...b }));
  if (lista.some((b) => U.norm(b.nome).trim() === U.norm(nome))) { U.toast('Esse bairro já está na lista.', 'erro-t'); return; }
  lista.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nome, taxa: Math.max(0, taxa) });
  salvarBairros(lista, `${nome} adicionado — taxa ${fmtBRL(taxa)} ✓`).then(() => $('#nb-nome')?.focus());
}
$('#cfg-bairros').addEventListener('click', (e) => {
  if (e.target.closest('#nb-add')) { adicionarBairro(); return; }
  const del = e.target.closest('[data-bairro-del]');
  if (del) {
    const b = U.bairrosLoja(S.loja).find((x) => x.id === del.dataset.bairroDel);
    if (!b || !confirm(`Excluir o bairro “${b.nome}”?`)) return;
    salvarBairros(U.bairrosLoja(S.loja).filter((x) => x.id !== b.id), `${b.nome} excluído`);
  }
});
$('#cfg-bairros').addEventListener('keydown', (e) => {
  // Enter dentro da lista de bairros não envia o formulário de Ajustes
  if (e.key !== 'Enter') return;
  e.preventDefault();
  if (e.target.id === 'nb-nome') $('#nb-taxa').focus();
  else if (e.target.id === 'nb-taxa') adicionarBairro();
  else e.target.blur();
});
$('#cfg-bairros').addEventListener('change', (e) => {
  const idN = e.target.dataset.bairroNome, idT = e.target.dataset.bairroTaxa;
  if (!idN && !idT) return;
  const lista = U.bairrosLoja(S.loja).map((b) => ({ ...b }));
  const b = lista.find((x) => x.id === (idN || idT));
  if (!b) return;
  if (idN) { const v = e.target.value.trim().replace(/\s+/g, ' '); if (!v) { renderBairrosCfg(); return; } b.nome = v; }
  if (idT) b.taxa = Math.max(0, U.parseMoney(e.target.value));
  salvarBairros(lista, `${b.nome}: taxa ${fmtBRL(b.taxa)} ✓`);
});

$('#form-config').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const zap = f.elements.whatsapp.value.trim();
  const whatsapp = zap ? U.normTel(zap) : '';
  if (zap && !whatsapp) { U.toast('WhatsApp inválido. Use DDD + número.', 'erro-t'); f.elements.whatsapp.focus(); return; }
  const pagamentos = $$('input[name="pagamentos"]:checked', f).map((i) => i.value);
  if (!pagamentos.length) { U.toast('Marque pelo menos uma forma de pagamento.', 'erro-t'); return; }
  const horarios = {};
  $$('.horario-linha', f).forEach((linha) => {
    horarios[linha.dataset.dia] = {
      aberto: $('[data-h="aberto"]', linha).checked,
      abre: $('[data-h="abre"]', linha).value || '18:00',
      fecha: $('[data-h="fecha"]', linha).value || '23:00',
    };
  });
  const int = (v, def) => Math.max(1, parseInt(v, 10) || def);
  const dados = {
    nome: f.elements.nome.value.trim() || 'Pizzaria',
    logoUrl: f.elements.logoUrl.value.trim(),
    whatsapp,
    endereco: f.elements.endereco.value.trim(),
    horarios,
    taxaEntrega: U.parseMoney(f.elements.taxaEntrega.value),
    pedidoMinimo: U.parseMoney(f.elements.pedidoMinimo.value),
    tempoEntrega: f.elements.tempoEntrega.value.trim().slice(0, 40),
    tempoRetirada: f.elements.tempoRetirada.value.trim().slice(0, 40),
    pagamentos,
    chavePix: f.elements.chavePix.value.trim(),
    pixNome: f.elements.pixNome.value.trim().slice(0, 80),
    pixBanco: f.elements.pixBanco.value.trim().slice(0, 60),
    taxaCartao: Math.max(0, U.round2(U.parseMoney(f.elements.taxaCartao.value) || 0)),
    msgProntoEntrega: f.elements.msgProntoEntrega.value.trim().slice(0, 600),
    msgProntoRetirada: f.elements.msgProntoRetirada.value.trim().slice(0, 600),
    regraPrecoPizza: f.elements.regraPrecoPizza.value,
    ocultarIndisponiveis: f.elements.ocultarIndisponiveis.checked,
    limiteRecorrente: int(f.elements.limiteRecorrente.value, 2),
    limiteVip: int(f.elements.limiteVip.value, 10),
    diasSumido: int(f.elements.diasSumido.value, 30),
  };
  const btn = $('#cfg-salvar');
  btn.disabled = true;
  try {
    await setDoc(doc(db, 'config', 'loja'), dados, { merge: true });
    U.toast('Ajustes salvos ✓');
    if (!whatsapp) U.toast('Atenção: sem WhatsApp configurado os clientes não conseguem finalizar.', 'erro-t');
  } catch (err) { tratarErro(err); U.toast('Erro ao salvar.', 'erro-t'); }
  btn.disabled = false;
});

// =====================================================================
//  Cardápio de exemplo (seed)
// =====================================================================
$('#btn-seed').addEventListener('click', async () => {
  if (!confirm('Cadastrar o cardápio de exemplo? Itens de exemplo já existentes serão sobrescritos.')) return;
  const b = writeBatch(db);
  const put = (col, id, d) => b.set(doc(db, col, id), d);

  put('categorias', 'pizzas', { nome: 'Pizzas', ordem: 0, ativo: true });
  put('categorias', 'bebidas', { nome: 'Bebidas', ordem: 1, ativo: true });
  put('categorias', 'adicionais', { nome: 'Adicionais', ordem: 2, ativo: true });

  const pizza = { categoriaId: 'pizzas', tipo: 'pizza', fotoUrl: '', preco: 0, disponivel: true, usaBordas: true, usaAdicionais: true, saboresPermitidos: [] };
  put('produtos', 'pizza-grande', { ...pizza, nome: 'Pizza Grande 35cm', descricao: '9 fatias · até 3 sabores', tamanho: 'Grande', fatias: 9, maxSabores: 3, destaque: true, ordem: 0 });
  put('produtos', 'pizza-media', { ...pizza, nome: 'Pizza Média', descricao: '6 fatias · até 2 sabores', tamanho: 'Média', fatias: 6, maxSabores: 2, destaque: false, ordem: 1 });
  const simples = { tipo: 'simples', fotoUrl: '', disponivel: true, destaque: false };
  put('produtos', 'refri-lata', { ...simples, categoriaId: 'bebidas', nome: 'Refrigerante lata 350ml', descricao: 'Coca-Cola, Guaraná ou Fanta — informe na observação', preco: 6, ordem: 0 });
  put('produtos', 'refri-2l', { ...simples, categoriaId: 'bebidas', nome: 'Refrigerante 2L', descricao: 'Coca-Cola, Guaraná ou Fanta — informe na observação', preco: 14, destaque: true, ordem: 1 });
  put('produtos', 'molho-alho', { ...simples, categoriaId: 'adicionais', nome: 'Molho de alho (porção)', descricao: 'Pote de 50ml', preco: 3, ordem: 0 });
  put('produtos', 'catupiry-extra', { ...simples, categoriaId: 'adicionais', nome: 'Catupiry extra (porção)', descricao: 'Pote de 50ml', preco: 5, ordem: 1 });

  const sabores = [
    ['calabresa', 'Calabresa', 'Mussarela, calabresa fatiada, cebola e orégano', 42, 52],
    ['mussarela', 'Mussarela', 'Molho de tomate, mussarela, tomate e orégano', 40, 50],
    ['frango-catupiry', 'Frango c/ Catupiry', 'Frango desfiado temperado, catupiry e milho', 46, 56],
    ['portuguesa', 'Portuguesa', 'Presunto, ovos, cebola, ervilha, azeitona e mussarela', 46, 58],
    ['atum', 'Atum', 'Atum sólido, cebola, mussarela e azeitona', 48, 58],
    ['bacon', 'Bacon', 'Mussarela, bacon crocante e cebola caramelizada', 46, 56],
    ['alho-oleo', 'Alho e Óleo', 'Mussarela, alho dourado no azeite e parmesão', 38, 48],
    ['chocolate', 'Chocolate', 'Chocolate ao leite com granulado', 44, 54],
  ];
  sabores.forEach(([id, nome, ingredientes, media, grande], i) =>
    put('sabores', id, { nome, ingredientes, fotoUrl: '', precos: { 'Média': media, Grande: grande }, grupo: ['calabresa', 'mussarela', 'alho-oleo'].includes(id) ? 'tradicional' : 'especial', disponivel: true, ordem: i }));

  put('bordas', 'sem-borda', { nome: 'Sem borda', preco: 0, disponivel: true, ordem: 0 });
  put('bordas', 'catupiry', { nome: 'Catupiry', preco: 8, disponivel: true, ordem: 1 });
  put('bordas', 'cheddar', { nome: 'Cheddar', preco: 8, disponivel: true, ordem: 2 });

  put('adicionais', 'bacon-extra', { nome: 'Bacon extra', preco: 5, disponivel: true, ordem: 0 });
  put('adicionais', 'azeitona', { nome: 'Azeitona', preco: 3, disponivel: true, ordem: 1 });
  put('adicionais', 'ovo', { nome: 'Ovo', preco: 3, disponivel: true, ordem: 2 });

  try {
    const loja = await getDoc(doc(db, 'config', 'loja'));
    if (!loja.exists()) b.set(doc(db, 'config', 'loja'), { ...U.DEFAULT_LOJA, nome: 'Pizzaria Exemplo', taxaEntrega: 5 });
    await b.commit();
    U.toast('Cardápio de exemplo cadastrado ✓');
    preencherConfig(); // mostra no formulário a config de exemplo recém-criada
  } catch (e) { tratarErro(e); U.toast('Erro ao cadastrar exemplo.', 'erro-t'); }
});

// =====================================================================
//  📒 Cliente de conta (paga no fim do mês) — ver js/contas.js
// =====================================================================
const marcando = new Set();
/** Pedido de cliente de conta entra na conta sozinho (fica fora do faturamento/balanço do dia) */
function marcarContas(lista) {
  if (!C.contasCarregadas()) return;
  for (const p of lista || []) {
    if (marcando.has(p.id) || !C.deveIrParaConta(p)) continue;
    marcando.add(p.id);
    updateDoc(doc(db, 'pedidos', p.id), { naConta: true }).catch((e) => { marcando.delete(p.id); tratarErro(e); });
  }
}
C.aoMudarContas(() => {
  marcarContas(S.pedidos);
  marcarContas(S.novos);
  if (S.view === 'pedidos') renderPedidos();
  if (S.view === 'clientes') renderClientes();
  if ($('#cli-conta')) renderContaCliente();
});
async function alternarConta(id) {
  const p = S.pedidos.find((x) => x.id === id);
  if (!p || p.contaFechamento) return;
  const ir = !p.naConta;
  try {
    await updateDoc(doc(db, 'pedidos', id), { naConta: ir });
    U.toast(ir ? `Pedido ${U.codigoPedido(id)} lançado na conta 📒` : `Pedido ${U.codigoPedido(id)} tirado da conta: entra no balanço do dia`);
  } catch (e) { tratarErro(e); U.toast('Não foi possível mudar.', 'erro-t'); }
}
// ---------- 🧾 Comprovante em imagem do pedido de cliente de conta (js/extrato-img.js) ----------
async function enviarComprovante(id, btn) {
  const p = S.pedidos.find((x) => x.id === id);
  if (!p) return;
  const txtBtn = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = 'Gerando…'; }
  try {
    // a conta em aberto do cliente (para mostrar quanto já deve, com este pedido)
    let abertos = [];
    try {
      const snap = await getDocs(query(collection(db, 'pedidos'), where('clienteTel', '==', p.clienteTel), where('naConta', '==', true)));
      abertos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.contaFechamento && x.status !== 'cancelado');
    } catch (e) { tratarErro(e); }
    if (!abertos.some((x) => x.id === p.id)) abertos.push(p);
    const soma = U.round2(abertos.reduce((t, x) => t + U.valorRecebido(x), 0));
    const cfg = C.contaDe(p.clienteTel);
    const nome = apelidoDe(p.clienteTel) || String(p.clienteNome || '').split(' ')[0];
    const resumo = [
      { rot: `Pedidos na sua conta (em aberto)`, valor: String(abertos.length) },
      { rot: 'Total da conta até agora', valor: soma, forte: true },
    ];
    if (cfg?.taxa) resumo.push({ rot: `No fechamento: + ${String(cfg.taxa).replace('.', ',')}% da conta`, valor: U.round2(soma * cfg.taxa / 100) });
    const blob = await X.gerarImagem({
      titulo: 'Comprovante do pedido', subtitulo: '📒 Lançado na sua conta',
      loja: S.loja, cliente: p.clienteNome,
      pedidos: [X.pedidoParaImagem(p)], resumo,
    });
    X.mostrarImagem({
      abrirModal, titulo: `🧾 Comprovante · ${U.codigoPedido(p.id)}`, blob,
      nomeArquivo: `comprovante-${U.codigoPedido(p.id)}.png`,
      linkConversa: linkZap(p.clienteTel, `Olá, ${nome}! 🍕 Segue o comprovante do seu pedido ${U.codigoPedido(p.id)} (${fmtBRL(U.valorRecebido(p))}), lançado na sua conta.`),
      mensagem: `Comprovante do pedido ${U.codigoPedido(p.id)} — ${S.loja.nome}`,
    });
  } catch (e) { console.error(e); U.toast('Não foi possível gerar a imagem.', 'erro-t'); }
  if (btn) { btn.disabled = false; btn.textContent = txtBtn; }
}
let contaClienteAtual = null;
function renderContaCliente(r = contaClienteAtual) {
  contaClienteAtual = r;
  const el = $('#cli-conta');
  if (!el || !r) return;
  const c = C.contaDe(r.telefone);
  el.innerHTML = c
    ? `<div class="conta-ativa">📒 <b>Cliente de conta</b> · acréscimo de <b>${String(c.taxa || 0).replace('.', ',')}%</b> no fechamento
        <div class="conta-botoes"><button type="button" class="btn btn-sec btn-peq" data-conta-cfg>✏️ Mudar %</button>
        <button type="button" class="btn btn-sec btn-peq" data-conta-sair>Deixar de ser conta</button></div>
        <small>Os pedidos dele entram na lista normal, mas ficam fora do faturamento e do balanço do dia até você fechar a conta em 🔒 → 🤝 Contas.</small></div>`
    : `<button type="button" class="btn btn-sec btn-peq" data-conta-cfg>📒 Tornar cliente de conta (paga no fim do mês)</button>`;
}
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-conta-cfg]')) {
    const r = contaClienteAtual;
    if (!r) return;
    const atual = C.contaDe(r.telefone);
    const txt = prompt(`Acréscimo da conta de ${r.nome} (%)\nEx.: 5 → no fechamento, o total ganha +5%. Use 0 para sem acréscimo.`, atual ? String(atual.taxa ?? 0).replace('.', ',') : '5');
    if (txt == null) return;
    const taxa = Number(String(txt).replace(',', '.').replace(/[^\d.]/g, ''));
    if (!Number.isFinite(taxa) || taxa < 0 || taxa > 100) { U.toast('Porcentagem inválida.', 'erro-t'); return; }
    try {
      await C.salvarClienteConta(r.telefone, { nome: r.nome, taxa, ativa: true });
      U.toast(atual ? `Acréscimo de ${r.nome}: ${txt}% ✓` : `${r.nome} agora é cliente de conta 📒 (os próximos pedidos entram na conta)`);
    } catch (err) { tratarErro(err); U.toast('Erro ao salvar.', 'erro-t'); }
  }
  if (e.target.closest('[data-conta-sair]')) {
    const r = contaClienteAtual;
    if (!r || !confirm(`${r.nome} deixa de ser cliente de conta? Os próximos pedidos voltam a entrar no balanço do dia. Os pedidos que já estão na conta continuam lá até você fechar.`)) return;
    try { await C.tirarClienteConta(r.telefone); U.toast(`${r.nome} não é mais cliente de conta`); } catch (err) { tratarErro(err); }
  }
});
