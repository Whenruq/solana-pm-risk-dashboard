// Fetch Drift BET (prediction) markets from Solana mainnet via public RPC.
// Read-only: dummy wallet, no transactions, no signatures.
const { Connection, Keypair } = require('@solana/web3.js');
const { DriftClient, Wallet, initialize } = require('@drift-labs/sdk');
const fs = require('fs');

const PRICE_PRECISION = 1e6;
const QUOTE_PRECISION = 1e6;
const BASE_PRECISION = 1e9;

function bn(v) { return v ? Number(v.toString()) : 0; }

async function main() {
  const rpc = process.env.RPC || 'https://api.mainnet-beta.solana.com';
  const connection = new Connection(rpc, 'confirmed');
  const wallet = new Wallet(Keypair.generate());
  const sdkConfig = initialize({ env: 'mainnet-beta' });
  const driftClient = new DriftClient({
    connection,
    wallet,
    env: 'mainnet-beta',
    programID: sdkConfig.DRIFT_PROGRAM_ID,
  });
  await driftClient.subscribe();

  const markets = driftClient.getPerpMarketAccounts();
  const now = Math.floor(Date.now() / 1000);
  const rows = [];
  for (const m of markets) {
    const name = Buffer.from(m.name).toString('utf8').replace(/\0/g, '').trim();
    if (!name.includes('BET')) continue;
    const amm = m.amm;
    const markPrice = bn(amm.lastMarkPriceTwap) / PRICE_PRECISION;
    const oraclePrice = bn(amm.lastOracleNormalisedPrice) / PRICE_PRECISION;
    const quoteReserve = bn(amm.quoteAssetReserve) / QUOTE_PRECISION;
    const volume24h = bn(amm.volume24h) / QUOTE_PRECISION;
    const baseWithAmm = bn(amm.baseAssetAmountWithAmm) / BASE_PRECISION;
    const oiNotional = Math.abs(baseWithAmm) * markPrice;
    const expiryTs = bn(m.expiryTs);
    const daysToExpiry = expiryTs > 0 ? (expiryTs - now) / 86400 : null;
    rows.push({
      name,
      marketIndex: m.marketIndex,
      status: JSON.stringify(m.status),
      markPrice,
      oraclePrice,
      quoteReserveUSDC: quoteReserve,
      volume24hUSDC: volume24h,
      openInterestNotionalUSDC: oiNotional,
      expiryTs,
      daysToExpiry,
      oracleConfPct: bn(amm.lastOracleConfPct) / 1e4,
      numberOfUsers: m.numberOfUsers,
    });
  }
  await driftClient.unsubscribe();
  const out = { fetchedAt: new Date().toISOString(), rpc, count: rows.length, markets: rows };
  fs.writeFileSync('markets.json', JSON.stringify(out, null, 2));
  console.log('BET markets:', rows.length);
  for (const r of rows) console.log(r.name, r.status, 'price', r.markPrice.toFixed(3), 'liq', Math.round(r.quoteReserveUSDC), 'vol24h', Math.round(r.volume24hUSDC), 'exp', r.expiryTs);
}

main().catch(e => { console.error('ERR', e.message); process.exit(1); });
