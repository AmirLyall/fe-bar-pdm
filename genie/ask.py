#!/usr/bin/env python3
"""Ask the PdM Genie space questions and print SQL + result rows.

Parses CLI JSON with strict=False because Genie's generated SQL contains literal
newlines that are not valid strict JSON.
"""
import subprocess, json, os, sys, time

PROFILE = "sled-workspace"
SPACE = open(os.path.join(os.path.dirname(__file__), "space_id.txt")).read().strip()


def cli(*args):
    out = subprocess.run(["databricks", "genie", *args, "-p", PROFILE, "-o", "json"],
                         capture_output=True, text=True)
    return out.stdout


def jload(s):
    return json.loads(s, strict=False)


def ask(q):
    print(f"Q: {q}")
    r = jload(cli("start-conversation", "--no-wait", SPACE, q))
    cid, mid = r["conversation_id"], r["message_id"]
    for _ in range(40):
        m = jload(cli("get-message", SPACE, cid, mid))
        st = m.get("status")
        if st in ("COMPLETED", "FAILED", "CANCELLED"):
            print(f"  status={st}")
            if m.get("error"):
                print(f"  error={m['error']}")
            for a in m.get("attachments", []):
                if a.get("text"):
                    print(f"  TEXT: {a['text'].get('content')}")
                if a.get("query"):
                    print(f"  SQL: {a['query'].get('query')}")
                    aid = a["attachment_id"]
                    try:
                        res = jload(cli("get-message-attachment-query-result", SPACE, cid, mid, aid))
                        sr = res["statement_response"]
                        cols = [c["name"] for c in sr["manifest"]["schema"]["columns"]]
                        rows = sr["result"].get("data_array", []) or []
                        print(f"  COLS: {cols}")
                        for row in rows[:6]:
                            print(f"    {row}")
                    except Exception as e:
                        print(f"  (result fetch failed: {e})")
            return
        time.sleep(3)
    print("  timeout")


if __name__ == "__main__":
    for q in sys.argv[1:]:
        ask(q)
        print("---")
