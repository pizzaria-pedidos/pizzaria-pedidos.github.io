// =====================================================================
//  🧾 Imagens para o cliente de conta 📒 (comprovante do pedido e extrato do mês)
//  Desenhadas num <canvas> e salvas como PNG, para baixar ou compartilhar no WhatsApp.
//
//  👉 Para MUDAR O VISUAL: mexa no TEMA (cores, tamanhos, fonte) e, se quiser outra
//     arrumação, nas funções desenhar*() abaixo. Os dados vêm prontos de admin.js
//     (comprovante) e custos.js (extrato); aqui é só o desenho.
// =====================================================================
import * as U from './utils.js?v=50';

export const TEMA = {
  largura: 900,
  margem: 44,
  fundo: '#fff7ec',          // creme, igual ao site
  faixa: '#d63a26',          // vermelho da pizzaria (cabeçalho)
  faixa2: '#b02c1a',
  faixaTexto: '#ffffff',
  cartao: '#ffffff',
  borda: '#efdcc7',
  texto: '#2a1a12',
  texto2: '#7a6052',
  destaque: '#d63a26',       // total a pagar
  zebra: '#fbefe0',
  raio: 22,
  fonte: 'Nunito, "Segoe UI", Roboto, Arial, sans-serif',
};
const T = TEMA;
const f = (peso, px) => `${peso} ${px}px ${T.fonte}`;

