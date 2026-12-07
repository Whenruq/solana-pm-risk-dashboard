# Solana Prediction Market Risk Dashboard

A read-only risk dashboard for Drift Protocol prediction (BET) markets on Solana mainnet. It ranks every BET market by a transparent health score computed from public on-chain data only — no wallet connection, no trading, no transactions.

**Live demo:** https://whenruq.github.io/solana-pm-risk-dashboard/

## What it shows

For each Drift BET market: implied probability (mark price), vAMM quote-reserve liquidity (USDC), 24h volume, open-interest notional, expiry date, market status, a 0–100 health score, and risk flags.

**Snapshot finding (2026-12-06, slot 478111923):** all 13 Drift BET markets are currently settled or delisted. Their last trades happened in 2024–2025 and expiry prices resolved to ~0% or ~100%. The dashboard ranks them by their final on-chain state so the wind-down is visible in the numbers. If Drift lists new BET markets, re-running the fetch + build steps refreshes the table.

## Methodology

Health score (0–100) = log-normalized across the tracked markets:

- **Liquidity (40%)** — vAMM quote asset reserve, USDC
- **Volume 24h (30%)** — quote volume over the last 24h of trading
- **Open interest (20%)** — |base asset amount with AMM| × mark price, USDC notional
- **Time to expiry (10%)** — days until expiry, capped at 30 days (expired = 0)

Risk flags: non-active status, tail price (<2% or >98%), expired, expiry under 3 days, liquidity under $10K, zero 24h volume. Every input to the score is printed in the table, so any ranking can be re-checked by hand.

## Data source

- Drift program (`dRiftyHA39MWEi3m9aunc5MzRF1JYuBsbn6VPcn33UH`) PerpMarket accounts on Solana mainnet, read via public JSON-RPC `getMultipleAccounts` (base64) at snapshot time.
- PerpMarket PDAs for market indices 0–159 were derived locally (`pdas.js`); 86 accounts exist on-chain, 13 of them BET markets (name contains "BET").
- Decoding note: the deployed program's PerpMarket account is 1216 bytes, while `@drift-labs/sdk` 2.163.0-beta.13's IDL describes 1240 bytes. The difference is `PoolBalance` (24 bytes on-chain vs 32 in the IDL, appearing twice). `decode_final.py` uses the on-chain layout, validated against invariants: market index matches the PDA index for all 86 markets, `sqrt_k == sqrt(base_reserve × quote_reserve)` exactly, funding period = 3600, timestamps recent. Status labels map the on-chain status byte (1 = Active, 7 = Delisted, 8 = Settled); the SDK IDL only documents variants 0–4.
- Snapshot time and slot are printed on the dashboard. Volume and open interest for settled markets are the final frozen values from their last trading period.

## Reproduce

```bash
npm install
node pdas.js                 # derive PerpMarket PDAs -> pdas.json
bash fetch_accounts3.sh      # getMultipleAccounts via public RPC -> resp_*.json
python3 decode_final.py      # decode BET markets -> markets.json
node build.js                # build docs/index.html
```

## Scope

Public read-only data only. No wallet, no private keys, no trading, no on-chain transactions. Built during the Solana Perps and Prediction Markets hackathon (December 2026).
