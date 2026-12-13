// Testes do robô real do Monero e da arbitragem entre mercados de hash. Rodar: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { xmrBotStep, xmrBotSummary } from '../worker/src/xmrbot.js';
import { hashArbRoutes, hashArbStep } from '../worker/src/hasharb.js';

const fakeNh = (calls, opts = {}) => {
  const orders = [];
  return {
    calls, orders,
    units: async () => ({ markets: ['EU'], minLimitPH: 1e-10, maxLimitPH: 1e-5, minOrderBtc: 0.001 }),
    myOrders: async () => orders.filter((o) => o.alive),
    balance: async () => ({ available: String(opts.balance === undefined ? 0.005 : opts.balance) }),
    createOrder: async (o) => { calls.push(['create', o]); const x = Object.assign({ id: 'o1', alive: true, paidBtc: 0 }, o); orders.push(x); return x; },
    updateOrder: async (id, b) => { calls.push(['update', id, b]); const x = orders.find((o) => o.id === id); Object.assign(x, b); if (opts.failUpdate) throw new Error('5061'); return {}; }
  };
};
const cfg = (mode, extra) => Object.assign({ xmrMode: mode, xmrPoolId: 'pool-xmr', xmrOrderBtc: 0.001, xmrMaxDayUsd: 60 }, extra || {});
const m = { rentBtcPerH: 4.6e-10, revBtcPerH: 4.8e-10, edgePct: 4.3 };
const simOn = { on: true, rateUsdDay: 300, spentUsd: 10 }, simOff = { on: false, rateUsdDay: 300, spentUsd: 12 };

test('robô do Monero: desligado não chama nada; ensaio diz o que faria sem mudar nada e só nas mudanças', async () => {
  const calls = [], nh = fakeNh(calls);
  let r = await xmrBotStep(null, { cfg: cfg('off'), sim: simOn, m, nh, now: 1, btcUsd: 50000 }); assert.equal(r.events.length, 0);
  r = await xmrBotStep(null, { cfg: cfg('ensaio'), sim: simOn, m, nh, now: 1, btcUsd: 50000 });
  assert.match(r.events[0], /ensaio.*abriria ordem de 0\.001000 BTC/); assert.equal(calls.length, 0, 'ensaio não cria nem muda ordem');
  r = await xmrBotStep(r.bot, { cfg: cfg('ensaio'), sim: simOn, m, nh, now: 2, btcUsd: 50000 }); assert.equal(r.events.length, 0, 'janela continua: sem mensagem repetida');
  r = await xmrBotStep(r.bot, { cfg: cfg('ensaio'), sim: simOff, m, nh, now: 3, btcUsd: 50000 }); assert.match(r.events[0], /baixaria a potência para o mínimo/);
});

test('robô do Monero: real abre a ordem no pool escolhido, sobe e baixa a potência com a janela, compara pago × simulado', async () => {
  const calls = [], nh = fakeNh(calls);
  let r = await xmrBotStep(null, { cfg: cfg('real'), sim: simOn, m, nh, now: 1, btcUsd: 50000 });
  assert.equal(calls[0][0], 'create'); assert.equal(calls[0][1].poolId, 'pool-xmr'); assert.equal(calls[0][1].amountBtc, 0.001);
  close(calls[0][1].limitPH * 1e15, 300 / (4.6e-10 * 50000), 1e-3);
  nh.orders[0].paidBtc = 0.0002; // a ordem pagou US$10 nesta janela
  r = await xmrBotStep(r.bot, { cfg: cfg('real'), sim: { on: false, rateUsdDay: 300, spentUsd: 20 }, m, nh, now: 2, btcUsd: 50000 });
  assert.deepEqual(calls[1], ['update', 'o1', { limitPH: 1e-10 }]);
  const S = xmrBotSummary(r.bot); assert.equal(S.cmp.n, 1); close(S.cmp.paidUsd, 10, 1e-9); close(S.cmp.simUsd, 10, 1e-9);
});

