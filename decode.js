// Decode saved getMultipleAccounts responses (resp_*.json) into markets.json.
// Offline: no network calls. Format matches fetch4.js.
const { Connection, Keypair, PublicKey } = require('@solana/web3.js');
const { DriftClient, Wallet, initialize } = require('@drift-labs/sdk');
const fs = require('fs');

const PRICE_PRECISION = 1e6, QUOTE_PRECISION = 1e6, BASE_PRECISION = 1e9;
const bn = v => (v ? Number(v.toString()) : 0);

async function main() {
  const connection = new Connection('https://solana-rpc.publicnode.com', 'confirmed');
  const wallet = new Wallet(Keypair.generate());
  const sdkConfig = initialize({ env: 'mainnet-beta' });
  const programId = new PublicKey(sdkConfig.DRIFT_PROGRAM_ID);
  const driftClient = new DriftClient({ connection, wallet, env: 'mainnet-beta', programID: programId });

  const files = fs.readdirSync('.').filter(f => /^resp_\d+\.json$/.test(f)).sort();
  const now = Math.floor(Date.now() / 1000);
  const rows = [];
  let found = 0, decodeFail = 0;
  let slot = null;
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!d.result) { console.log(f, 'no result'); continue; }
    if (slot === null) slot = d.result.context.slot;
    const baseIndex = parseInt(f.match(/\d+/)[0], 10);
    d.result.value.forEach((v, j) => {
      if (!v) return;
      found++;
      let m;
      try { m = driftClient.program.account.perpMarket.decode(Buffer.from(v.data[0], 'base64')); }
      catch (e) { decodeFail++; return; }
      const name = Buffer.from(m.name).toString('utf8').replace(/\0/g, '').trim();
      if (!name.includes('BET')) return;
      const amm = m.amm;
      const markPrice = bn(amm.lastMarkPriceTwap) / PRICE_PRECISION;
      const baseWithAmm = bn(amm.baseAssetAmountWithAmm) / BASE_PRECISION;
      const expiryTs = bn(m.expiryTs);
      rows.push({
        name, marketIndex: m.marketIndex, status: JSON.stringify(m.status),
        markPrice,
        oraclePrice: bn(amm.lastOracleNormalisedPrice) / PRICE_PRECISION,
        quoteReserveUSDC: bn(amm.quoteAssetReserve) / QUOTE_PRECISION,
        volume24hUSDC: bn(amm.volume24h) / QUOTE_PRECISION,
        openInterestNotionalUSDC: Math.abs(baseWithAmm) * markPrice,
        expiryTs, daysToExpiry: expiryTs > 0 ? (expiryTs - now) / 86400 : null,
        oracleConfPct: bn(amm.lastOracleConfPct) / 1e4,
        numberOfUsers: m.numberOfUsers,
      });
    });
  }
  console.log('markets found:', found, 'decodeFail:', decodeFail, 'BET:', rows.length, 'slot:', slot);
  fs.writeFileSync('markets.json', JSON.stringify({
    fetchedAt: new Date().toISOString(),
    rpc: 'https://solana-rpc.publicnode.com',
    slot, count: rows.length, markets: rows,
  }, null, 2));
  for (const r of rows) console.log(r.name, r.status, 'price', r.markPrice.toFixed(3), 'liq', Math.round(r.quoteReserveUSDC), 'vol24h', Math.round(r.volume24hUSDC), 'exp', r.expiryTs);
}

main().then(() => process.exit(0)).catch(e => { console.error('ERR', e.message); process.exit(1); });
