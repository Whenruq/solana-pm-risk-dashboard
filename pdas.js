// Offline: derive perp market PDAs, print JSON list.
const { PublicKey } = require('@solana/web3.js');
const { initialize, getPerpMarketPublicKey } = require('@drift-labs/sdk');
(async () => {
  const cfg = initialize({ env: 'mainnet-beta' });
  const programId = new PublicKey(cfg.DRIFT_PROGRAM_ID);
  const out = [];
  for (let i = 0; i < 160; i++) out.push((await getPerpMarketPublicKey(programId, i)).toString());
  console.log(JSON.stringify(out));
})();