test('robô do Monero: sem pool não opera; sem saldo avisa; três erros seguidos desligam', async () => {
  let r = await xmrBotStep(null, { cfg: cfg('real', { xmrPoolId: '' }), sim: simOn, m, nh: fakeNh([]), now: 1, btcUsd: 50000 }); assert.match(r.events[0], /falta escolher o pool/);
  r = await xmrBotStep(null, { cfg: cfg('real'), sim: simOn, m, nh: fakeNh([], { balance: 0.0005 }), now: 1, btcUsd: 50000 }); assert.match(r.events[0], /carteira da NiceHash tem 0\.000500 BTC/);
  const bad = { units: async () => { throw new Error('API fora'); } };
  let b = null; for (let i = 0; i < 3; i++) b = (await xmrBotStep(b, { cfg: cfg('real'), sim: simOn, m, nh: bad, now: i, btcUsd: 50000 })).bot;
  assert.ok(b.halted); const again = await xmrBotStep(b, { cfg: cfg('real'), sim: simOn, m, nh: bad, now: 9, btcUsd: 50000 }); assert.equal(again.events.length, 0);
});

test('arbitragem de hash: rotas líquidas de taxa e perda de share; só confirma o que se repete', () => {
  // dados reais da Braiins de 12/12: ofertas atendidas até 0,4743; compradores pagando em média 0,556 (lances até 1,19)
  const R = hashArbRoutes({ nh: { bidEH: 0.466, medianEH: 0.4681 }, br: { matchEH: 0.47239, avgEH: 0.556, clearEH: 0.47429, bestAskEH: 0.4649 }, mrr: { suggestedEH: 0.4933, availPH: 56176, rentedPH: 722 }, breakEvenEH: 0.4262 });
  const a = R.find((x) => x.id === 'nh>br'); close(a.netPct, (0.47429 * 0.99 / (0.466 * 1.03) - 1) * 100, 1e-3); assert.ok(a.netPct < 0, 'a média dos compradores (0,556) não entra como preço de venda');
  const c = R.find((x) => x.id === 'nh>mrr'); assert.ok(c.utilPct > 1 && c.utilPct < 2);
  assert.ok(R.every((x) => x.netPct < 0), 'hoje nenhuma rota fecha');
  const good = [{ id: 'nh>br', label: 'x', buyEH: 0.4, sellEH: 0.42, netPct: 5 }];
  let h = hashArbStep(null, { now: 1, routes: good }); assert.equal(h.events.length, 0);
  h = hashArbStep(h.hashArb, { now: 2, routes: good }); assert.match(h.events[0], /confirmada em duas leituras/);
});

function close(a, b, eps) { assert.ok(Math.abs(a - b) <= eps, `esperado ${b}, veio ${a}`); }

test('Braiins: preço de corte de quem vende = oferta mais cara sendo atendida (não a média dos compradores)', async () => {
  const { braiinsOf } = await import('../worker/src/hashmarkets.js');
  const b = braiinsOf({ bids: [{ price_sat: 119080000, hr_matched_ph: 17 }, { price_sat: 47239000, hr_matched_ph: 13 }], asks: [{ price_sat: 46490000, hr_matched_ph: 52 }, { price_sat: 47429000, hr_matched_ph: 400 }, { price_sat: 48000000, hr_matched_ph: 0 }] }, { last_avg_price_sat: 55595569 });
  assert.equal(b.clearEH, 0.47429); assert.ok(b.avgEH > 0.55);
});

test('arbitragem de hash: rota para a MRR com pouca procura não avisa', () => {
  const r = [{ id: 'br>mrr', label: 'x', buyEH: 0.474, sellEH: 0.478, netPct: 0.76, utilPct: 1.3 }];
  let h = hashArbStep(null, { now: 1, routes: r }); h = hashArbStep(h.hashArb, { now: 2, routes: r });
  assert.equal(h.events.length, 0); assert.equal(h.hashArb.by['br>mrr'].conf, 1);
});

