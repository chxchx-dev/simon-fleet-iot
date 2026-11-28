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
# A full-tank reading (a refuel, >1 L up) cuts the prediction window, so earlier simulator readings don't affect this series.
# Re-running within ~11 min on the same device makes these readings late: use SMOKE_DEVICE=DEV-DEMO-000N.
# Stop the simulator anyway: its readings arriving in between would still join the series.
now=datetime.now(timezone.utc)
for fuel,offset in [(60,-11),(10,-10),(8,0)]:
    event={'eventId':str(uuid.uuid4()),'deviceId':os.environ.get('SMOKE_DEVICE','DEV-DEMO-0001'),'recordedAt':(now+timedelta(minutes=offset)).isoformat(),'latitude':4.65,'longitude':-74.08,'speed':40,'fuelLiters':fuel,'temperature':75}
    result=req('/api/v1/telemetry',event,key=os.environ['DEVICE_API_KEY']); assert result['status']=='accepted'
assert req('/api/v1/telemetry',event,key=os.environ['DEVICE_API_KEY'])['status']=='duplicate'
assert any(x['vehicleId']==result['vehicleId'] for x in req('/api/v1/alerts',token=a)), 'Expected alert; stop the simulator and retry'
assert not req('/api/v1/fleet/snapshot',token=o)['alerts']
vid=result['vehicleId']
hist=req(f'/api/v1/vehicles/{vid}/telemetry?limit=5',token=a)
assert 1<=len(hist)<=5 and all(k in hist[0] for k in ('speedKmh','fuelLiters','temperatureCelsius')), hist
assert [h['recordedAt'] for h in hist]==sorted(h['recordedAt'] for h in hist), 'history must be chronological'
req(f'/api/v1/vehicles/{vid}/telemetry?limit=501',token=a,expected=400)
req(f'/api/v1/vehicles/{vid}/telemetry?from=2030-01-02T00:00:00Z&to=2030-01-01T00:00:00Z',token=a,expected=400)
req('/api/v1/vehicles/00000000-0000-0000-0000-000000000001/telemetry',token=a,expected=404)
late=dict(event,eventId=str(uuid.uuid4()),recordedAt=(now-timedelta(minutes=60)).isoformat(),fuelLiters=50)
assert req('/api/v1/telemetry',late,key=os.environ['DEVICE_API_KEY'])['late'] is True
assert any(x['vehicleId']==vid for x in req('/api/v1/alerts',token=a)), 'late reading must not resolve the alert'
req('/api/v1/telemetry',dict(event,eventId=str(uuid.uuid4()),deviceId='DEV-UNKNOWN'),key=os.environ['DEVICE_API_KEY'],expected=404)
req('/api/v1/telemetry',dict(event,eventId=str(uuid.uuid4()),fuelLiters=9999),key=os.environ['DEVICE_API_KEY'],expected=400)
req('/api/v1/telemetry',event,key='wrong-device-key-0000',expected=401)
print('Smoke checks passed: authentication, roles, masking, ingestion, duplicate (200), alert, history validation, late data.')
