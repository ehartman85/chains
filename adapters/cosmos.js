import { fetchWithFailover } from '../core/router.js';

export function createCosmosAdapter(chain) {
  let connectedAddress = null;
  return {
    name: 'Generic Cosmos SDK Adapter',
    async connectWallet() {
      const provider = window.keplr || window.leap;
      if (!provider) throw new Error('Install Keplr or Leap.');
      await provider.enable(chain.id);
      const key = await provider.getKey(chain.id);
      connectedAddress = key.bech32Address;
      return { address: connectedAddress, name: key.name || 'Cosmos Wallet', signMode: 'SIGN_MODE_DIRECT' };
    },
    async getNetworkStats() { return { conversionRate: null, endpoint: chain.rest[0] }; },
    async getProposals(limit = 15) {
      const res = await fetchWithFailover(chain.rest, `${chain.governance?.govRestPath || '/cosmos/gov/v1/proposals'}?pagination.limit=${limit}&pagination.reverse=true`);
      return {
        endpoint: res.endpoint,
        proposals: (res.data.proposals || []).map((p) => ({
          id: p.id || p.proposal_id,
          title: p.title || p.content?.title || `Proposal #${p.id}`,
          summary: p.summary || p.content?.description || '',
          status: p.status || 'UNSPECIFIED'
        }))
      };
    },
    async getAccountState(address) {
      return { address, balances: { staking: '0', fee: '0' }, votingPower: '0', feeWarning: null };
    },
    buildVoteTx(proposalId, optionKey, voter = connectedAddress) {
      return {
        chainId: chain.id,
        signMode: 'SIGN_MODE_DIRECT',
        fee: { amount: [{ denom: chain.tokens.fee.denom, amount: '5000' }], gas: '200000' },
        memo: 'Voted via chains.idox.studio',
        messages: [{ '@type': '/cosmos.gov.v1.MsgVote', proposal_id: String(proposalId), voter: voter || '<ADDRESS>', option: `VOTE_OPTION_${optionKey}` }]
      };
    }
  };
}
