// Robô REAL do Monero (12/12): repete na NiceHash, com dinheiro de verdade, as decisões da operação simulada que passou
// na meta (40 janelas, 98% positivas). Nasce DESLIGADO.
//   off: não faz nada · ensaio: lê saldo e ordens pela API e diz o que faria, sem mudar nada · real: cria e ajusta a ordem.
// Uma ordem só (STANDARD, RandomX), apontada para o pool de Monero que você cadastrou na NiceHash (pagamento no seu
// endereço). Janela aberta na simulação → sobe a potência (e o preço, se o mercado passou da ordem); janela fechada →
// potência no mínimo. Quando a ordem acaba, abre outra se houver saldo. Travas: valor da ordem, gasto máximo por dia,
// e três erros seguidos da API desligam o robô (aviso no Telegram). A chave da NiceHash não tem permissão de saque.
// O que só o real mostra fica registrado a cada janela: o que a ordem pagou × o que a simulação gastou.
export const XMRBOT_RULES = { orderBtc: 0.001, maxOrderBtc: 0.003, maxDayUsd: 60, newOrderFeeBtc: 0.00001, priceAboveMarketPct: 0.5, maxErrors: 3 };

const usd2 = (x) => (x < 0 ? '−' : '') + 'US$' + Math.abs(x).toFixed(2).replace('.', ',');

