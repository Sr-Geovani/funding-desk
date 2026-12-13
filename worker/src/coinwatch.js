// Lastro de todas as moedas "no nosso alcance" (13/12): toda moeda da WhatToMine com volume ≥ 0,5 BTC por dia, em todo
// algoritmo que dá para alugar na NiceHash. De hora em hora guarda a margem de cada uma (receita do pool PPS por hash,
// já sem a taxa do pool e as perdas, ÷ aluguel mediano do livro + 3% da NiceHash) e acumula:
//   - % das horas com margem ≥ 2% (a regra de entrada do Monero);
//   - margem média nessas horas;
//   - capacidade: quanto dá para gastar por dia sem mexer no mercado = o menor entre 2% do volume da moeda e 10% do que o
//     mercado da NiceHash gasta por dia naquele algoritmo;
//   - potencial por dia = capacidade × fração do tempo ≥ 2% × margem média (bruto, antes das taxas de ordem e da venda).
// Roda na varredura (a cada 15 min), sem chamadas a mais: usa a WhatToMine e os livros que ela já lê e o aluguel do mapa.
import FDR from '../../radar.js';

export const COIN_RULES = { minVolBtc: 0.5, goPct: 2, volShare: 0.02, mktShare: 0.1, keepHours: 48, dropDays: 7, minPaying: 5, minMarketUsdDay: 1000 };

// rents[nh] = { rentBtcPerH, marketUsdDay, paying }
export function coinRows(wtm, rents, algos, { btcUsd, rentFeePct, poolFeePct, ppsFeePct = 4, lossPct = 2.5, rules = COIN_RULES } = {}) {
  const coins = FDR.wtmCoins(wtm), out = [];
  for (const a of algos) {
    const R = rents[a.nh];
    if (!R || !(R.rentBtcPerH > 0)) continue;
    const solo = a.nh === 'SHA256ASICBOOST', keep = solo ? 1 - (poolFeePct === undefined ? 2 : poolFeePct) / 100 : (1 - ppsFeePct / 100) * (1 - lossPct / 100);
    for (const c of coins) {
      if (c.algorithm !== a.wtm) continue;
      const vol = +c.exchange_rate_vol || 0, rev = FDR.coinRevenueBtc(c);
      if (vol < rules.minVolBtc || !(rev > 0)) continue;
      const mk = isFinite(R.marketUsdDay) ? R.marketUsdDay : null;
      const cap = btcUsd ? Math.min(vol * btcUsd * rules.volShare, mk !== null ? mk * rules.mktShare : Infinity) : null;
      out.push({ key: a.nh + ':' + c.tag, algo: a.nh, label: a.label, coin: c.tag, name: c.name || c.tag, volBtc: vol, pps: !solo,
        edgePct: (rev * keep / R.rentBtcPerH - 1) * 100, capUsd: cap, mkUsd: mk, paying: R.paying || 0,
        thin: (isFinite(R.paying) && R.paying < rules.minPaying) || (mk !== null && mk < rules.minMarketUsdDay) }); // sem o número de ordens (mapa antigo), julga só pelo tamanho do mercado
    }
  }
  return out;
}

export function coinWatchStep(prev, rows, now, rules = COIN_RULES) {
  const W = prev && prev.since ? JSON.parse(JSON.stringify(prev)) : { since: now, coins: {} }, hr = Math.floor(now / 3600e3) * 3600e3;
  for (const r of rows || []) {
    if (!isFinite(r.edgePct)) continue;
    const k = W.coins[r.key] || (W.coins[r.key] = { first: hr, n: 0, go: 0, pos: 0, sumGo: 0, h: [] });
    Object.assign(k, { algo: r.algo, label: r.label, coin: r.coin, name: r.name, pps: r.pps, volBtc: r.volBtc, capUsd: r.capUsd, mkUsd: r.mkUsd, paying: r.paying, thin: r.thin, edge: r.edgePct, seen: now });
    if (k.hr === hr) continue; // uma leitura por hora para cada moeda
    k.hr = hr; k.n++;
    const e = Math.min(r.edgePct, 100); // margem acima de 100% é livro raso ou dado quebrado: não infla a média
    if (r.edgePct > 0) k.pos++;
    if (r.edgePct >= rules.goPct) { k.go++; k.sumGo += e; }
    k.h.push(+r.edgePct.toFixed(1)); if (k.h.length > rules.keepHours) k.h.splice(0, k.h.length - rules.keepHours);
  }
  for (const [key, k] of Object.entries(W.coins)) if (now - (k.seen || 0) > rules.dropDays * 864e5) delete W.coins[key];
  W.at = now;
  return W;
}

export function coinWatchSummary(W, rules = COIN_RULES) {
  if (!W || !W.coins) return null;
  const list = Object.entries(W.coins).map(([key, k]) => {
    const goFrac = k.n ? k.go / k.n : 0, avgGo = k.go ? k.sumGo / k.go : null;
    return { key, algo: k.algo, label: k.label, coin: k.coin, name: k.name, pps: k.pps, volBtc: k.volBtc, edge: k.edge, hours: k.n, goPct: k.n ? goFrac * 100 : null,
      posPct: k.n ? k.pos / k.n * 100 : null, avgGoPct: avgGo, capUsd: k.capUsd, mkUsd: k.mkUsd, paying: k.paying, thin: k.thin,
      potUsdDay: k.capUsd && avgGo !== null ? k.capUsd * goFrac * avgGo / 100 : 0, h: k.h.slice(-24) };
  }).sort((a, b) => b.potUsdDay - a.potUsdDay || (b.edge ?? -1e9) - (a.edge ?? -1e9));
  return { since: W.since, at: W.at, goPct: rules.goPct, list };
}
