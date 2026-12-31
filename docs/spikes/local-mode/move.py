"""Spike code from docs/spikes/local-mode.md, part 5. Not used by anything.

move.py <export.zip> <target url> <admin or deploy key> <user id of the owner on the target> replace

Rewrites a Convex snapshot (drops the auth component and OAuth rows, points the owner at the account that exists on
the target), then loads it over plain HTTP. No Node, no Convex CLI. The endpoints are the CLI's and undocumented.
"""
import json, sys, time, urllib.request, zipfile, io
src, base, key, sub, mode = sys.argv[1:6]
DROP=("oauthClients/","oauthCodes/","oauthGrants/","oauthRequests/","invites/","chefPolls/","_components/")
zin=zipfile.ZipFile(src); buf=io.BytesIO(); zout=zipfile.ZipFile(buf,"w",zipfile.ZIP_DEFLATED)
members=[json.loads(l) for l in zin.read("members/documents.jsonl").splitlines()]
old=[m for m in members if m["role"]=="owner"][0]["userId"]
for n in zin.namelist():
    if n.startswith("_components/"): continue
    data=zin.read(n)
    if n.endswith("documents.jsonl") and n.startswith(DROP): data=b""
    if n in("members/documents.jsonl","apiTokens/documents.jsonl","workspaces/documents.jsonl"):
        data=data.replace(old.encode(),sub.encode())
    zout.writestr(n,data)
zout.close(); body=buf.getvalue()
def call(path,data=None,ct="application/json",method="POST"):
    r=urllib.request.Request(base+path,data=data,method=method,headers={"Authorization":"Convex "+key,"Content-Type":ct,"Convex-Client":"npm-cli-1.52.0"})
    try:
        with urllib.request.urlopen(r) as f: return f.read()
    except urllib.error.HTTPError as e: print("HTTP",e.code,path,e.read()[:300]); raise SystemExit(1)
tok=json.loads(call("/api/import/start_upload",b""))["uploadToken"]
part=json.loads(call("/api/import/upload_part?partNumber=1&uploadToken="+urllib.request.quote(tok),body,"application/octet-stream"))
iid=json.loads(call("/api/import/finish_upload",json.dumps({"import":{"mode":mode,"format":"zip"},"uploadToken":tok,"partTokens":[part]}).encode()))["importId"]
def state(): return json.loads(call("/api/query",json.dumps({"path":"_system/cli/queryImport","args":{"importId":iid},"format":"json"}).encode()))["value"]["state"]
s=state()
while s["state"]=="uploaded": time.sleep(.1); s=state()
print(s["state"], s.get("message_to_confirm","") or s.get("error_message",""))
if s["state"]=="waiting_for_confirmation":
    call("/api/perform_import",json.dumps({"importId":iid}).encode()); s=state()
    while s["state"] in("in_progress","waiting_for_confirmation"): time.sleep(.1); s=state()
    print(s["state"], s.get("num_rows_written"), s.get("error_message",""))
