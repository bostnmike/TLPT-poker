"""Project approved collection copy; private workbook fields never become web copy."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUBLIC_META = ('records','goalsAndGames','milestones','roadToHistory','roadToRepeat','hockeyFightsCancer','warmUpPucks','hfcExhibitCount','videos','normalizedStatistics')
AUTH_FIELDS = {'Authentication Type':'authenticationType','Authentication Issuer':'authenticationIssuer','Hologram Number':'authenticationSerial','Authentication Record URL':'authenticationRecordUrl','Additional Authentication Issuer':'authenticationAlternateIssuer','Additional Hologram Number':'authenticationAlternateSerial','Additional Authentication Record URL':'authenticationAlternateRecordUrl'}
DETAIL_ORDER = ('Home/Road','Marchand Team','Category','Description','Career Stat','Career Stat Basis','Season Stat','Season Stat Basis','Arena','Opponent','Period','Time','Goal Type','Goal Strength','Game-Winning Goal','Overtime Goal','Primary Assist','Secondary Assist','Puck Type','Goalie Scored Against','Recorded Scorer',*AUTH_FIELDS,'Notes','Authentication Notes')

def text(value):
    return '' if value is None else str(value)

def public_inputs(collection=None, authentication=None):
    collection = Path(collection or ROOT/'data/marchand-public-collection.json')
    authentication = Path(authentication or ROOT/'data/marchand-public-authentication.json')
    rows = json.loads(collection.read_text())['records']
    auth = json.loads(authentication.read_text())['records']
    if len({r['id'] for r in rows}) != len(rows) or len({r['id'] for r in auth}) != len(auth):
        raise ValueError('Duplicate ID in approved public projection')
    if {r['id'] for r in rows} != {r['id'] for r in auth}:
        raise ValueError('Public collection and authentication projections must cover the same IDs')
    return {r['id']:r for r in rows}, {r['id']:r['authentication_facts'] for r in auth}

def project_record(record, entry, auth):
    if record['inventoryId'] != entry['id'] or record['date'] != entry['date']:
        raise ValueError('Stale public projection identity/date')
    record['notes'] = entry['commentary']
    record['authenticationNotes'] = entry['authentication_commentary']
    record['description'] = text(entry['facts'].get('Description',record.get('description','')))
    for label,key in AUTH_FIELDS.items():
        record[key] = text(auth.get(label,''))
    for key in ('publicNotes','publicAuthenticationNotes','authenticationLookupInstructions','receiptStatus','photoStatus','photoPlaceholder','dateStatus','sourceRow'):
        record.pop(key,None)
    values = {**entry['facts'],**auth,'Notes':entry['commentary'],'Authentication Notes':entry['authentication_commentary']}
    result = [{'label':'Artifact No.','value':str(entry['id']),'url':''},{'label':'Date','value':entry['date'],'url':''}]
    for label in DETAIL_ORDER:
        if label not in values:
            continue
        value = text(values[label])
        result.append({'label':label,'value':value,'url':value if label.endswith('Record URL') else ''})
    if record.get('videoUrl'):
        result.append({'label':'Game Video','value':record.get('videoLabel') or 'Game video','url':record['videoUrl']})
    record['sourceData'] = result
    return record

def project_payload(payload, collection=None, authentication=None):
    entries,auth = public_inputs(collection,authentication)
    if {r['inventoryId'] for r in payload['records']} != set(entries):
        raise ValueError('Public projection is incomplete or stale for the collection')
    for record in payload['records']:
        project_record(record,entries[record['inventoryId']],auth[record['inventoryId']])
    payload['meta'] = {k:v for k,v in payload['meta'].items() if k in PUBLIC_META}
    return payload
