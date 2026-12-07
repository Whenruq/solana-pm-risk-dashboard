#!/bin/bash
cd ~/workspace/solana-pm-risk
python3 - <<'PY'
import json
pdas = json.load(open('pdas.json'))
for i in range(0, len(pdas), 50):
    batch = pdas[i:i+50]
    req = {"jsonrpc":"2.0","id":i,"method":"getMultipleAccounts","params":[batch,{"encoding":"base64"}]}
    open(f'req_{i}.json','w').write(json.dumps(req))
print('requests written')
PY
for f in req_0.json req_50.json req_100.json req_150.json; do
  out="resp_${f#req_}"
  echo "fetching $f -> $out"
  curl -s -m 60 -X POST https://api.mainnet-beta.solana.com -H 'Content-Type: application/json' --data @"$f" -o "$out"
  echo "size: $(wc -c < "$out")"
done
echo DONE
