const { Connection, Keypair, PublicKey } = require('@solana/web3.js');
const sdk = require('@drift-labs/sdk');
const fs = require('fs');
async function main() {
  const connection = new Connection('https://solana-rpc.publicnode.com', 'confirmed');
  const wallet = new sdk.Wallet(Keypair.generate());
  const cfg = sdk.initialize({ env: 'mainnet-beta' });
  const driftClient = new sdk.DriftClient({ connection, wallet, env: 'mainnet-beta', programID: new PublicKey(cfg.DRIFT_PROGRAM_ID) });
  const d = JSON.parse(fs.readFileSync('resp_000.json', 'utf8'));
  const buf = Buffer.from(d.result.value[0].data[0], 'base64');
  const pm = driftClient.program.account.perpMarket;
  console.log('pm.coder?', !!pm.coder, 'size', pm.size);
  try {
    const m = pm.coder.accounts.decode('perpMarket', buf);
    console.log('pm.coder OK:', Object.keys(m).slice(0, 8).join(','));
    console.log('name:', Buffer.from(m.name).toString('utf8').replace(/\0/g, ''));
  } catch (e) { console.log('pm.coder ERR:', e.message.slice(0, 200)); }
  // Anchor BorshAccountsCoder direct
  try {
    const anchor = require('@coral-xyz/anchor');
    const idl = require('@drift-labs/sdk/src/idl/drift.json');
    const coder = new anchor.BorshAccountsCoder(idl);
    const m = coder.decode('perpMarket', buf);
    console.log('anchor coder OK:', Object.keys(m).slice(0, 8).join(','));
    console.log('name:', Buffer.from(m.name).toString('utf8').replace(/\0/g, ''));
  } catch (e) { console.log('anchor coder ERR:', e.message.slice(0, 200)); }
}
main().then(() => process.exit(0)).catch(e => { console.error('ERR', e.message); process.exit(1); });
