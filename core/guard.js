export function evaluateGuardrails(chain, action) {
  const rules = chain.guardrails || {};
  const checks = [];

  checks.push({
    id: 'paused',
    label: 'Circuit Breaker (Paused)',
    pass: !rules.paused,
    detail: rules.paused ? 'DAO treasury execution is paused.' : 'Active — execution permitted.'
  });

  if (action.payoutAmountBase !== undefined && rules.maxSinglePayout) {
    const amount = Number(action.payoutAmountBase);
    const pass = amount <= Number(rules.maxSinglePayout);
    checks.push({
      id: 'maxSinglePayout',
      label: 'MaxSinglePayout',
      pass,
      detail: `${amount.toLocaleString()} vs cap ${Number(rules.maxSinglePayout).toLocaleString()}`
    });
  }

  if (chain.driver === 'atomone' && Array.isArray(action.messages)) {
    const hasOversightUpdate = action.messages.some(
      (m) => (m['@type'] || m.typeUrl || '').includes('coredaos') && JSON.stringify(m).includes('oversight_dao')
    );
    const isBundled = hasOversightUpdate && action.messages.length > 1;
    checks.push({
      id: 'oversightBundling',
      label: 'AtomOne Oversight DAO Isolation',
      pass: !isBundled,
      detail: isBundled ? 'Blocked: Oversight DAO updates cannot be bundled.' : 'Message isolation valid.'
    });
  }

  if (chain.governance?.disabledSignModes?.includes('SIGN_MODE_DIRECT_AUX')) {
    const mode = action.signMode || 'SIGN_MODE_DIRECT';
    const pass = mode !== 'SIGN_MODE_DIRECT_AUX';
    checks.push({
      id: 'signMode',
      label: 'Signing Mode Compatibility',
      pass,
      detail: pass ? `Using ${mode} (DIRECT_AUX avoided).` : 'SIGN_MODE_DIRECT_AUX is disabled on AtomOne.'
    });
  }

  return { ok: checks.every((c) => c.pass), checks };
}