// nh: cliente da NiceHash para RANDOMXMONERO (createClient com algorithm 'RANDOMXMONERO'); preços em BTC/EH/dia e limite em
// PH/s pela normalização do cliente (para o RandomX isso é só uma escala: 1 H/s = 1e-15 PH/s).
export async function xmrBotStep(B0, { cfg, sim, m, nh, now, btcUsd, rules = XMRBOT_RULES }) {
  const B = Object.assign({ orderId: null, day: null, paidDayBtc: 0, errors: 0, halted: null, log: [], windows: [], lastPaid: 0, win: null }, B0 || {});
  const events = [], mode = cfg.xmrMode || 'off', day = new Date(now).toISOString().slice(0, 10), say = (t) => { events.push(t); B.log = [{ t: now, text: t }].concat(B.log).slice(0, 40); };
  if (B.day !== day) { B.day = day; B.paidDayBtc = 0; }
  if (mode === 'off' || B.halted) return { bot: B, events };
  if (!cfg.xmrPoolId) { if (!B.noPoolAt || now - B.noPoolAt > 6 * 3600e3) { B.noPoolAt = now; say('Monero (robô): falta escolher o pool de Monero cadastrado na NiceHash (Mineração → Operação Monero).'); } return { bot: B, events }; }
  if (!(m && m.rentBtcPerH > 0) || !(btcUsd > 0)) return { bot: B, events };
  const tag = mode === 'real' ? 'Monero (REAL)' : 'Monero (ensaio)';
  try {
    const u = await nh.units(), market = (u.markets && u.markets[0]) || 'EU';
    const priceEH = m.rentBtcPerH / 1.03 * (1 + rules.priceAboveMarketPct / 100) * 1e18; // preço da ordem (a taxa de 3% a NiceHash cobra à parte)
    const wantH = sim && sim.on && sim.rateUsdDay ? sim.rateUsdDay / (m.rentBtcPerH * btcUsd) : 0, wantPH = Math.max(u.minLimitPH, Math.min(u.maxLimitPH, wantH / 1e15)), minPH = u.minLimitPH;
    // no ensaio a ordem é virtual (B.vOrder): as mensagens saem só nas mudanças, como no real
    const orders = await nh.myOrders(market), mine = mode === 'real' ? orders.find((o) => o.id === B.orderId && o.alive) || null : (B.vOrder || null);
    // quanto a ordem pagou desde a última leitura (para o limite do dia e para comparar com a simulação)
    if (mine && mode === 'real') { const d = Math.max(0, mine.paidBtc - (B.lastPaid || 0)); B.paidDayBtc += d; B.lastPaid = mine.paidBtc; if (B.win) B.win.paidBtc += d; }
    else if (mode === 'real' && B.orderId) { say(`${tag}: a ordem ${B.orderId} acabou o valor ou foi encerrada.`); B.orderId = null; B.lastPaid = 0; }
    const dayUsd = B.paidDayBtc * btcUsd;
    // janela: abre e fecha junto com a simulação; guarda o que a ordem pagou para comparar com o que a simulação gastou
    if (sim && sim.on && !B.win) B.win = { start: now, paidBtc: 0, simSpent0: sim.spentUsd || 0 };
    if (sim && !sim.on && B.win) { const w = Object.assign(B.win, { end: now, paidUsd: +(B.win.paidBtc * btcUsd).toFixed(4), simUsd: +(((sim.spentUsd || 0) - B.win.simSpent0)).toFixed(4) }); B.windows = [w].concat(B.windows).slice(0, 60); B.win = null; }
    if (mode === 'real' && dayUsd >= (cfg.xmrMaxDayUsd || rules.maxDayUsd)) { if (mine && mine.limitPH > minPH * 1.01) { if (mode === 'real') await nh.updateOrder(mine.id, { limitPH: minPH }); say(`${tag}: limite do dia atingido (${usd2(dayUsd)}); potência no mínimo até amanhã (UTC).`); } return { bot: B, events }; }
    if (!mine) {
      if (!(sim && sim.on)) return { bot: B, events };
      const amt = Math.min(rules.maxOrderBtc, Math.max(u.minOrderBtc || 0.001, cfg.xmrOrderBtc || rules.orderBtc));
      const bal = await nh.balance(), free = +((bal && (bal.available || bal.totalBalance)) || 0);
      if (free < amt + rules.newOrderFeeBtc) { if (!B.noFundsAt || now - B.noFundsAt > 6 * 3600e3) { B.noFundsAt = now; say(`${tag}: janela aberta, mas a carteira da NiceHash tem ${free.toFixed(6)} BTC (precisa de ${(amt + rules.newOrderFeeBtc).toFixed(6)}).`); } return { bot: B, events }; }
      if (mode === 'real') { const o = await nh.createOrder({ market, priceEH, limitPH: wantPH, amountBtc: amt, poolId: cfg.xmrPoolId }); B.orderId = o.id; B.lastPaid = 0; } else B.vOrder = { priceEH, limitPH: wantPH };
      say(`${tag}: ${mode === 'real' ? 'abriu' : 'abriria'} ordem de ${amt.toFixed(6)} BTC no RandomX (${market}), margem ${m.edgePct.toFixed(1).replace('.', ',')}%, potência ${(wantPH * 1e15 / 1e6).toFixed(2)} MH/s.`);
    } else if (sim && sim.on) {
      const outbid = m.rentBtcPerH / 1.03 * 1e18 > mine.priceEH * 1.02, needUp = mine.limitPH < wantPH * 0.95;
      if (outbid || needUp) { if (mode === 'real') await nh.updateOrder(mine.id, Object.assign({ limitPH: wantPH }, outbid ? { priceEH } : {})); else B.vOrder = { priceEH: outbid ? priceEH : mine.priceEH, limitPH: wantPH }; say(`${tag}: ${mode === 'real' ? 'subiu' : 'subiria'} a potência para ${(wantPH * 1e15 / 1e6).toFixed(2)} MH/s${outbid ? ' e o preço para o do mercado' : ''} (margem ${m.edgePct.toFixed(1).replace('.', ',')}%).`); }
    } else if (mine.limitPH > minPH * 1.01) {
      if (mode === 'real') await nh.updateOrder(mine.id, { limitPH: minPH }); else B.vOrder = { priceEH: mine.priceEH, limitPH: minPH };
      say(`${tag}: ${mode === 'real' ? 'baixou' : 'baixaria'} a potência para o mínimo (janela fechou na simulação).`);
    }
    B.errors = 0;
  } catch (e) {
    B.errors++; B.lastErr = { t: now, msg: String(e.message || e).slice(0, 160) };
    if (B.errors >= rules.maxErrors) { B.halted = { t: now, why: `${rules.maxErrors} erros seguidos da NiceHash (${B.lastErr.msg})` }; say(`${tag}: ROBÔ DESLIGADO — ${B.halted.why}. A ordem, se existir, fica como está: confira na NiceHash.`); }
  }
  return { bot: B, events };
}

// Resumo: real × simulado nas janelas registradas.
export function xmrBotSummary(B) {
  if (!B) return null;
  const W = (B.windows || []).filter((w) => w.simUsd > 0), paid = W.reduce((a, w) => a + w.paidUsd, 0), sim = W.reduce((a, w) => a + w.simUsd, 0);
  return { orderId: B.orderId, halted: B.halted, errors: B.errors, lastErr: B.lastErr || null, log: (B.log || []).slice(0, 12), windows: (B.windows || []).slice(0, 10), paidDayBtc: B.paidDayBtc,
    cmp: W.length ? { n: W.length, paidUsd: +paid.toFixed(2), simUsd: +sim.toFixed(2), ratio: sim > 0 ? +(paid / sim).toFixed(3) : null } : null };
}
