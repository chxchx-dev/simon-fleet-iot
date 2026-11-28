#!/usr/bin/env python3
"""Local demo only. Inserts telemetry into the configured demo database."""
import json, os, urllib.request, urllib.error, uuid
from datetime import datetime, timezone, timedelta
from pathlib import Path
for line in Path('.env').read_text().splitlines() if Path('.env').exists() else []:
    if '=' in line and not line.startswith('#'):
        k,v=line.split('=',1); os.environ.setdefault(k,v)
base=os.environ.get('API_URL','http://localhost:8080').rstrip('/')
def req(path, body=None, token=None, key=None, expected=200):
    headers={'Content-Type':'application/json'}
    if token: headers['Authorization']='Bearer '+token
    if key: headers['X-Device-Key']=key
    r=urllib.request.Request(base+path,data=json.dumps(body).encode() if body is not None else None,headers=headers)
    try:
        with urllib.request.urlopen(r,timeout=15) as f: status=f.status; content=f.read()
    except urllib.error.HTTPError as e: status=e.code; content=e.read()
    assert status==expected, (path,status,expected)
    return json.loads(content) if content and status==200 else None
req('/health')
req('/api/v1/auth/login',{'email':'admin@demo.local','password':'wrong-password'},expected=401)
a=req('/api/v1/auth/login',{'email':'admin@demo.local','password':os.environ['DEMO_ADMIN_PASSWORD']})['token']
o=req('/api/v1/auth/login',{'email':'operator@demo.local','password':os.environ['DEMO_OPERATOR_PASSWORD']})['token']
req('/api/v1/fleet/snapshot',expected=401)
req('/api/v1/alerts',token=o,expected=403)
admin=req('/api/v1/fleet/snapshot',token=a); operator=req('/api/v1/fleet/snapshot',token=o)
assert admin['vehicles'] and all('****' in v['deviceId'] for v in operator['vehicles'])
assert not operator['alerts']
# Run on a clean DB with simulator stopped for deterministic prediction.
now=datetime.now(timezone.utc)
for fuel,offset in [(10,-10),(8,0)]:
    event={'eventId':str(uuid.uuid4()),'deviceId':'DEV-DEMO-0001','recordedAt':(now+timedelta(minutes=offset)).isoformat(),'latitude':10.98,'longitude':-74.8,'speed':40,'fuelLiters':fuel,'temperature':75}
    result=req('/api/v1/telemetry',event,key=os.environ['DEVICE_API_KEY']); assert result['status']=='accepted'
assert req('/api/v1/telemetry',event,key=os.environ['DEVICE_API_KEY'])['status']=='duplicate'
assert any(x['vehicleId']==result['vehicleId'] for x in req('/api/v1/alerts',token=a)), 'Expected alert; use a clean DB and stop simulator'
assert not req('/api/v1/fleet/snapshot',token=o)['alerts']
print('Smoke checks passed: authentication, roles, masking, ingestion, duplicate, alert.')
