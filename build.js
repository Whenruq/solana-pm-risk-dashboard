// Build static risk dashboard from markets.json (Drift BET snapshot).
// Health score 0-100: log-normalized liquidity 40%, volume24h 30%,
// open-interest notional 20%, time-to-expiry factor 10%. All inputs shown.
// Note: at snapshot time every Drift BET market is settled or delisted, so the
// table ranks all BET markets with a Status column instead of hiding them.
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('markets.json', 'utf8'));

const markets = data.markets;
const active = markets.filter(m => m.status.includes('active'));

function logNorm(vals, v) {
  const xs = vals.map(x => Math.log10(1 + Math.max(0, x)));
  const min = Math.min(...xs), max = Math.max(...xs);
  if (max === min) return 0.5;
  return (Math.log10(1 + Math.max(0, v)) - min) / (max - min);
}

const liqs = markets.map(m => m.quoteReserveUSDC);
const vols = markets.map(m => m.volume24hUSDC);
const ois = markets.map(m => m.openInterestNotionalUSDC);

for (const m of markets) {
  const liqS = logNorm(liqs, m.quoteReserveUSDC);
  const volS = logNorm(vols, m.volume24hUSDC);
  const oiS = logNorm(ois, m.openInterestNotionalUSDC);
  let timeS = 0.5;
  if (m.daysToExpiry !== null) {
    timeS = m.daysToExpiry <= 0 ? 0 : Math.min(1, m.daysToExpiry / 30);
  }
  m.score = Math.round(100 * (0.4 * liqS + 0.3 * volS + 0.2 * oiS + 0.1 * timeS));
  m.flags = [];
  if (!m.status.includes('active')) m.flags.push('not active');
  if (m.markPrice > 0.98 || m.markPrice < 0.02) m.flags.push('tail price');
  if (m.daysToExpiry !== null && m.daysToExpiry < 3 && m.daysToExpiry > 0) m.flags.push('expires <3d');
  if (m.daysToExpiry !== null && m.daysToExpiry <= 0) m.flags.push('expired');
  if (m.quoteReserveUSDC < 10000) m.flags.push('thin liquidity');
  if (m.volume24hUSDC === 0) m.flags.push('no volume 24h');
  m.statusLabel = m.status.includes('active') ? 'Active'
    : m.status.includes('settled') ? 'Settled' : 'Delisted';
}
markets.sort((a, b) => b.score - a.score);

const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : n.toFixed(0);
const dateFmt = ts => ts > 0 ? new Date(ts * 1000).toISOString().slice(0, 10) : '—';

const rows = markets.map((m, i) => `<tr>
<td>${i + 1}</td><td class="name">${m.name}</td>
<td>${m.statusLabel}</td>
<td>${(m.markPrice * 100).toFixed(1)}%</td>
<td>$${fmt(m.quoteReserveUSDC)}</td>
<td>$${fmt(m.volume24hUSDC)}</td>
<td>$${fmt(m.openInterestNotionalUSDC)}</td>
<td>${dateFmt(m.expiryTs)}</td>
<td class="score">${m.score}</td>
<td class="flags">${m.flags.join(', ')}</td></tr>`).join('\n');

const totalLiq = markets.reduce((s, m) => s + m.quoteReserveUSDC, 0);
const totalVol = markets.reduce((s, m) => s + m.volume24hUSDC, 0);
const totalOI = markets.reduce((s, m) => s + m.openInterestNotionalUSDC, 0);

const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Solana Prediction Market Risk Dashboard</title>
<style>
body{font-family:system-ui,sans-serif;background:#0b0e14;color:#e6e9f0;margin:0;padding:16px}
h1{font-size:20px;margin:0 0 4px} .sub{color:#9aa4b8;font-size:13px;margin-bottom:14px}
.cards{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px}
.card{background:#151a26;border:1px solid #26304a;border-radius:10px;padding:10px 14px;min-width:130px}
.card b{display:block;font-size:18px} .card span{color:#9aa4b8;font-size:12px}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{padding:7px 8px;border-bottom:1px solid #232b40;text-align:right}
th{color:#9aa4b8;font-weight:600} td.name{text-align:left;font-weight:600}
td.score{font-weight:700;color:#7ee2a8} td.flags{text-align:left;color:#ffb86b;font-size:12px}
.wrap{overflow-x:auto} .method{color:#9aa4b8;font-size:12px;margin-top:14px;line-height:1.6}
.banner{background:#2a1f14;border:1px solid #6b4a1f;border-radius:10px;padding:10px 14px;font-size:13px;margin-bottom:14px}
</style></head><body>
<h1>Solana Prediction Market Risk Dashboard</h1>
<div class="sub">Drift BET markets on Solana mainnet · snapshot ${data.fetchedAt} · slot ${data.slot} · read-only public on-chain data, no wallet, no trading</div>
<div class="banner"><b>Snapshot finding:</b> all ${markets.length} Drift BET prediction markets are currently settled or delisted (last trades in 2024–2025, expiry prices resolved to ~0% or ~100%). No BET market is active right now. The table below ranks every BET market by health score computed from its final on-chain state, so the wind-down is visible in the numbers instead of hidden.</div>
<div class="cards">
<div class="card"><b>${markets.length}</b><span>BET markets tracked</span></div>
<div class="card"><b>${active.length}</b><span>active right now</span></div>
<div class="card"><b>$${fmt(totalLiq)}</b><span>total vAMM liquidity</span></div>
<div class="card"><b>$${fmt(totalVol)}</b><span>total volume 24h (final)</span></div>
<div class="card"><b>$${fmt(totalOI)}</b><span>total open interest</span></div>
</div>
<div class="wrap"><table>
<tr><th>#</th><th style="text-align:left">Market</th><th>Status</th><th>Implied prob.</th><th>Liquidity</th><th>Volume 24h</th><th>Open interest</th><th>Expiry</th><th>Health</th><th style="text-align:left">Risk flags</th></tr>
${rows}
</table></div>
<div class="method"><b>How to read this.</b> Implied probability is the market mark price (0–100%). Liquidity is the vAMM quote reserve in USDC. Health score (0–100) ranks markets by log-normalized liquidity (40%), 24h volume (30%), open-interest notional (20%) and time to expiry (10%) — every input is shown in the table so the ranking can be checked. Flags call out non-active status, tail prices (&lt;2% or &gt;98%), expired markets, expiry under 3 days, liquidity under $10K, and zero 24h volume. Data: Drift program PerpMarket accounts read directly from Solana mainnet via public RPC at snapshot time (slot ${data.slot}); decoding validated against on-chain invariants (market index, sqrt_k = sqrt(base × quote) reserves). Status labels map the on-chain status byte (1 = Active, 7 = Delisted, 8 = Settled). Volume and open interest for settled markets are the final frozen values from their last trading period.</div>
</body></html>`;

fs.mkdirSync('docs', { recursive: true });
fs.writeFileSync('docs/index.html', html);
console.log('built docs/index.html, markets', markets.length, 'active', active.length);
