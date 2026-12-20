import { createAtomOneAdapter } from '../adapters/atomone.js';
import { createCosmosAdapter } from '../adapters/cosmos.js';
import { createGnoAdapter } from '../adapters/gno.js';

export async function loadRegistry() {
  const res = await fetch('./chains.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Failed to load chains.json (${res.status})`);
  return res.json();
}

export function resolveInitialChainId(registry) {
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('chain');
  const active = registry.chains.filter((c) => !c.disabled);
  if (requested && active.some((c) => c.id === requested)) return requested;
  return registry.defaultChain || active[0]?.id;
}

export function updateUrlChainParam(chainId) {
  const url = new URL(window.location.href);
  url.searchParams.set('chain', chainId);
  window.history.replaceState({}, '', url.toString());
}

export function createAdapter(chain) {
  if (chain.driver === 'atomone') return createAtomOneAdapter(chain);
  if (chain.driver === 'cosmos') return createCosmosAdapter(chain);
  if (chain.driver === 'gno') return createGnoAdapter(chain);
  throw new Error(`Unsupported driver: ${chain.driver}`);
}

export async function fetchWithFailover(baseUrls, path, init = {}) {
  const errors = [];
  for (const base of baseUrls) {
    const cleanBase = base.replace(/\/+$/, '');
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      const res = await fetch(`${cleanBase}${path}`, { ...init, signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) return { data: await res.json(), endpoint: cleanBase };
      errors.push(`${cleanBase}: HTTP ${res.status}`);
    } catch (err) {
      errors.push(`${cleanBase}: ${err.message}`);
    }
  }
  throw new Error(`All endpoints failed for ${path}: ${errors.join(' | ')}`);
}
