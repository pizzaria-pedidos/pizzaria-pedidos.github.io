// Funções compartilhadas entre a página do cliente (cliente.js) e o painel (admin.js).

export const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab']; // índice = Date.getDay()
export const ORDEM_SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
export const DIAS_NOME = {
  dom: 'Domingo', seg: 'Segunda', ter: 'Terça', qua: 'Quarta', qui: 'Quinta', sex: 'Sexta', sab: 'Sábado',
};

export const PAGAMENTOS = { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' };

export const STATUS = {
  novo:      { nome: 'Novo',               cliente: 'Recebido' },
  preparo:   { nome: 'Em preparo',         cliente: 'Em preparo' },
  saiu:      { nome: 'Saiu para entrega',  cliente: 'Saiu para entrega' },
  pronto:    { nome: 'Pronto p/ retirada', cliente: 'Pronto para retirada' },
  concluido: { nome: 'Concluído',          cliente: 'Concluído' },
  cancelado: { nome: 'Cancelado',          cliente: 'Cancelado' },
};

export function fluxoStatus(tipo) {
  return tipo === 'retirada'
    ? ['novo', 'preparo', 'pronto', 'concluido']
    : ['novo', 'preparo', 'saiu', 'concluido'];
}

// ---------- Regra de preço da pizza (troque no painel: Ajustes > Cardápio) ----------
export const REGRAS_PRECO = {
  maior: { nome: 'Sabor mais caro', calc: (p) => Math.max(...p) },
  media: { nome: 'Média dos sabores', calc: (p) => p.reduce((a, b) => a + b, 0) / p.length },
};
export function precoPizza(precos, regra = 'maior') {
  if (!precos.length) return 0;
  return round2((REGRAS_PRECO[regra] || REGRAS_PRECO.maior).calc(precos));
}

// ---------- Grupos de preço dos sabores (Tradicionais, Especiais…) ----------
// Ficam em config/loja.gruposSabor: [{ id, nome, precos: { [tamanho]: valor } }].
// O preço do grupo é copiado para cada sabor do grupo ao "Salvar e aplicar".
export const GRUPOS_PADRAO = [
  { id: 'tradicional', nome: 'Tradicionais', precos: {} },
  { id: 'especial', nome: 'Especiais', precos: {} },
];
/** Separa os sabores pelos grupos (na ordem dos grupos); sem grupo vão para "Outros sabores" */
export function agruparSabores(sabores, grupos = []) {
  const out = grupos.map((g) => ({ grupo: g, sabores: sabores.filter((s) => s.grupo === g.id) }));
  const outros = sabores.filter((s) => !grupos.some((g) => g.id === s.grupo));
  if (outros.length) out.push({ grupo: { id: '', nome: out.some((x) => x.sabores.length) ? 'Outros sabores' : 'Sabores', precos: {} }, sabores: outros });
  return out.filter((x) => x.sabores.length);
}

// ---------- Configuração padrão da loja ----------
function horariosPadrao() {
  return Object.fromEntries(DIAS.map((d) => [d, { aberto: true, abre: '18:00', fecha: '23:00' }]));
}
export const DEFAULT_LOJA = {
  nome: 'Pizzaria',
  logoUrl: '',
  whatsapp: '',
  endereco: '',
  horarios: horariosPadrao(),
  fechadoManual: false,
  entregaAtiva: true,
  taxaEntrega: 0,
  pedidoMinimo: 0,
  tempoEntrega: '',   // ex.: "40 a 60 minutos" — vai no fim da mensagem do WhatsApp
  tempoRetirada: '',  // ex.: "20 a 30 minutos"
  pagamentos: ['pix', 'cartao', 'dinheiro'],
  chavePix: '',
  pixNome: '',    // nome de quem recebe o Pix (o cliente confere antes de pagar)
  pixBanco: '',   // banco / instituição
  taxaCartao: 0,  // R$ a mais quando o cliente paga no cartão (0 = sem taxa)
  msgProntoEntrega: '',   // vazio = usa MSG_PRONTO_PADRAO.entrega
  msgProntoRetirada: '',  // vazio = usa MSG_PRONTO_PADRAO.retirada
  regraPrecoPizza: 'maior',
  ocultarIndisponiveis: false,
  limiteRecorrente: 2,
  limiteVip: 10,
  diasSumido: 30,
};
export function mesclarLoja(dados) {
  const l = { ...DEFAULT_LOJA, ...(dados || {}) };
  l.horarios = { ...horariosPadrao(), ...((dados && dados.horarios) || {}) };
  l.gruposSabor = Array.isArray(dados?.gruposSabor) ? dados.gruposSabor : JSON.parse(JSON.stringify(GRUPOS_PADRAO));
  return l;
}

// ---------- Horário de funcionamento ----------
const minutos = (s) => {
  const [h, m] = String(s || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
export function fmtHora(s) {
  const [h, m] = String(s || '0:00').split(':');
  return `${Number(h)}h${m && m !== '00' ? m : ''}`;
}
// A loja fica em Salvador (UTC−3, sem horário de verão). Todas as contas de horário usam
// a hora de Salvador, não o fuso/relógio configurado no celular de quem abre o site.
const FUSO_MS = 3 * 3600 * 1000;
const DIA_MS = 24 * 3600 * 1000;
function horaBahia(agora) {
  const b = new Date(agora.getTime() - FUSO_MS);
  return { dia: b.getUTCDay(), t: b.getUTCHours() * 60 + b.getUTCMinutes(), meiaNoite: Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) + FUSO_MS };
}
const msDe = (x) => (x == null ? 0 : typeof x === 'number' ? x : typeof x.toMillis === 'function' ? x.toMillis() : x instanceof Date ? x.getTime() : Number(x.seconds || 0) * 1000);

/** Status só pelo horário do painel (sem o "Fechar agora"). */
function statusHorario(loja, agora) {
  const hs = loja.horarios || {};
  const { dia, t } = horaBahia(agora);
  // Expediente de ontem que passa da meia-noite (ex.: 18:00 → 01:00)
  const ontem = hs[DIAS[(dia + 6) % 7]];
  if (ontem?.aberto && minutos(ontem.fecha) <= minutos(ontem.abre) && t < minutos(ontem.fecha)) {
    return { aberta: true, texto: `Aberta · fecha às ${fmtHora(ontem.fecha)}` };
  }
  const hoje = hs[DIAS[dia]];
  if (hoje?.aberto) {
    const a = minutos(hoje.abre), f = minutos(hoje.fecha);
    const dentro = f > a ? t >= a && t < f : t >= a;
    if (dentro) return { aberta: true, texto: `Aberta · fecha às ${fmtHora(hoje.fecha)}` };
  }
  const prox = proximaAbertura(loja, agora);
  return prox ? { aberta: false, texto: `Fechada · abre ${prox.texto}`, abre: prox.texto } : { aberta: false, texto: 'Fechada', abre: '' };
}

/**
 * Próximo horário de abertura (hora de Salvador) depois de "agora".
 * pularHoje = não conta uma abertura que ainda vai acontecer hoje (usado pelo "Fechar agora"
 * antes do expediente: fechar às 17h significa "hoje não abro").
 * Retorna { quando: ms, texto: "hoje às 18h" | "amanhã às 18h" | "sexta às 18h" } ou null.
 */
export function proximaAbertura(loja, agora = new Date(), pularHoje = false) {
  const hs = loja.horarios || {};
  const { dia, t, meiaNoite } = horaBahia(agora);
  for (let i = 0; i <= 7; i++) {
    const d = DIAS[(dia + i) % 7];
    const h = hs[d];
    if (!h?.aberto) continue;
    if (i === 0 && (pularHoje || minutos(h.abre) <= t)) continue;
    const quando = i === 0 ? 'hoje' : i === 1 ? 'amanhã' : DIAS_NOME[d].toLowerCase();
    return { quando: meiaNoite + i * DIA_MS + minutos(h.abre) * 60000, texto: `${quando} às ${fmtHora(h.abre)}` };
  }
  return null;
}

/**
 * Até quando vale o "Fechar agora" tocado neste momento: até a próxima abertura do horário.
 * Loja aberta → até a abertura do próximo expediente (ex.: amanhã 18h).
 * Loja ainda fechada (ex.: 17h) → pula a abertura de hoje (ex.: amanhã 18h).
 */
export function fechadoAteAgora(loja, agora = new Date()) {
  const aberta = statusHorario(loja, agora).aberta;
  return proximaAbertura(loja, agora, !aberta)?.quando || null;
}

// ---------- Bairros de entrega (cadastrados no painel, cada um com a sua taxa) ----------
export const BAIRRO_FORA = '__fora';   // opção "Meu bairro não está na lista"
export const bairrosLoja = (l) => (Array.isArray(l?.bairros) ? l.bairros.filter((b) => b && b.id && String(b.nome || '').trim()) : []);

/** Quantos dias de CALENDÁRIO (em Salvador) separam a data de hoje: 0 = hoje, 1 = ontem, 2 = anteontem… */
export function diasCalendario(data, agora = new Date()) {
  if (!data) return null;
  return Math.round((horaBahia(agora).meiaNoite - horaBahia(new Date(data)).meiaNoite) / DIA_MS);
}
export const textoDias = (d) => (d == null ? '' : d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `${d}d`);

/** "hoje às 18h" / "amanhã às 18h" / "sexta às 18h" para um instante (hora de Salvador) */
function textoQuando(ms, agora) {
  const a = horaBahia(agora), b = horaBahia(new Date(ms));
  const dias = Math.round((b.meiaNoite - a.meiaNoite) / DIA_MS);
  const quando = dias <= 0 ? 'hoje' : dias === 1 ? 'amanhã' : DIAS_NOME[DIAS[b.dia]].toLowerCase();
  return `${quando} às ${fmtHora(`${Math.floor(b.t / 60)}:${String(b.t % 60).padStart(2, '0')}`)}`;
}

/** Retorna { aberta, texto, abre } — "abre" é tipo "hoje às 17h". */
export function statusLoja(loja, agora = new Date()) {
  if (loja.fechadoManual) {
    const ate = msDe(loja.fechadoAte);
    // "Fechar agora" vale até a próxima abertura; sem data (versões antigas) vale até reabrir no painel
    if (!ate || agora.getTime() < ate) {
      const abre = ate ? textoQuando(ate, agora) : '';
      return abre ? { aberta: false, texto: `Fechada · abre ${abre}`, abre, manual: true }
        : { aberta: false, texto: 'Fechada no momento', abre: '', manual: true };
    }
  }
  return statusHorario(loja, agora);
}

// ---------- Formatação ----------
export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const fmtBRL = (v) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
/** Quanto o cliente realmente pagou: o total, ou o valor do 💸 ajuste feito no painel */
export const valorRecebido = (p) => (p?.ajuste && typeof p.ajuste.recebido === 'number' ? p.ajuste.recebido : p?.total || 0);
/** Desconto do ajuste (positivo = recebeu menos que o total) */
export const descontoAjuste = (p) => (p?.ajuste ? round2((p.total || 0) - valorRecebido(p)) : 0);
export const numPedido = (n) => (n ? `#${String(n).padStart(4, '0')}` : '');

/**
 * Código do pedido mostrado ao cliente e no painel: 6 caracteres de letras e
 * números (ex.: K7Q2M9), sempre com pelo menos uma letra e um número.
 * É calculado a partir do ID do pedido — que o Firebase já gera aleatório —,
 * então é sempre o mesmo no WhatsApp, no site e no painel, sem gravar nada a
 * mais (nem mudar as regras do Firestore). Sem 0/O, 1/I/L para não confundir.
 */
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const DIGITOS = '23456789';
const ALFABETO = LETRAS + DIGITOS;
export function codigoPedido(id) {
  if (!id) return '';
  let a = 2166136261, b = 5381;
  for (const ch of String(id)) {
    a ^= ch.charCodeAt(0); a = Math.imul(a, 16777619) >>> 0;
    b = (Math.imul(b, 33) + ch.charCodeAt(0)) >>> 0;
  }
  let cod = '';
  for (let i = 0; i < 6; i++) {
    const fonte = i < 3 ? a : b;
    cod += ALFABETO[fonte % ALFABETO.length];
    if (i < 3) a = Math.floor(a / ALFABETO.length); else b = Math.floor(b / ALFABETO.length);
  }
  if (!/[0-9]/.test(cod)) cod = cod.slice(0, 5) + DIGITOS[a % DIGITOS.length];
  if (!/[A-Z]/.test(cod)) cod = LETRAS[b % LETRAS.length] + cod.slice(1);
  return cod;
}

/** "8,50" / "8.50" / "R$ 8,50" → 8.5 */
export function parseMoney(s) {
  let t = String(s ?? '').replace(/[^\d.,-]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(t);
  return Number.isFinite(n) ? round2(n) : 0;
}
export const moneyInput = (v) => (v ? String(v).replace('.', ',') : '');

/** Qualquer formato → "5571999999999" (ou null se inválido) */
export function normTel(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? '55' + d : null;
}
/** "5571999999999" → "(71) 99999-9999" */
export function fmtTel(tel) {
  let d = String(tel || '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  return mascaraTel(d);
}
/** Máscara enquanto digita */
export function mascaraTel(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  d = d.slice(0, 11);
  if (!d.length) return '';
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function toDate(ts) {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') return ts.toDate();
  if (ts instanceof Date) return ts;
  const d = new Date(ts);
  return isNaN(d) ? null : d;
}
const dois = (n) => String(n).padStart(2, '0');
export const fmtData = (d) => (d ? `${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}` : '—');
export const fmtHoraMin = (d) => (d ? `${dois(d.getHours())}:${dois(d.getMinutes())}` : '');
export const fmtDataHora = (d) => (d ? `${fmtData(d)} às ${fmtHoraMin(d)}` : '—');
export const fmtMesAno = (d) => (d ? `${dois(d.getMonth() + 1)}/${d.getFullYear()}` : '');

/** Escapa texto antes de colocar em innerHTML */
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/** Minúsculo e sem acento, para busca */
export const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const porOrdem = (a, b) =>
  (a.ordem ?? 9999) - (b.ordem ?? 9999) || String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');

// ---------- localStorage seguro (modo anônimo pode bloquear) ----------
export function lsGet(chave, padrao = null) {
  try {
    const v = localStorage.getItem(chave);
    return v == null ? padrao : JSON.parse(v);
  } catch {
    return padrao;
  }
}
export function lsSet(chave, valor) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem armazenamento */ }
}
export function lsDel(chave) {
  try { localStorage.removeItem(chave); } catch { /* sem armazenamento */ }
}

export function comTimeout(promessa, ms) {
  return Promise.race([
    promessa,
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)),
  ]);
}

/** Foto com emoji de reserva (aparece se não houver URL ou a imagem falhar) */
export function fotoHTML(url, emoji, classe) {
  return `<div class="${classe}" data-emoji="${esc(emoji)}">${
    url ? `<img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()">` : ''
  }</div>`;
}

/**
 * Lê uma foto escolhida da galeria/câmera e devolve uma versão pequena
 * (lado maior = `max` px, JPEG) como texto "data:image/jpeg;base64,…".
 * Ela é guardada direto no documento do produto/sabor no Firestore — assim não
 * precisa do Firebase Storage (que hoje exige o plano pago Blaze).
 * Tenta ficar abaixo de ~`limiteKB` (diminui a qualidade se precisar).
 */
export function comprimirImagem(arquivo, max = 640, limiteKB = 120) {
  return new Promise((resolve, reject) => {
    if (!arquivo || !/^image\//.test(arquivo.type || 'image/')) return reject(new Error('Escolha um arquivo de imagem.'));
    const url = URL.createObjectURL(arquivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const escala = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * escala));
      const h = Math.max(1, Math.round(img.naturalHeight * escala));
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const g = cv.getContext('2d');
      g.fillStyle = '#ffffff';            // fundo branco (PNG transparente não fica preto)
      g.fillRect(0, 0, w, h);
      g.drawImage(img, 0, 0, w, h);
      let q = 0.8;
      let dados = cv.toDataURL('image/jpeg', q);
      while (dados.length > limiteKB * 1370 && q > 0.45) { q -= 0.1; dados = cv.toDataURL('image/jpeg', q); }
      resolve(dados);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível abrir essa imagem. Tente outra (JPG ou PNG).')); };
    img.src = url;
  });
}

/** Tempo de espera configurado no painel para o tipo do pedido ('' = não mostrar) */
export function tempoEspera(loja, tipo) {
  return String((tipo === 'retirada' ? loja.tempoRetirada : loja.tempoEntrega) || '').trim();
}

// ---------- Aviso "pedido pronto" (o dono envia ao cliente pelo WhatsApp) ----------
export const MSG_PRONTO_PADRAO = {
  entrega: 'Olá, {nome}! 🍕 Seu pedido {codigo} já está pronto e o motoboy já está a caminho. Obrigado pela preferência!',
  retirada: 'Olá, {nome}! 🍕 Seu pedido {codigo} já está pronto. Pode vir até o local retirar o seu pedido. Por favor, avise quando estiver a caminho. Obrigado!',
};
/** Troca {nome}, {codigo} e {total} na mensagem configurada para o tipo do pedido */
export function mensagemPronto(loja, pedido, dados) {
  const tipo = pedido.tipo === 'retirada' ? 'retirada' : 'entrega';
  const modelo = String((tipo === 'retirada' ? loja.msgProntoRetirada : loja.msgProntoEntrega) || '').trim() || MSG_PRONTO_PADRAO[tipo];
  return modelo
    .replace(/\{nome\}/gi, dados.nome || '')
    .replace(/\{codigo\}/gi, dados.codigo || '')
    .replace(/\{total\}/gi, fmtBRL(pedido.total));
}

/**
 * Link para abrir o WhatsApp com um número e (opcional) uma mensagem pronta.
 * Usa api.whatsapp.com/send em vez de wa.me: o redirecionamento do wa.me
 * estraga emojis (🍕, 🛵, 📲… viravam "?" ou "�"). O texto e o *negrito*
 * continuam iguais — só muda o endereço.
 */
export function linkWhats(tel, texto = '') {
  const num = String(tel || '').replace(/\D/g, '');
  return `https://api.whatsapp.com/send?phone=${num}${texto ? `&text=${encodeURIComponent(texto)}` : ''}`;
}

