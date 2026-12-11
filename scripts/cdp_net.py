#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""抓页面加载期间 /api 请求状态"""
import json, sys, urllib.request, time
import websocket

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 9224
targets = [t for t in json.loads(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list").read()) if t.get("type") == "page"]
t = targets[0]
ws = websocket.create_connection(t["webSocketDebuggerUrl"], timeout=30, suppress_origin=True)
mid = 0
reqs = {}


def send(method, **p):
    global mid
    mid += 1
    ws.send(json.dumps({"id": mid, "method": method, "params": p}))


send("Network.enable")
send("Page.enable")
send("Page.reload", ignoreCache=True)
ws.settimeout(1.0)
end = time.time() + 9
while time.time() < end:
    try:
        m = json.loads(ws.recv())
    except Exception:
        continue
    me = m.get("method")
    if me == "Network.requestWillBeSent":
        u = m["params"]["request"]["url"]
        if "/api/" in u:
            reqs[m["params"]["requestId"]] = u
    elif me == "Network.responseReceived":
        rid = m["params"]["requestId"]
        if rid in reqs:
            print(f"{m['params']['response']['status']:>4}  {reqs[rid]}")
            reqs.pop(rid, None)
    elif me == "Network.loadingFailed":
        rid = m["params"]["requestId"]
        if rid in reqs:
            print(f"FAIL  {reqs[rid]}  -> {m['params'].get('errorText')}")
            reqs.pop(rid, None)
print("---pending---", *reqs.values(), sep="\n")
ws.close()
