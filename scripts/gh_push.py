#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""GitHub device flow 授权 + 自动 push（不落盘 token）"""
import json, subprocess, sys, time, urllib.parse, urllib.request

CLIENT_ID = "178c6fc778ccc68e1d6a"
REPO_DIR = "F:/marketing-agent"
REMOTE = "github.com/tsgstl/marketing-agent.git"
BRANCH = "main"


def post(url, data):
    req = urllib.request.Request(
        url,
        data=urllib.parse.urlencode(data).encode(),
        headers={"Accept": "application/json",
                 "Content-Type": "application/x-www-form-urlencoded",
                 "User-Agent": "marketing-agent-push"},
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.loads(r.read().decode())


dc = post("https://github.com/login/device/code",
          {"client_id": CLIENT_ID, "scope": "repo"})
if "device_code" not in dc:
    print("DEVICE_CODE_FAIL", json.dumps(dc, ensure_ascii=False))
    sys.exit(1)

print("=" * 52, flush=True)
print(" 打开: " + dc["verification_uri"], flush=True)
print(" 输入码: " + dc["user_code"], flush=True)
print(" 有效期: %d 秒" % dc["expires_in"], flush=True)
print("=" * 52, flush=True)

interval = int(dc.get("interval", 5))
deadline = time.time() + int(dc.get("expires_in", 900))
token = None
while time.time() < deadline:
    time.sleep(interval)
    try:
        tok = post("https://github.com/login/oauth/access_token", {
            "client_id": CLIENT_ID,
            "device_code": dc["device_code"],
            "grant_type": "urn:ietf:params:oauth:grant-type:device_code",
        })
    except Exception as e:
        print("poll_err", e, flush=True)
        continue
    err = tok.get("error")
    if err == "authorization_pending":
        continue
    if err == "slow_down":
        interval += 5
        continue
    if err:
        print("AUTH_ERROR", json.dumps(tok, ensure_ascii=False), flush=True)
        sys.exit(2)
    token = tok.get("access_token")
    break

if not token:
    print("TIMEOUT 设备码过期，未授权", flush=True)
    sys.exit(3)

print("AUTH_OK 已拿到 access_token，开始 push", flush=True)
url = f"https://x-access-token:{token}@{REMOTE}"
r = subprocess.run(["git", "-C", REPO_DIR, "push", url, f"HEAD:{BRANCH}"],
                   capture_output=True, text=True)
print("STDOUT:", r.stdout.strip(), flush=True)
print("STDERR:", r.stderr.strip()[-600:], flush=True)
print("EXIT:", r.returncode, flush=True)
sys.exit(r.returncode)
