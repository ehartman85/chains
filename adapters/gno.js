export function createGnoAdapter(chain) {
  let connectedAddress = null;
  return {
    name: 'Gno.land DAO Station Adapter',
    async connectWallet() {
      if (!window.adena) throw new Error('Adena wallet not detected.');
      await window.adena.AddEstablish('chains.idox.studio');
      const acct = await window.adena.GetAccount();
      connectedAddress = acct?.data?.address || null;
      return { address: connectedAddress, name: 'Adena Wallet', signMode: 'ADENA_BRIDGE' };
    },
    async getNetworkStats() { return { conversionRate: null, endpoint: chain.rpc[0] }; },
    async getProposals() {
      return {
        endpoint: chain.rpc[0],
        proposals: [{ id: 'realm-sync', title: `Connected to ${chain.realmPath}`, summary: 'Gno.land DAO Station realm ready.', status: 'READY' }]
      };
    },
    async getAccountState(address) {
      return { address, balances: { staking: '0', fee: '0' }, votingPower: 'SoulboundVoterGate', feeWarning: null };
    },
    buildVoteTx(proposalId, optionKey, voter = connectedAddress) {
      return {
        chainId: chain.id,
        signMode: 'ADENA_BRIDGE',
        messages: [{ type: '/vm.m_call', value: { caller: voter || '<GNO_ADDRESS>', send: '', pkg_path: chain.realmPath, func: 'Vote', args: [String(proposalId), String(optionKey)] } }]
      };
    }
  };
}
