// Arbitragem entre mercados de hash SHA-256 (12/12): comprar hash num mercado e revender em outro.
//   NiceHash → Braiins: aluga na NiceHash e entrega o hash como vendedor na Braiins.
//   Braiins → NiceHash: compra na Braiins e entrega como vendedor na NiceHash.
//   NiceHash/Braiins → MiningRigRentals: aluga e anuncia como "máquina" na MRR (pouca procura: ~1% das máquinas alugadas).
// Preços em BTC por EH/s por dia. Custos: taxa de quem compra, taxa de quem vende e ~1% de perda de shares na revenda
// (o hash passa por dois servidores; share atrasada não é paga). Se os mercados aceitam hash revendido é questão dos
// termos de uso de cada um: o monitor só mede se a conta fecharia. Referência: o "hashprice" (o que minerar paga).
export const HASH_FEES = { nhBuyPct: 3, nhSellPct: 2, brBuyPct: 0, brSellPct: 0, mrrOwnerPct: 3, shareLossPct: 1 };

export function hashArbRoutes({ nh, br, mrr, breakEvenEH = null, fees = HASH_FEES }) {
  const out = [], f = (p) => p / 100;
  const add = (id, label, buy, sell, extra) => { if (buy > 0 && sell > 0) out.push(Object.assign({ id, label, buyEH: +buy.toFixed(5), sellEH: +sell.toFixed(5), netPct: +((sell / buy - 1) * 100).toFixed(3) }, extra || {})); };
  const nhBuy = nh && nh.bidEH ? nh.bidEH * (1 + f(fees.nhBuyPct)) : null, nhSell = nh && (nh.medianEH || nh.fillEH) ? (nh.medianEH || nh.fillEH) * (1 - f(fees.nhSellPct)) * (1 - f(fees.shareLossPct)) : null;
  // Braiins (12/12, corrigido): quem vende recebe a própria oferta e só é atendido até o preço de corte das ofertas; quem
  // compra precisa dar lance pelo menos nesse corte. A média paga pelos compradores (lances até 1,19) não é preço de venda.
  const brCut = br && (br.clearEH || br.bestAskEH), brBuy = brCut ? brCut * (1 + f(fees.brBuyPct)) : null, brSell = brCut ? brCut * (1 - f(fees.brSellPct)) * (1 - f(fees.shareLossPct)) : null;
  const mrrSell = mrr && (mrr.suggestedEH || mrr.lowestEH) ? (mrr.suggestedEH || mrr.lowestEH) * (1 - f(fees.mrrOwnerPct)) * (1 - f(fees.shareLossPct)) : null;
  const util = mrr && mrr.availPH > 0 ? +(mrr.rentedPH / mrr.availPH * 100).toFixed(1) : null;
  add('nh>br', 'aluga na NiceHash, entrega na Braiins', nhBuy, brSell);
  add('br>nh', 'compra na Braiins, entrega na NiceHash', brBuy, nhSell);
  add('nh>mrr', 'aluga na NiceHash, anuncia na MRR', nhBuy, mrrSell, { utilPct: util });
  add('br>mrr', 'compra na Braiins, anuncia na MRR', brBuy, mrrSell, { utilPct: util });
  if (breakEvenEH) { add('nh>mine', 'aluga na NiceHash e minera BCH (referência)', nhBuy, breakEvenEH); add('br>mine', 'compra na Braiins e minera BCH (referência)', brBuy, breakEvenEH); }
  return out.sort((a, b) => b.netPct - a.netPct);
}

// Persistência: só conta o que continua positivo na leitura seguinte (3 min); guarda frequência e máximo por rota.
export function hashArbStep(prev, { now, routes }) {
  // v3 (12/12): recomeça sem as leituras com preço velho e com a média dos compradores da Braiins
  const H = prev && prev.since && prev.v === 3 ? JSON.parse(JSON.stringify(prev)) : { v: 3, since: now, scans: 0, by: {}, series: [] }, seen = new Set(H.lastPos || []), events = [];
  H.scans++;
  for (const r of routes) {
    if (r.id.endsWith('>mine')) continue;
    const b = H.by[r.id] || (H.by[r.id] = { label: r.label, n: 0, pos: 0, conf: 0, max: -Infinity });
    // MRR com pouca procura (menos de 20% das máquinas alugadas): a conta fecha no papel, mas ninguém aluga — não avisa
    const thinMrr = r.id.endsWith('>mrr') && !(r.utilPct >= 20);
    b.n++; if (r.netPct > 0) b.pos++; if (r.netPct > 0 && seen.has(r.id)) { b.conf++; if (!thinMrr && (!H.told || now - H.told > 6 * 3600e3)) { H.told = now; events.push(`Arbitragem de hash: ${r.label} fecharia com ${r.netPct.toFixed(2).replace('.', ',')}% depois das taxas e da perda de shares, confirmada em duas leituras (compra ${r.buyEH}, venda ${r.sellEH} BTC por EH/s por dia).`); } }
    b.max = Math.max(b.max, r.netPct); b.last = r.netPct;
  }
  H.lastPos = routes.filter((r) => r.netPct > 0 && !r.id.endsWith('>mine')).map((r) => r.id);
  const best = routes.find((r) => !r.id.endsWith('>mine')) || null;
  H.series.push([now, best ? best.netPct : null]); if (H.series.length > 3000) H.series.splice(0, H.series.length - 3000);
  H.now = { at: now, routes }; H.lastTs = now;
  return { hashArb: H, events };
}
