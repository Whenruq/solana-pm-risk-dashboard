#!/usr/bin/env python3
"""Decode Drift PerpMarket accounts from saved RPC responses into markets.json.

Layout note (verified empirically 2026-12-06 against mainnet accounts, slot ~478111923):
the deployed Drift program's PerpMarket account is 1216 bytes, while the
@drift-labs/sdk 2.163.0-beta.13 IDL describes 1240 bytes. The difference is
PoolBalance: 24 bytes on-chain vs 32 in the IDL (it appears twice: AMM.fee_pool
and PerpMarket.pnl_pool). All offsets below were validated:
- name at byte 1000 ("SOL-PERP" etc.)
- sqrt_k == sqrt(base_asset_reserve * quote_asset_reserve) exactly
- market_index matches the PDA index for all 86 markets
- funding_period == 3600, order tick/step sizes sane, timestamps recent
Status enum bytes observed on-chain: 1 (active perps), 7 (delisted perps),
8 (settled prediction markets). The SDK IDL only documents variants 0-4, so
labels below are mapped from observed on-chain values.
"""
import json, glob, base64, struct, datetime

PRICE_PRECISION = 1e6; QUOTE_PRECISION = 1e6; BASE_PRECISION = 1e9
STATUS_LABELS = {0: 'initialized', 1: 'active', 2: 'reduceOnly', 3: 'settlement',
                 4: 'delisted', 7: 'delisted', 8: 'settled'}

def u128(b, o): return int.from_bytes(b[o:o+16], 'little')
def i128(b, o): return int.from_bytes(b[o:o+16], 'little', signed=True)
def u64(b, o): return struct.unpack_from('<Q', b, o)[0]
def i64(b, o): return struct.unpack_from('<q', b, o)[0]
def u32(b, o): return struct.unpack_from('<I', b, o)[0]
def u16(b, o): return struct.unpack_from('<H', b, o)[0]

# Absolute offsets in the 1216-byte PerpMarket account (see docstring).
O = {
    'quote_asset_reserve': 192, 'base_asset_amount_with_amm': 336,
    'last_oracle_normalised_price': 720, 'last_mark_price_twap': 752,
    'last_oracle_conf_pct': 776, 'volume_24h': 840,
    'name': 1000, 'expiry_ts': 1080, 'number_of_users': 1156,
    'market_index': 1160, 'status': 1162,
}

def main():
    now = int(datetime.datetime.now(datetime.timezone.utc).timestamp())
    rows = []; found = 0; slot = None; index_ok = 0
    for fn in sorted(glob.glob('resp_*.json')):
        d = json.load(open(fn))
        if 'result' not in d: continue
        if slot is None: slot = d['result']['context']['slot']
        base = int(''.join(ch for ch in fn if ch.isdigit()))
        for j, v in enumerate(d['result']['value']):
            if not v: continue
            found += 1
            b = base64.b64decode(v['data'][0])
            assert len(b) == 1216, f'unexpected account size {len(b)}'
            name = b[O['name']:O['name']+32].split(b'\x00')[0].decode('utf8', 'replace').strip()
            mi = u16(b, O['market_index'])
            if mi == base + j: index_ok += 1
            if 'BET' not in name: continue
            mark = u64(b, O['last_mark_price_twap']) / PRICE_PRECISION
            base_with_amm = i128(b, O['base_asset_amount_with_amm']) / BASE_PRECISION
            expiry = i64(b, O['expiry_ts'])
            status_byte = b[O['status']]
            label = STATUS_LABELS.get(status_byte, f'unknown{status_byte}')
            rows.append({
                'name': name,
                'marketIndex': mi,
                'status': json.dumps({label: {}}),
                'statusByte': status_byte,
                'markPrice': mark,
                'oraclePrice': i64(b, O['last_oracle_normalised_price']) / PRICE_PRECISION,
                'quoteReserveUSDC': u128(b, O['quote_asset_reserve']) / QUOTE_PRECISION,
                'volume24hUSDC': u64(b, O['volume_24h']) / QUOTE_PRECISION,
                'openInterestNotionalUSDC': abs(base_with_amm) * mark,
                'expiryTs': expiry,
                'daysToExpiry': (expiry - now) / 86400 if expiry > 0 else None,
                'oracleConfPct': u64(b, O['last_oracle_conf_pct']) / 1e4,
                'numberOfUsers': u32(b, O['number_of_users']),
            })
    print(f'found={found} index_match={index_ok}/{found} BET={len(rows)} slot={slot}')
    out = {
        'fetchedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'rpc': 'https://solana-rpc.publicnode.com',
        'slot': slot, 'count': len(rows), 'markets': rows,
    }
    json.dump(out, open('markets.json', 'w'), indent=2)
    for r in rows:
        print(r['name'], r['status'], 'price', round(r['markPrice'], 3),
              'liq', round(r['quoteReserveUSDC']), 'vol24h', round(r['volume24hUSDC']),
              'oi', round(r['openInterestNotionalUSDC']), 'exp', r['expiryTs'], 'users', r['numberOfUsers'])

if __name__ == '__main__':
    main()
