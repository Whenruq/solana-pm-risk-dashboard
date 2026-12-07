const { Connection, Keypair, PublicKey } = require('@solana/web3.js');
const { DriftClient, Wallet, initialize } = require('@drift-labs/sdk');
const fs = require('fs');
async function main() {
  const connection = new Connection('https://solana-rpc.publicnode.com', 'confirmed');
  const wallet = new Wallet(Keypair.generate());
  const sdkConfig = initialize({ env: 'mainnet-beta' });
  const driftClient = new DriftClient({ connection, wallet, env: 'mainnet-beta', programID: new PublicKey(sdkConfig.DRIFT_PROGRAM_ID) });
  const d = JSON.parse(fs.readFileSync('resp_000.json', 'utf8'));
  const v = d.result.value[0];
  const buf = Buffer.from(v.data[0], 'base64');
  console.log('data len', buf.length, 'owner', v.owner, 'space', v.space);
  try {
    const m = driftClient.program.account.perpMarket.decode(buf);
    console.log('decoded ok', JSON.stringify(Object.keys(m)));
  } catch (e) {
    console.log('DECODE ERR:', e.message);
    console.log(e.stack.split('\n').slice(0, 6).join('\n'));
  }
  // try coder directly
  try {
    const m2 = driftClient.program.coder.accounts.decode('PerpMarket', buf);
    console.log('coder ok', Object.keys(m2).slice(0, 5));
  } catch (e) { console.log('CODER ERR:', e.message); }
}
main().then(() => process.exit(0)).catch(e => { console.error('ERR', e.message); process.exit(1); });