// Meta do funding (12/12): 30 operações, lucro realista, sem as 3 maiores, rende acima da renda fixa.
import { fundGoal, fundPaperSummary } from '../worker/src/paperfund.js';
test('meta do funding: em teste, sorte e aprovação', () => {
  const day = 864e5, now = 50 * day;
  const lucky = [80, 67, 15].concat(Array(23).fill(-0.5));
  let g = fundGoal(lucky, { since: now - 42 * day, now, cdiPct: 13.65 });
  assert.equal(g.verdict, 'em teste'); assert.equal(g.checks.lucro, true); assert.equal(g.checks.semSorte, false);
  g = fundGoal(lucky.concat(Array(10).fill(-0.5)), { since: now - 42 * day, now, cdiPct: 13.65 });
  assert.equal(g.verdict, 'reprovada');
  const steady = Array(40).fill(4);
  g = fundGoal(steady, { since: now - 40 * day, now, cdiPct: 13.65 });
  assert.ok(Math.abs(g.barPct - 13.65 * 0.825 / 0.85) < 1e-9);
  assert.ok(g.aprPct > g.barPct); assert.equal(g.verdict, 'aprovada');
  g = fundGoal(Array(40).fill(0.5), { since: now - 40 * day, now, cdiPct: 13.65 });
  assert.equal(g.checks.renda, false); assert.equal(g.verdict, 'reprovada');
  const s = fundPaperSummary({ since: now - 10 * day, open: [], closed: [{ netUsd: 5, s: 'binance', l: 'bybit', notional: 1000, openedAt: 0, closedAt: day }] }, {}, { now });
  assert.equal(s.goal.n, 1); assert.equal(s.goal.verdict, 'em teste');
});

// Lastro de todas as moedas no alcance (13/12)
import { coinRows, coinWatchStep, coinWatchSummary } from '../worker/src/coinwatch.js';
test('lastro das moedas: linhas, uma leitura por hora, potencial', () => {
  const wtm = { coins: {
    A: { tag: 'QUAI', algorithm: 'Scrypt', block_time: 10, block_reward: 1, exchange_rate: 1e-6, nethash: 1e6, exchange_rate_vol: 1.2 },
    B: { tag: 'TINY', algorithm: 'Scrypt', block_time: 10, block_reward: 1, exchange_rate: 1e-6, nethash: 1e6, exchange_rate_vol: 0.1 },
    C: { tag: 'NICEHASH', algorithm: 'Scrypt', block_time: 10, block_reward: 1, exchange_rate: 1, nethash: 1, exchange_rate_vol: 99 } } };
  const rev = 86400 / 10 * 1 * 1e-6 / 1e6, keep = 0.96 * 0.975;
  const rents = { SCRYPT: { rentBtcPerH: rev * keep / 1.1, marketUsdDay: 20000, paying: 40 } };
  const rows = coinRows(wtm, rents, [{ nh: 'SCRYPT', wtm: 'Scrypt', label: 'Scrypt' }], { btcUsd: 50000 });
  assert.equal(rows.length, 1); assert.equal(rows[0].coin, 'QUAI');
  assert.ok(Math.abs(rows[0].edgePct - 10) < 1e-6);
  assert.equal(rows[0].capUsd, Math.min(1.2 * 50000 * 0.02, 2000));
  const h = 3600e3; let W = coinWatchStep(null, rows, 10 * h);
  W = coinWatchStep(W, rows, 10 * h + 600e3); // mesma hora: não conta de novo
  assert.equal(W.coins['SCRYPT:QUAI'].n, 1);
  W = coinWatchStep(W, [Object.assign({}, rows[0], { edgePct: -5 })], 11 * h);
  const s = coinWatchSummary(W).list[0];
  assert.equal(s.hours, 2); assert.equal(s.goPct, 50); assert.ok(Math.abs(s.avgGoPct - 10) < 1e-6);
  assert.ok(Math.abs(s.potUsdDay - 1200 * 0.5 * 0.1) < 1e-6);
  W = coinWatchStep(W, [], 11 * h + 8 * 864e5); assert.equal(Object.keys(W.coins).length, 0);
});