let toastTimer;
export function toast(msg, tipo = '') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast mostrar ${tipo}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = 'toast'), 2800);
}

/**
 * 💳 Taxa do cartão de um pedido. Não é um campo à parte (as regras do Firestore só
 * aceitam os campos de sempre no pedido do cliente): fica embutida no total.
 * total = subtotal + taxaEntrega + taxa do cartão.
 */
export function taxaCartaoDe(p) {
  if (!p || p.pagamento !== 'cartao') return 0;
  return Math.max(0, round2((p.total || 0) - (p.subtotal || 0) - (p.taxaEntrega || 0)));
}
/** Aviso curto mostrado ao cliente quando escolhe cartão */
export const avisoTaxaCartao = (v) => `Obs.: pagamentos no cartão têm taxa de ${fmtBRL(v)}.`;

/**
 * 🪙 Troco a devolver: cliente paga em dinheiro e informou "troco para" (p.troco).
 * Troco = valor que ele vai entregar − valor a receber (o total, ou o valor do 💸 ajuste, se houver).
 * null = sem troco informado / não é dinheiro. Negativo = o cliente informou menos que o total.
 */
export function trocoDe(p) {
  if (!p || p.pagamento !== 'dinheiro' || !(p.troco > 0)) return null;
  return round2(p.troco - valorRecebido(p));
}

/**
 * 🧴 Sachês (maionese / ketchup) — escolha OBRIGATÓRIA em cada pizza (desde 09/12/2026, para evitar desperdício).
 * Fica no item do pedido: it.sache = 'nenhum' | 'maionese' | 'ketchup' | 'ambos' (pedidos antigos não têm).
 */
export const SACHES = [
  ['nenhum', '🚫 Sem sachê'],
  ['maionese', 'Só maionese'],
  ['ketchup', 'Só ketchup'],
  ['ambos', 'Maionese e ketchup'],
];
export function textoSache(v) {
  if (!v) return '';
  if (v === 'nenhum') return 'Sem sachê';
  return `Sachê: ${{ maionese: 'só maionese', ketchup: 'só ketchup', ambos: 'maionese e ketchup' }[v] || v}`;
}
