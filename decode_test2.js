const { Connection, Keypair, PublicKey } = require('@solana/web3.js');
const sdk = require('@drift-labs/sdk');
const fs = require('fs');
async function main() {
  const connection = new Connection('https://solana-rpc.publicnode.com', 'confirmed');
  const wallet = new sdk.Wallet(Keypair.generate());
  const cfg = sdk.initialize({ env: 'mainnet-beta' });
  const driftClient = new sdk.DriftClient({ connection, wallet, env: 'mainnet-beta', programID: new PublicKey(cfg.DRIFT_PROGRAM_ID) });
  console.log('account keys:', Object.keys(driftClient.program.account).slice(0, 10).join(','));
  const pm = driftClient.program.account.perpMarket;
  console.log('perpMarket methods:', pm ? Object.getOwnPropertyNames(Object.getPrototypeOf(pm)).join(',') : 'none');
  const d = JSON.parse(fs.readFileSync('resp_000.json', 'utf8'));
  const buf = Buffer.from(d.result.value[0].data[0], 'base64');
  for (const name of ['perpMarket', 'PerpMarket']) {
    try {
      const m = driftClient.program.coder.accounts.decode(name, buf);
      console.log('coder', name, 'OK keys:', Object.keys(m).slice(0, 8).join(','));
      console.log('name bytes:', Buffer.from(m.name).toString('utf8').replace(/\0/g, ''));
    } catch (e) { console.log('coder', name, 'ERR:', e.message.slice(0, 120)); }
  }
  // SDK exports that might decode
  const cands = Object.keys(sdk).filter(k => /decode|PerpMarket/i.test(k));
  console.log('sdk candidates:', cands.join(','));
}
main().then(() => process.exit(0)).catch(e => { console.error('ERR', e.message); process.exit(1); });
