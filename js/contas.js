// =====================================================================
//  📒 Contas (cliente que compra no mês e paga depois — "fiado")
//
//  Dados em custos/contas (só o admin lê/escreve: regra de custos/{doc}):
//    clientes:    { tel: { nome, taxa (%), ativa, desde (ms) } }
//    fechamentos: { id:  { tel, nome, pedidos[], linhas[], de, ate, qtd,
//                          vendaProdutos, entrega, subtotal, taxa, acrescimo,
//                          total, custo, lucro, fechadaEm (ms), pago } }
//  Nos pedidos: naConta: true (pedido do cliente de conta, fora do balanço
//  do dia) e, depois de fechar, contaFechamento: <id do fechamento>.
//  naConta: false = o dono tirou da conta de propósito (não marca de novo).
// =====================================================================
import { db, doc, onSnapshot, setDoc, deleteField } from './firebase-config.js?v=43';
import * as U from './utils.js?v=43';

const ref = () => doc(db, 'custos', 'contas');
export let CONTAS = { clientes: {}, fechamentos: {} };
let carregou = false;
const ouvintes = new Set();
let unsub = null;

export function ouvirContas(tratarErro) {
  if (unsub) return;
  unsub = onSnapshot(ref(), (s) => {
    const d = s.exists() ? s.data() : {};
    CONTAS = { clientes: d.clientes || {}, fechamentos: d.fechamentos || {} };
    carregou = true;
    ouvintes.forEach((f) => f());
  }, tratarErro);
}
export function pararContas() { unsub?.(); unsub = null; carregou = false; CONTAS = { clientes: {}, fechamentos: {} }; }
export const aoMudarContas = (f) => ouvintes.add(f);
export const contasCarregadas = () => carregou;

/** Configuração de conta do cliente (null = não é cliente de conta) */
export const contaDe = (tel) => (tel && CONTAS.clientes[tel]?.ativa ? CONTAS.clientes[tel] : null);
export const clientesConta = () => Object.entries(CONTAS.clientes).filter(([, c]) => c.ativa).map(([tel, c]) => ({ tel, ...c }))
  .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
export const fechamentosDe = (tel) => Object.entries(CONTAS.fechamentos).filter(([, f]) => f.tel === tel).map(([id, f]) => ({ id, ...f }))
  .sort((a, b) => b.fechadaEm - a.fechadaEm);
export const fechamentosNoDia = (ini, fim) => Object.entries(CONTAS.fechamentos).map(([id, f]) => ({ id, ...f }))
  .filter((f) => f.fechadaEm >= ini && f.fechadaEm < fim);

export function salvarClienteConta(tel, dados) {
  const atual = CONTAS.clientes[tel] || {};
  return setDoc(ref(), { clientes: { [tel]: { ...atual, ...dados, desde: atual.desde || Date.now() } } }, { merge: true });
}
export function tirarClienteConta(tel) {
  return setDoc(ref(), { clientes: { [tel]: { ...(CONTAS.clientes[tel] || {}), ativa: false } } }, { merge: true });
}
export function salvarFechamento(id, f) {
  return setDoc(ref(), { fechamentos: { [id]: f } }, { merge: true });
}
export function apagarFechamento(id) {
  return setDoc(ref(), { fechamentos: { [id]: deleteField() } }, { merge: true });
}

/** Pedido entra na conta sozinho? (cliente de conta, pedido feito depois de ele virar conta, não cancelado) */
export function deveIrParaConta(p) {
  const c = contaDe(p.clienteTel);
  if (!c || p.naConta !== undefined || p.status === 'cancelado') return false;
  const criado = U.toDate(p.criadoEm)?.getTime() || 0;
  return criado >= (c.desde || 0) - 60_000;
}
/** Pedido conta no balanço/faturamento do dia? (os da conta ficam de fora até a conta fechar) */
export const foraDoDia = (p) => p.naConta === true;

/** Resumo de uma linha do pedido para o extrato: "1x Pizza Grande (Calabresa / Mussarela) + 1x Pepsi 1L" */
export function resumoItens(p) {
  return (p.itens || []).map((it) => `${it.qtd}x ${it.nome}${it.sabores?.length ? ` (${it.sabores.map((s) => s.nome).join(' / ')})` : ''}${it.borda ? ` + borda ${it.borda.nome}` : ''}`).join(' + ');
}

/** Texto do extrato para mandar ao cliente pelo WhatsApp */
export function textoExtrato({ loja, nome, linhas, subtotal, taxa, acrescimo, total, de, ate, fechado }) {
  const L = [];
  L.push(`📒 *Extrato da conta — ${loja.nome || 'Pizzaria'}*`);
  L.push(`👤 ${nome}`);
  if (de && ate) L.push(`📅 ${U.fmtData(new Date(de))} a ${U.fmtData(new Date(ate))}${fechado ? '' : ' (em aberto)'}`);
  L.push('━━━━━━━━━━━━━━');
  linhas.forEach((l) => L.push(`${l.data} · ${l.codigo} · ${l.desc} — *${U.fmtBRL(l.valor)}*`));
  L.push('━━━━━━━━━━━━━━');
  L.push(`${linhas.length} pedido${linhas.length === 1 ? '' : 's'} · Subtotal: ${U.fmtBRL(subtotal)}`);
  if (taxa) L.push(`Acréscimo da conta (${String(taxa).replace('.', ',')}%): ${U.fmtBRL(acrescimo)}`);
  L.push(`*TOTAL A PAGAR: ${U.fmtBRL(total)}*`);
  if ((loja.chavePix || '').trim()) {
    L.push('', `🏦 *Chave Pix:* ${loja.chavePix.trim()}`);
    if ((loja.pixNome || '').trim()) L.push(`👤 *Nome:* ${loja.pixNome.trim()}`);
    if ((loja.pixBanco || '').trim()) L.push(`🏛️ *Banco:* ${loja.pixBanco.trim()}`);
  }
  L.push('', 'Obrigado pela preferência! 🍕');
  return L.join('\n');
}
