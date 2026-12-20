export function buildMcpEnvelope(chain, unsignedTx, guardrailReport) {
  return {
    schema: 'idox-mcp/unsigned-tx/v1',
    stagedAt: new Date().toISOString(),
    origin: window.location.origin,
    chain: { id: chain.id, name: chain.name, driver: chain.driver, bech32Prefix: chain.bech32Prefix },
    guardrails: guardrailReport,
    payload: unsignedTx
  };
}

export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
