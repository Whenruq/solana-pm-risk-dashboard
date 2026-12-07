#!/usr/bin/env python3
"""Generic Anchor-IDL borsh decoder for Drift PerpMarket accounts.
Reads resp_*.json (getMultipleAccounts base64), decodes with IDL from
@drift-labs/sdk, writes markets.json (BET markets only, fetch4.js format).
"""
import json, glob, struct, sys, datetime

IDL = json.load(open('node_modules/@drift-labs/sdk/src/idl/drift.json'))
TYPES = {t['name']: t['type'] for t in IDL['types']}

SIZES = {'u8':1,'i8':1,'u16':2,'i16':2,'u32':4,'i32':4,'u64':8,'i64':8,'u128':16,'i128':16,'f32':4,'f64':8,'bool':1,'pubkey':32}
FMT = {'u8':'<B','i8':'<b','u16':'<H','i16':'<h','u32':'<I','i32':'<i','u64':'<Q','i64':'<q','f32':'<f','f64':'<d'}

def decode(ty, buf, off):
    if isinstance(ty, str):
        if ty in ('u128','i128'):
            v = int.from_bytes(buf[off:off+16], 'little', signed=(ty=='i128'))
            return v, off+16
        if ty == 'pubkey':
            return buf[off:off+32].hex(), off+32
        if ty == 'bool':
            return buf[off] != 0, off+1
        if ty == 'string':
            ln = struct.unpack_from('<I', buf, off)[0]; off += 4
            return buf[off:off+ln].decode('utf8','replace'), off+ln
        if ty == 'bytes':
            ln = struct.unpack_from('<I', buf, off)[0]; off += 4
            return buf[off:off+ln], off+ln
        v = struct.unpack_from(FMT[ty], buf, off)[0]
        return v, off+SIZES[ty]
    if 'array' in ty:
        elem, n = ty['array']
        if elem == 'u8':
            return bytes(buf[off:off+n]), off+n
        out = []
        for _ in range(n):
            v, off = decode(elem, buf, off); out.append(v)
        return out, off
    if 'vec' in ty:
        ln = struct.unpack_from('<I', buf, off)[0]; off += 4
        out = []
        for _ in range(ln):
            v, off = decode(ty['vec'], buf, off); out.append(v)
        return out, off
    if 'option' in ty:
        tag = buf[off]; off += 1
        if tag == 0: return None, off
        return decode(ty['option'], buf, off)
    if 'defined' in ty:
        name = ty['defined']['name'] if isinstance(ty['defined'], dict) else ty['defined']
        return decode_defined(name, buf, off)
    raise ValueError(f'unknown type {ty}')

def decode_defined(name, buf, off):
    t = TYPES[name]
    if t['kind'] == 'struct':
        out = {}
        for f in t['fields']:
            out[f['name']], off = decode(f['type'], buf, off)
        return out, off
    if t['kind'] == 'enum':
        idx = buf[off]; off += 1
        var = t['variants'][idx]
        vname = var['name']
        if 'fields' in var:
            vals = []
            for f in var['fields']:
                ft = f['type'] if isinstance(f, dict) and 'type' in f else f
                v, off = decode(ft, buf, off); vals.append(v)
            return {vname: vals}, off
        return {vname: {}}, off
    raise ValueError(f'unknown kind {t["kind"]} for {name}')

PRICE_PRECISION = 1e6; QUOTE_PRECISION = 1e6; BASE_PRECISION = 1e9

def main():
    now = int(datetime.datetime.now(datetime.timezone.utc).timestamp())
    rows = []; found = 0; fails = 0; slot = None
    for fn in sorted(glob.glob('resp_*.json')):
        d = json.load(open(fn))
        if 'result' not in d: continue
        if slot is None: slot = d['result']['context']['slot']
        base = int(''.join(ch for ch in fn if ch.isdigit()))
        for j, v in enumerate(d['result']['value']):
            if not v: continue
            found += 1
            buf = __import__('base64').b64decode(v['data'][0])
            try:
                m, end = decode_defined('PerpMarket', buf, 8)
            except Exception as e:
                fails += 1
                print(f'index {base+j}: decode fail {e}', file=sys.stderr)
                continue
            name = m['name'].split(b'\x00')[0].decode('utf8', 'replace').strip()
            # validation
            ok_index = (m['market_index'] == base + j)
            print(f"index {base+j}: name={name!r} market_index={m['market_index']} match={ok_index} end={end}/{len(buf)} status={m['status']}", file=sys.stderr)
            if 'BET' not in name: continue
            amm = m['amm']
            mark = amm['last_mark_price_twap'] / PRICE_PRECISION
            base_with_amm = amm['base_asset_amount_with_amm'] / BASE_PRECISION
            expiry = m['expiry_ts']
            rows.append({
                'name': name,
                'marketIndex': m['market_index'],
                'status': json.dumps(m['status']),
                'markPrice': mark,
                'oraclePrice': amm['last_oracle_normalised_price'] / PRICE_PRECISION,
                'quoteReserveUSDC': amm['quote_asset_reserve'] / QUOTE_PRECISION,
                'volume24hUSDC': amm['volume_24h'] / QUOTE_PRECISION,
                'openInterestNotionalUSDC': abs(base_with_amm) * mark,
                'expiryTs': expiry,
                'daysToExpiry': (expiry - now) / 86400 if expiry > 0 else None,
                'oracleConfPct': amm['last_oracle_conf_pct'] / 1e4,
                'numberOfUsers': m['number_of_users'],
            })
    print(f'found={found} fails={fails} BET={len(rows)} slot={slot}', file=sys.stderr)
    out = {
        'fetchedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'rpc': 'https://solana-rpc.publicnode.com',
        'slot': slot, 'count': len(rows), 'markets': rows,
    }
    json.dump(out, open('markets.json', 'w'), indent=2)
    for r in rows:
        print(r['name'], r['status'], 'price', round(r['markPrice'],3), 'liq', round(r['quoteReserveUSDC']), 'vol24h', round(r['volume24hUSDC']), 'exp', r['expiryTs'])

if __name__ == '__main__':
    main()