/** quebra o texto em linhas que cabem na largura */
function quebrar(ctx, txt, max) {
  const out = [];
  for (const par of String(txt || '').split('\n')) {
    let linha = '';
    for (const p of par.split(' ')) {
      const t = linha ? `${linha} ${p}` : p;
      if (ctx.measureText(t).width > max && linha) { out.push(linha); linha = p; } else linha = t;
    }
    out.push(linha);
  }
  return out;
}
function retRedondo(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/**
 * dados = {
 *   titulo, subtitulo,                       // ex.: "Comprovante do pedido", "Pedido lançado na sua conta"
 *   loja: { nome, logoUrl, chavePix, pixNome, pixBanco },
 *   cliente, quando,                         // "Ronald Ronald", "Terça, 08/12/2026 · 20:30" ou o período
 *   pedidos: [{ data, codigo, itens: [{ qtd, nome, det, valor }], extras: [{ rot, valor }], total }],
 *   resumo: [{ rot, valor, forte }],         // forte = "TOTAL A PAGAR" grande
 *   pix: true/false, rodape,
 *   compacto: true = extrato do mês em tabela (uma linha por pedido), em vez de um cartão por pedido
 * }
 * Devolve um Blob PNG.
 */
export async function gerarImagem(d) {
  try { await Promise.all(['400', '700', '800', '900'].map((p) => document.fonts?.load(f(p, 24)))); } catch { /* sem a fonte: usa a do sistema */ }
  let logo = null;
  if (d.loja?.logoUrl && String(d.loja.logoUrl).startsWith('data:')) {
    logo = new Image(); logo.src = d.loja.logoUrl;
    try { await logo.decode(); } catch { logo = null; }
  }
  const medir = document.createElement('canvas').getContext('2d');
  const altura = desenhar(medir, d, logo, false);
  const cv = document.createElement('canvas');
  cv.width = T.largura; cv.height = Math.ceil(altura);
  desenhar(cv.getContext('2d'), d, logo, true);
  return new Promise((ok, erro) => cv.toBlob((b) => (b ? ok(b) : erro(new Error('não gerou a imagem'))), 'image/png'));
}

/** desenha tudo; com pintar=false só mede e devolve a altura */
function desenhar(ctx, d, logo, pintar) {
  const W = T.largura, M = T.margem, L = W - 2 * M;
  const brl = (v) => U.fmtBRL(v);
  let y = 0;
  const txt = (s, x, yy, fonte, cor, alinhar = 'left') => { if (!pintar) return; ctx.font = fonte; ctx.fillStyle = cor; ctx.textAlign = alinhar; ctx.fillText(s, x, yy); };

  // fundo
  if (pintar) { ctx.fillStyle = T.fundo; ctx.fillRect(0, 0, W, ctx.canvas.height); }

  // ---- cabeçalho vermelho: nome da loja + título ----
  const HF = 176;
  if (pintar) {
    const g = ctx.createLinearGradient(0, 0, W, HF); g.addColorStop(0, T.faixa); g.addColorStop(1, T.faixa2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, HF);
  }
  const xTxt = logo ? M + 128 : M;
  if (logo && pintar) {
    ctx.save(); ctx.beginPath(); ctx.arc(M + 52, 88, 52, 0, Math.PI * 2); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip(); ctx.drawImage(logo, M, 36, 104, 104); ctx.restore();
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(M + 52, 88, 52, 0, Math.PI * 2); ctx.stroke();
  }
  txt(d.loja?.nome || 'Pizzaria', xTxt, 80, f(900, 44), T.faixaTexto);
  txt(d.titulo || '', xTxt, 124, f(800, 28), 'rgba(255,255,255,.92)');
  if (d.subtitulo) txt(d.subtitulo, xTxt, 156, f(600, 21), 'rgba(255,255,255,.8)');
  y = HF + 40;

  // ---- cliente e data ----
  txt(`👤 ${d.cliente || ''}`, M, y, f(800, 30), T.texto);
  y += 38;
  if (d.quando) { txt(`📅 ${d.quando}`, M, y, f(600, 23), T.texto2); y += 34; }
  y += 14;

  // ---- extrato do mês: tabela compacta, uma linha por pedido (dia · o que pediu · valor) ----
  if (d.compacto && (d.pedidos || []).length) {
    const PAD = 22, CD = 118, CV = 150;            // colunas: dia | itens | valor
    const xI = M + PAD + CD, larI = L - 2 * PAD - CD - CV;
    const linhas = d.pedidos.map((p) => {
      ctx.font = f(600, 21);
      const ls = (p.itens || []).flatMap((it) => quebrar(ctx, `${it.qtd ? `${it.qtd}x ` : ''}${it.nome}${it.det ? ` — ${it.det}` : ''}`, larI));
      return { p, ls, h: Math.max(2, ls.length) * 28 + 22 };
    });
    const hCab = 50;
    const h = hCab + linhas.reduce((t, l) => t + l.h, 0) + 8;
    if (pintar) {
      ctx.fillStyle = T.cartao; retRedondo(ctx, M, y, L, h, T.raio); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = T.borda; ctx.stroke();
    }
    let yy = y + 34;
    txt('DIA', M + PAD, yy, f(800, 18), T.texto2);
    txt('O QUE PEDIU', xI, yy, f(800, 18), T.texto2);
    txt('VALOR', W - M - PAD, yy, f(800, 18), T.texto2, 'right');
    yy = y + hCab;
    linhas.forEach(({ p, ls, h: hl }, i) => {
      if (pintar && i % 2 === 0) { ctx.fillStyle = T.zebra; ctx.fillRect(M + 2, yy, L - 4, hl); }
      const [dia, data] = String(p.data || '').split(' · ');
      txt(data ? dia : '', M + PAD, yy + 30, f(800, 17), T.texto2);
      txt((data || dia || '').slice(0, 5), M + PAD, yy + (data ? 54 : 34), f(800, 22), T.texto);
      ls.forEach((s, k) => txt(s, xI, yy + 32 + k * 28, f(600, 21), T.texto));
      txt(U.fmtBRL(p.total), W - M - PAD, yy + 32, f(800, 22), T.texto, 'right');
      yy += hl;
    });
    y += h + 18;
  }

  // ---- pedidos (cada um num cartão) — usado no comprovante de 1 pedido ----
  for (const p of d.compacto ? [] : d.pedidos || []) {
    const PAD = 26, larg = L - 2 * PAD;
    // mede o cartão
    const linhas = [];
    let h = PAD + 32 + 14;                    // data + espaço
    for (const it of p.itens || []) {
      ctx.font = f(700, 25);
      const nomeL = quebrar(ctx, `${it.qtd ? `${it.qtd}x ` : ''}${it.nome}`, larg - 170);
      ctx.font = f(600, 21);
      const detL = it.det ? quebrar(ctx, it.det, larg - 20) : [];
      linhas.push({ it, nomeL, detL });
      h += nomeL.length * 32 + detL.length * 28 + 12;
    }
    h += (p.extras || []).length * 32;
    h += p.total != null ? 22 + 40 : 0;
    h += PAD - 6;
    if (pintar) {
      ctx.fillStyle = T.cartao; retRedondo(ctx, M, y, L, h, T.raio); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = T.borda; ctx.stroke();
    }
    let yy = y + PAD + 24;
    txt(p.data || '', M + PAD, yy, f(800, 24), T.texto);
    if (p.codigo) txt(`Pedido ${p.codigo}`, W - M - PAD, yy, f(700, 21), T.texto2, 'right');
    yy += 22;
    for (const { it, nomeL, detL } of linhas) {
      yy += 12;
      nomeL.forEach((s, i) => { yy += 32; txt(s, M + PAD, yy - 6, f(700, 25), T.texto); if (i === 0 && it.valor != null) txt(brl(it.valor), W - M - PAD, yy - 6, f(700, 25), T.texto, 'right'); });
      detL.forEach((s) => { yy += 28; txt(s, M + PAD + 18, yy - 6, f(600, 21), T.texto2); });
    }
    for (const e of p.extras || []) { yy += 32; txt(e.rot, M + PAD, yy - 6, f(600, 22), T.texto2); txt(brl(e.valor), W - M - PAD, yy - 6, f(600, 22), T.texto2, 'right'); }
    if (p.total != null) {
      yy += 22;
      if (pintar) { ctx.strokeStyle = T.borda; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(M + PAD, yy - 8); ctx.lineTo(W - M - PAD, yy - 8); ctx.stroke(); ctx.setLineDash([]); }
      yy += 32;
      txt('Total do pedido', M + PAD, yy, f(800, 25), T.texto);
      txt(brl(p.total), W - M - PAD, yy, f(900, 27), T.texto, 'right');
    }
    y += h + 18;
  }

  // ---- resumo da conta ----
  if ((d.resumo || []).length) {
    const PAD = 26;
    const h = PAD * 2 + d.resumo.reduce((t, r) => t + (r.forte ? 62 : 40), 0) - 6;
    if (pintar) { ctx.fillStyle = T.zebra; retRedondo(ctx, M, y, L, h, T.raio); ctx.fill(); }
    let yy = y + PAD;
    for (const r of d.resumo) {
      if (r.forte) {
        yy += 50;
        txt(r.rot, M + PAD, yy, f(900, 30), T.texto);
        txt(typeof r.valor === 'number' ? brl(r.valor) : r.valor, W - M - PAD, yy, f(900, 40), T.destaque, 'right');
        yy += 12;
      } else {
        yy += 34;
        txt(r.rot, M + PAD, yy, f(600, 23), T.texto2);
        txt(typeof r.valor === 'number' ? brl(r.valor) : String(r.valor), W - M - PAD, yy, f(800, 24), T.texto, 'right');
        yy += 6;
      }
    }
    y += h + 18;
  }

  // ---- Pix ----
  const pix = d.pix && (d.loja?.chavePix || '').trim();
  if (pix) {
    const ls = [`Chave Pix: ${d.loja.chavePix.trim()}`];
    if ((d.loja.pixNome || '').trim()) ls.push(`Nome: ${d.loja.pixNome.trim()}`);
    if ((d.loja.pixBanco || '').trim()) ls.push(`Banco: ${d.loja.pixBanco.trim()}`);
    const h = 30 + 38 + ls.length * 32 + 20;
    if (pintar) { ctx.fillStyle = '#e6f7f4'; retRedondo(ctx, M, y, L, h, T.raio); ctx.fill(); ctx.strokeStyle = '#32bcad'; ctx.lineWidth = 2; ctx.stroke(); }
    let yy = y + 30 + 22;
    txt('🏦 Pague com Pix', M + 26, yy, f(800, 25), '#0f5c52');
    yy += 10;
    for (const s of ls) { yy += 32; txt(s, M + 26, yy, f(700, 23), '#0f3d37'); }
    y += h + 18;
  }

  // ---- rodapé ----
  y += 18;
  txt(d.rodape || 'Obrigado pela preferência! 🍕', W / 2, y, f(800, 24), T.texto2, 'center');
  y += 30;
  txt(`gerado em ${U.fmtData(new Date())} às ${U.fmtHoraMin(new Date())}`, W / 2, y, f(600, 17), T.texto2, 'center');
  y += 34;
  return y;
}

/** "Calabresa / Mussarela · borda Catupiry · + 1x Bacon" */
export function detalheItem(it) {
  const p = [];
  if (it.sabores?.length) p.push(it.sabores.map((s) => s.nome).join(' / '));
  if (it.borda) p.push(`borda ${it.borda.nome}`);
  if (it.adicionais?.length) p.push(`+ ${it.adicionais.map((a) => `${a.qtd}x ${a.nome}`).join(', ')}`);
  return p.join(' · ');
}
/** um pedido do site → bloco da imagem */
export function pedidoParaImagem(p) {
  const d = U.toDate(p.criadoEm);
  const extras = [];
  if (p.taxaEntrega) extras.push({ rot: 'Entrega', valor: p.taxaEntrega });
  if (U.taxaCartaoDe(p)) extras.push({ rot: 'Taxa do cartão', valor: U.taxaCartaoDe(p) });
  if (p.ajuste) extras.push({ rot: U.descontoAjuste(p) >= 0 ? 'Desconto' : 'Acréscimo', valor: -U.descontoAjuste(p) });
  return {
    data: d ? `${['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'][d.getDay()]} · ${U.fmtData(d)} · ${U.fmtHoraMin(d)}` : '',
    codigo: U.codigoPedido(p.id),
    itens: (p.itens || []).map((it) => ({ qtd: it.qtd, nome: it.nome, det: detalheItem(it), valor: it.total })),
    extras,
    total: U.valorRecebido(p),
  };
}

/**
 * Janela com a imagem pronta: 📤 compartilhar (celular), ⬇️ baixar e 💬 abrir a conversa do cliente.
 * ui = { abrirModal, titulo, blob, nomeArquivo, linkConversa, mensagem }
 */
export function mostrarImagem(ui) {
  const url = URL.createObjectURL(ui.blob);
  const arquivo = new File([ui.blob], ui.nomeArquivo, { type: 'image/png' });
  const podeCompartilhar = !!navigator.canShare?.({ files: [arquivo] });
  ui.abrirModal(ui.titulo, `
    <div class="ext-img"><img src="${url}" alt="${U.esc(ui.titulo)}"></div>
    <p class="cu-dica" style="margin-top:10px">${podeCompartilhar
      ? 'Toque em <b>📤 Enviar</b> e escolha o WhatsApp → o cliente.'
      : 'Toque em <b>⬇️ Baixar imagem</b>, depois em <b>💬 Abrir conversa</b> e anexe a imagem (📎 → Fotos) na conversa.'}</p>`,
  `${podeCompartilhar ? '<button type="button" class="btn btn-whats" id="ext-share">📤 Enviar</button>' : ''}
   <a class="btn btn-sec" id="ext-baixar" href="${url}" download="${U.esc(ui.nomeArquivo)}">⬇️ Baixar imagem</a>
   ${ui.linkConversa ? `<a class="btn btn-sec" href="${U.esc(ui.linkConversa)}" target="_blank" rel="noopener">💬 Abrir conversa</a>` : ''}`);
  document.getElementById('ext-share')?.addEventListener('click', async () => {
    try { await navigator.share({ files: [arquivo], text: ui.mensagem || '' }); } catch (e) { if (e?.name !== 'AbortError') U.toast('Não deu para compartilhar. Use ⬇️ Baixar imagem.', 'erro-t'); }
  });
}
