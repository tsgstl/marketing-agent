#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CDP 截图 + 执行 JS（用于验证已安装的 MarketingAgent）"""
import json, sys, base64, urllib.request
import websocket

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 9224
OUT = sys.argv[2] if len(sys.argv) > 2 else "shot.png"
JS = sys.argv[3] if len(sys.argv) > 3 else None


def http(path):
    with urllib.request.urlopen(f"http://127.0.0.1:{PORT}{path}", timeout=5) as r:
        return json.loads(r.read().decode("utf-8"))


targets = [t for t in http("/json/list") if t.get("type") == "page"]
if not targets:
    print("no page target"); sys.exit(2)
t = targets[0]
print("target:", t.get("url"), "|", t.get("title"))

ws = websocket.create_connection(t["webSocketDebuggerUrl"], timeout=30,
                                 suppress_origin=True)
mid = 0


def call(method, **params):
    global mid
    mid += 1
    ws.send(json.dumps({"id": mid, "method": method, "params": params}))
    while True:
        msg = json.loads(ws.recv())
        if msg.get("id") == mid:
            if "error" in msg:
                raise RuntimeError(msg["error"])
            return msg.get("result", {})


call("Page.enable")
call("Runtime.enable")

if JS:
    r = call("Runtime.evaluate", expression=JS, awaitPromise=True,
             returnByValue=True)
    print("eval:", json.dumps(r.get("result", {}).get("value"), ensure_ascii=False))

shot = call("Page.captureScreenshot", format="png", captureBeyondViewport=False)
with open(OUT, "wb") as f:
    f.write(base64.b64decode(shot["data"]))
print("saved:", OUT)
ws.close()
