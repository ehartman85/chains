#!/usr/bin/env python3
"""Zero-dependency Ubuntu CLI + local server for chains.idox.studio"""
import json, sys, urllib.request, urllib.error, http.server, socketserver
from datetime import datetime, timezone

def load_chain(chain_id=None):
    with open("chains.json", "r", encoding="utf-8") as f:
        reg = json.load(f)
    target = chain_id or reg["defaultChain"]
    for c in reg["chains"]:
        if c["id"] == target:
            return c
    sys.exit(f"Chain '{target}' not found in chains.json")

def fetch_json(base_urls, path):
    errs = []
    for base in base_urls:
        url = base.rstrip("/") + path
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "chains-idox-cli/1.0"})
            with urllib.request.urlopen(req, timeout=8) as r:
                return json.loads(r.read().decode("utf-8")), base
        except Exception as e:
            errs.append(f"{base}: {e}")
    sys.exit("All endpoints failed:\n  " + "\n  ".join(errs))

def cmd_proposals(chain_id="atomone-1", limit=10):
    c = load_chain(chain_id)
    path = f"{c.get('governance', {}).get('govRestPath', '/cosmos/gov/v1/proposals')}?pagination.limit={limit}&pagination.reverse=true"
    data, ep = fetch_json(c["rest"], path)
    print(f"[{c['name']}] Source: {ep}\n")
    for p in data.get("proposals", []):
        pid = p.get("id") or p.get("proposal_id")
        title = p.get("title") or p.get("content", {}).get("title") or f"Proposal #{pid}"
        status = (p.get("status") or "").replace("PROPOSAL_STATUS_", "")
        print(f"  #{pid:<4} [{status:<14}] {title}")

def cmd_rate(chain_id="atomone-1"):
    c = load_chain(chain_id)
    data, ep = fetch_json(c["rest"], c["governance"]["photonRatePath"])
    print(f"[{c['name']}] 1 ATONE ≈ {data.get('conversion_rate')} PHOTON  (via {ep})")

def cmd_stage_vote(chain_id, prop_id, option, voter):
    c = load_chain(chain_id)
    msg_type = "/atomone.gov.v1.MsgVote" if c["driver"] == "atomone" else "/cosmos.gov.v1.MsgVote"
    envelope = {
        "schema": "idox-mcp/unsigned-tx/v1",
        "stagedAt": datetime.now(timezone.utc).isoformat(),
        "chain": {"id": c["id"], "driver": c["driver"], "bech32Prefix": c["bech32Prefix"]},
        "guardrails": {"paused": c.get("guardrails", {}).get("paused", False), "signMode": "SIGN_MODE_DIRECT"},
        "payload": {
            "chainId": c["id"],
            "signMode": "SIGN_MODE_DIRECT",
            "fee": {"amount": [{"denom": c["tokens"]["fee"]["denom"], "amount": "5000"}], "gas": "200000"},
            "memo": "Voted via chains.idox.studio CLI",
            "messages": [{"@type": msg_type, "proposal_id": str(prop_id), "voter": voter, "option": f"VOTE_OPTION_{option.upper()}"}]
        }
    }
    out = f"unsigned-vote-{chain_id}-p{prop_id}.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump(envelope, f, indent=2)
    print(f"Staged verified unsigned tx -> {out}")

def cmd_serve(port=8080):
    print(f"Serving chains.idox.studio at http://localhost:{port}/?chain=atomone-1")
    with socketserver.TCPServer(("", int(port)), http.server.SimpleHTTPRequestHandler) as httpd:
        httpd.serve_forever()

if __name__ == "__main__":
    args = sys.argv[1:]
    if not args:
        print("Usage:\n  ./chains-cli.py proposals [chain_id]\n  ./chains-cli.py rate [chain_id]\n  ./chains-cli.py stage-vote <chain_id> <prop_id> <YES|NO|ABSTAIN> <voter_addr>\n  ./chains-cli.py serve [port]")
        sys.exit(0)
    cmd = args[0]
    if cmd == "proposals":
        cmd_proposals(args[1] if len(args) > 1 else "atomone-1")
    elif cmd == "rate":
        cmd_rate(args[1] if len(args) > 1 else "atomone-1")
    elif cmd == "stage-vote" and len(args) == 5:
        cmd_stage_vote(args[1], args[2], args[3], args[4])
    elif cmd == "serve":
        cmd_serve(args[1] if len(args) > 1 else 8080)
    else:
        sys.exit("Invalid arguments. Run ./chains-cli.py for usage.")
