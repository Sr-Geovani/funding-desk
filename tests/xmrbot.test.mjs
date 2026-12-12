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
  const R = hashArbRoutes({ nh: { bidEH: 0.466, medianEH: 0.4681 }, br: { matchEH: 0.4795, avgEH: 0.476 }, mrr: { suggestedEH: 0.4933, availPH: 56176, rentedPH: 722 }, breakEvenEH: 0.4262 });
  const a = R.find((x) => x.id === 'nh>br'); close(a.netPct, (0.476 * 0.99 / (0.466 * 1.03) - 1) * 100, 1e-3);
  const c = R.find((x) => x.id === 'nh>mrr'); assert.ok(c.utilPct > 1 && c.utilPct < 2);
  assert.ok(R.every((x) => x.netPct < 0), 'hoje nenhuma rota fecha');
  const good = [{ id: 'nh>br', label: 'x', buyEH: 0.4, sellEH: 0.42, netPct: 5 }];
  let h = hashArbStep(null, { now: 1, routes: good }); assert.equal(h.events.length, 0);
  h = hashArbStep(h.hashArb, { now: 2, routes: good }); assert.match(h.events[0], /confirmada em duas leituras/);
});

function close(a, b, eps) { assert.ok(Math.abs(a - b) <= eps, `esperado ${b}, veio ${a}`); }
