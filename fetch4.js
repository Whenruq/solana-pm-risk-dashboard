// Fetch Drift perp markets by index via PDA + getMultipleAccountsInfo (light).
const { Connection, Keypair, PublicKey } = require('@solana/web3.js');
const { DriftClient, Wallet, initialize, getPerpMarketPublicKey } = require('@drift-labs/sdk');
const fs = require('fs');

const PRICE_PRECISION = 1e6, QUOTE_PRECISION = 1e6, BASE_PRECISION = 1e9;
const bn = v => (v ? Number(v.toString()) : 0);

async function main() {
  const rpc = process.env.RPC || 'https://api.mainnet-beta.solana.com';
  const connection = new Connection(rpc, 'confirmed');
  const wallet = new Wallet(Keypair.generate());
  const sdkConfig = initialize({ env: 'mainnet-beta' });
  const programId = new PublicKey(sdkConfig.DRIFT_PROGRAM_ID);
  const driftClient = new DriftClient({ connection, wallet, env: 'mainnet-beta', programID: programId });

  const MAX = 160;
  const pdas = [];
  for (let i = 0; i < MAX; i++) pdas.push(await getPerpMarketPublicKey(programId, i));
  const infos = [];
  for (let i = 0; i < pdas.length; i += 50) {
    const batch = await connection.getMultipleAccountsInfo(pdas.slice(i, i + 50));
    infos.push(...batch);
    console.log('batch', i, 'done');
  }
  const now = Math.floor(Date.now() / 1000);
  const rows = [];
  let found = 0;
  for (let i = 0; i < infos.length; i++) {
    const info = infos[i];
    if (!info) continue;
    found++;
    let m;
    try { m = driftClient.program.account.perpMarket.decode(info.data); } catch (e) { continue; }
    const name = Buffer.from(m.name).toString('utf8').replace(/\0/g, '').trim();
    if (!name.includes('BET')) continue;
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
  }
  console.log('markets found:', found, 'BET:', rows.length);
  fs.writeFileSync('markets.json', JSON.stringify({ fetchedAt: new Date().toISOString(), rpc, count: rows.length, markets: rows }, null, 2));
  for (const r of rows) console.log(r.name, r.status, 'price', r.markPrice.toFixed(3), 'liq', Math.round(r.quoteReserveUSDC), 'vol24h', Math.round(r.volume24hUSDC), 'exp', r.expiryTs);
}

main().then(() => process.exit(0)).catch(e => { console.error('ERR', e.message); process.exit(1); });
