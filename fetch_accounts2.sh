#!/bin/bash
cd ~/workspace/solana-pm-risk
RPC="https://solana-rpc.publicnode.com"
python3 - <<'PY'
import json
pdas = json.load(open('pdas.json'))
for i in range(0, len(pdas), 20):
    batch = pdas[i:i+20]
    req = {"jsonrpc":"2.0","id":i,"method":"getMultipleAccounts","params":[batch,{"encoding":"base64"}]}
    open(f'req_{i}.json','w').write(json.dumps(req))
print('requests written')
PY
for f in req_*.json; do
  out="resp_${f#req_}"
  if [ -s "$out" ]; then echo "skip $out (exists)"; continue; fi
  echo "fetching $f -> $out"
  curl -s -m 90 -X POST "$RPC" -H 'Content-Type: application/json' --data @"$f" -o "$out"
  echo "size: $(wc -c < "$out" 2>/dev/null)"
  sleep 2
done
echo DONE_FETCH
