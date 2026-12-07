#!/usr/bin/env python3
"""Find where the 16-byte AMM layout difference is by sanity-checking decoded fields."""
import json, glob, base64, struct

IDL = json.load(open('node_modules/@drift-labs/sdk/src/idl/drift.json'))
TYPES = {t['name']: t['type'] for t in IDL['types']}
SIZES = {'u8':1,'i8':1,'u16':2,'i16':2,'u32':4,'i32':4,'u64':8,'i64':8,'u128':16,'i128':16,'f32':4,'f64':8,'bool':1,'pubkey':32}
def size(ty):
    if isinstance(ty,str): return SIZES[ty]
    if 'array' in ty: return size(ty['array'][0])*ty['array'][1]
    if 'defined' in ty:
        name = ty['defined']['name'] if isinstance(ty['defined'],dict) else ty['defined']
        t = TYPES[name]
        if t['kind']=='struct': return sum(size(f['type']) for f in t['fields'])
        mx = 0
        for v in t['variants']:
            if 'fields' in v:
                mx = max(mx, sum(size(f['type'] if isinstance(f,dict) and 'type' in f else f) for f in v['fields']))
        return 1+mx
    raise ValueError(ty)

amm_fields = TYPES['AMM']['fields']
offsets = {}
off = 0
for f in amm_fields:
    offsets[f['name']] = off
    off += size(f['type'])
AMM_START = 40
WANT = {
 'quote_asset_reserve': ('u128', offsets['quote_asset_reserve']),
 'base_asset_amount_with_amm': ('i128', offsets['base_asset_amount_with_amm']),
 'last_oracle_normalised_price': ('i64', offsets['last_oracle_normalised_price']),
 'last_mark_price_twap': ('u64', offsets['last_mark_price_twap']),
 'last_oracle_conf_pct': ('u64', offsets['last_oracle_conf_pct']),
 'volume_24h': ('u64', offsets['volume_24h']),
}

def read(buf, ty, o):
    if ty == 'u128': return int.from_bytes(buf[o:o+16], 'little')
    if ty == 'i128': return int.from_bytes(buf[o:o+16], 'little', signed=True)
    if ty == 'i64': return struct.unpack_from('<q', buf, o)[0]
    if ty == 'u64': return struct.unpack_from('<Q', buf, o)[0]

# load all market buffers + names
markets = []
for fn in sorted(glob.glob('resp_*.json')):
    d = json.load(open(fn))
    if 'result' not in d: continue
    base = int(''.join(ch for ch in fn if ch.isdigit()))
    for j, v in enumerate(d['result']['value']):
        if not v: continue
        buf = base64.b64decode(v['data'][0])
        name = buf[1000:1032].split(b'\x00')[0].decode('utf8','replace')
        markets.append((base+j, name, buf))

print(f'{len(markets)} markets loaded')

# candidate shift points: every AMM field boundary (IDL offset where on-chain starts being 16 less)
candidates = []
o = 0
for f in amm_fields:
    candidates.append((f['name'], o))
    o += size(f['type'])
candidates.append(('END', o))

def score_hypothesis(shift_at):
    """Fields with IDL offset >= shift_at are read at offset-16. Score sanity."""
    good = 0; total = 0
    for idx, name, buf in markets:
        vals = {}
        for fname, (ty, fo) in WANT.items():
            adj = fo - 16 if fo >= shift_at else fo
            vals[fname] = read(buf, ty, AMM_START + adj)
        mark = vals['last_mark_price_twap'] / 1e6
        oracle = vals['last_oracle_normalised_price'] / 1e6
        liq = vals['quote_asset_reserve'] / 1e6
        vol = vals['volume_24h'] / 1e6
        total += 1
        ok = True
        if 'BET' in name:
            if not (0 < mark <= 1.0): ok = False
            if not (0 <= oracle <= 1.0): ok = False
        else:
            if not (0 < mark < 1e7): ok = False
            if oracle > 0 and mark > 0 and abs(oracle-mark)/max(mark,1e-9) > 0.5: ok = False
        if not (0 <= liq < 1e11): ok = False
        if not (0 <= vol < 1e11): ok = False
        if ok: good += 1
    return good, total

results = []
for fname, fo in candidates:
    g, t = score_hypothesis(fo)
    results.append((g, fname, fo))
results.sort(reverse=True)
for g, fname, fo in results[:8]:
    print(f'shift_at={fname} (IDL off {fo}): {g}/{len(markets)} sane')
