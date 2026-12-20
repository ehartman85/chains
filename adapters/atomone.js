import { fetchWithFailover } from '../core/router.js';

const VOTE_MAP = {
  YES: 'VOTE_OPTION_YES',
  NO: 'VOTE_OPTION_NO',
  ABSTAIN: 'VOTE_OPTION_ABSTAIN',
  NO_WITH_VETO: 'VOTE_OPTION_NO_WITH_VETO'
};

export function createAtomOneAdapter(chain) {
  let connectedAddress = null;

  return {
    name: 'AtomOne Native Adapter',

    async connectWallet() {
      const provider = window.keplr || window.leap;
      if (!provider) throw new Error('Install Keplr or Leap, or use Zero-Key MCP Staging.');
      await provider.enable(chain.id);
      const key = await provider.getKey(chain.id);
      connectedAddress = key.bech32Address;
      return { address: connectedAddress, name: key.name || 'Cosmos Wallet', signMode: 'SIGN_MODE_DIRECT' };
    },

    async getNetworkStats() {
      const stats = { conversionRate: null, endpoint: null };
      try {
        const { data, endpoint } = await fetchWithFailover(chain.rest, chain.governance?.photonRatePath || '/atomone/photon/v1/conversion_rate');
        stats.conversionRate = data.conversion_rate || null;
        stats.endpoint = endpoint;
      } catch (_) {}
      return stats;
    },

    async getProposals(limit = 15) {
      const q = `?pagination.limit=${limit}&pagination.reverse=true`;
      let res;
      try {
        res = await fetchWithFailover(chain.rest, `${chain.governance?.govRestPath || '/atomone/gov/v1/proposals'}${q}`);
      } catch (_) {
        res = await fetchWithFailover(chain.rest, `/cosmos/gov/v1/proposals${q}`);
      }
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
      const [balRes, delRes] = await Promise.all([
        fetchWithFailover(chain.rest, `/cosmos/bank/v1beta1/balances/${address}`),
        fetchWithFailover(chain.rest, `/cosmos/staking/v1beta1/delegations/${address}`).catch(() => ({ data: { delegation_responses: [] } }))
      ]);
      const bals = balRes.data.balances || [];
      const atone = bals.find((b) => b.denom === chain.tokens.staking.denom)?.amount || '0';
      const photon = bals.find((b) => b.denom === chain.tokens.fee.denom)?.amount || '0';
      const staked = (delRes.data.delegation_responses || []).reduce((a, d) => a + BigInt(d.balance?.amount || '0'), 0n);
      return {
        address,
        balances: { staking: atone, fee: photon },
        votingPower: staked.toString(),
        feeWarning: BigInt(photon) === 0n ? 'No PHOTON (uphoton) for gas. Stage MsgMintPhoton first.' : null
      };
    },

    buildVoteTx(proposalId, optionKey, voter = connectedAddress) {
      return {
        chainId: chain.id,
        signMode: 'SIGN_MODE_DIRECT',
        fee: { amount: [{ denom: chain.tokens.fee.denom, amount: '5000' }], gas: '200000' },
        memo: 'Voted via chains.idox.studio',
        messages: [{
          '@type': '/atomone.gov.v1.MsgVote',
          proposal_id: String(proposalId),
          voter: voter || '<ATONE_ADDRESS>',
          option: VOTE_MAP[optionKey] || 'VOTE_OPTION_ABSTAIN'
        }]
      };
    },

    buildMintPhotonTx(atoneBaseAmount, toAddress = connectedAddress) {
      return {
        chainId: chain.id,
        signMode: 'SIGN_MODE_DIRECT',
        fee: { amount: [{ denom: 'uatone', amount: '5000' }], gas: '200000' },
        memo: 'Mint PHOTON via chains.idox.studio',
        messages: [{
          '@type': '/atomone.photon.v1.MsgMintPhoton',
          to_address: toAddress || '<ATONE_ADDRESS>',
          amount: { denom: chain.tokens.staking.denom, amount: String(atoneBaseAmount) }
        }]
      };
    }
  };
}
