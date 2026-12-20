/**
 * Live ecosystem marquee ticker:
 * - AtomOne & Gno.land block heights (direct public REST/RPC)
 * - Live ATONE -> PHOTON conversion rate
 * - Free public market prices (CoinGecko with graceful fallback)
 */
import { fetchWithFailover } from './router.js';

const FALLBACK_PRICES = {
  GNOT: { price: 0.0472, change: 2.4 },
  GNS: { price: 0.0185, change: 1.2 },
  ATONE: { price: 0.0644, change: 8.8 },
  PHOTON: { price: 0.0094, change: 9.0 }
};

async function fetchBlockHeightAtomOne(restList) {
  try {
    const { data } = await fetchWithFailover(restList, '/cosmos/base/tendermint/v1beta1/blocks/latest');
    return Number(data?.block?.header?.height || 0) || null;
  } catch {
    return null;
  }
}

async function fetchBlockHeightGno(rpcUrl = 'https://rpc.gno.land:443') {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(`${rpcUrl.replace(/\/+$/, '')}/status`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    return Number(data?.result?.sync_info?.latest_block_height || 0) || null;
  } catch {
    return null;
  }
}

async function fetchPrices() {
  const out = structuredClone(FALLBACK_PRICES);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    const url = 'https://api.coingecko.com/api/v3/simple/price?ids=atomone,photon-2,gnoland&vs_currencies=usd&include_24hr_change=true';
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const d = await res.json();
      if (d.atomone?.usd) out.ATONE = { price: d.atomone.usd, change: d.atomone.usd_24h_change ?? out.ATONE.change };
      if (d['photon-2']?.usd) out.PHOTON = { price: d['photon-2'].usd, change: d['photon-2'].usd_24h_change ?? out.PHOTON.change };
      if (d.gnoland?.usd) out.GNOT = { price: d.gnoland.usd, change: d.gnoland.usd_24h_change ?? out.GNOT.change };
    }
  } catch (_) {}
  return out;
}

function fmtChange(pct) {
  const n = Number(pct || 0);
  const sign = n >= 0 ? '+' : '';
  return { text: `${sign}${n.toFixed(1)}%`, cls: n >= 0 ? 'pos' : 'neg' };
}

function renderPillsHtml(data) {
  const mkPrice = (dotCls, sym, obj) => {
    const ch = fmtChange(obj.change);
    return `
      <span class="ticker-pill">
        <span class="dot ${dotCls}"></span>
        <strong>$${sym}</strong>
        <span class="mono">$${Number(obj.price).toFixed(4)}</span>
        <span class="chg ${ch.cls}">${ch.text}</span>
      </span>
    `;
  };

  return `
    <span class="ticker-pill feed-pill">
      <span class="dot dot-teal"></span>
      <span>GnoSwap + Market Feeds</span>
    </span>
    ${mkPrice('dot-green', 'GNOT', data.prices.GNOT)}
    ${mkPrice('dot-teal', 'GNS', data.prices.GNS)}
    ${mkPrice('dot-dark', 'ATONE', data.prices.ATONE)}
    ${mkPrice('dot-indigo', 'PHOTON', data.prices.PHOTON)}
    <span class="ticker-pill">
      <span class="dot dot-green"></span>
      <span class="chain-lbl gno">Gno</span>
      <span class="mono">#${data.gnoHeight ? data.gnoHeight.toLocaleString() : 'syncing…'}</span>
    </span>
    <span class="ticker-pill">
      <span class="dot dot-indigo"></span>
      <span class="chain-lbl atone">AtomOne</span>
      <span class="mono">#${data.atoneHeight ? data.atoneHeight.toLocaleString() : 'syncing…'}</span>
    </span>
    ${data.photonRate ? `
      <span class="ticker-pill">
        <span class="dot dot-amber"></span>
        <span>1 ATONE ≈ <strong class="mono">${Number(data.photonRate).toFixed(4)}</strong> PHOTON</span>
      </span>
    ` : ''}
  `;
}

export async function startMarqueeTicker(trackEl, registry) {
  const atoneChain = registry.chains.find((c) => c.id === 'atomone-1') || registry.chains[0];
  const gnoChain = registry.chains.find((c) => c.driver === 'gno');

  async function refresh() {
    const [prices, atoneHeight, gnoHeight, rateRes] = await Promise.all([
      fetchPrices(),
      atoneChain?.rest ? fetchBlockHeightAtomOne(atoneChain.rest) : Promise.resolve(null),
      fetchBlockHeightGno(gnoChain?.rpc?.[0]),
      atoneChain?.rest
        ? fetchWithFailover(atoneChain.rest, '/atomone/photon/v1/conversion_rate').catch(() => null)
        : Promise.resolve(null)
    ]);

    const html = renderPillsHtml({
      prices,
      atoneHeight,
      gnoHeight,
      photonRate: rateRes?.data?.conversion_rate || null
    });

    // Duplicate content twice for seamless infinite CSS marquee loop
    trackEl.innerHTML = `<div class="marquee-group">${html}</div><div class="marquee-group" aria-hidden="true">${html}</div>`;
  }

  await refresh();
  setInterval(refresh, 30000);
}
