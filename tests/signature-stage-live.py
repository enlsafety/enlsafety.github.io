"""Run only against staging with a disposable caller-provided cohort. Never print credentials or links."""
import concurrent.futures
import datetime
import hashlib
import secrets
import json
import sys
from pathlib import Path

from urllib.error import HTTPError
from urllib.request import Request, urlopen

def post(url, data, headers):
    request = Request(url, data=json.dumps(data).encode(), headers={'Content-Type':'application/json', **headers})
    try:
        response = urlopen(request, timeout=45)
    except HTTPError as exc:
        response = exc
    with response:
        return response.status, json.load(response)

BASE = 'https://zgwxzfvvpqgdedyobwmg.supabase.co/functions/v1/'
users = json.loads(Path(sys.argv[1]).read_text())
today = str(datetime.date.today())
tokens = {}
points = 0
ink_x,ink_y = secrets.randbelow(800),secrets.randbelow(800)

def call(user, action, expected=200, **data):
    status, result = post(BASE+'enl-incident-sign-stage',dict(action=action, **data),{'x-enl-session':tokens.get(user,'')})
    assert status in (expected if isinstance(expected,tuple) else (expected,)), (action, expected, status, result.get('error'))
    return result

def login(k):
    u = users[k]
    data = {'action':'login_site' if k=='author' else 'login_hq','name':u['name'],'siteId':u['siteId'],
            'affiliationId':u['affiliationId'],'passwordHash':hashlib.sha256(u['password'].encode()).hexdigest()}
    status, result=post(BASE+'enl-login-v411',data,{'x-enl-app':'incident-report-v2'})
    assert status==200, ('stage login',k,status,result.get('message'))
    tokens[k]=result['sessionToken']

def links(k):
    return {x['name']:x['token'] for x in call(k,'links',id=case)['links']}

def sign(k,link,decision,reason='',expected=200):
    global points
    doc=call(k,'open',token=link)
    assert doc['document']['incident']=='가상 장비 접촉' and doc['name']==users[k]['name']
    points+=1
    payload=dict(token=link,decision=decision,reason=reason,causeStatus='investigating',docHash=doc['docHash'],
                 strokes=[[[ink_x,ink_y],[80,points+32],[170,5],[200,110]]],consent=doc['consent'][decision])
    call(k,'sign',expected,**payload)
    return payload

call(None,'list',401)
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
    list(ex.map(login,users))
print('PASS existing staging account login for five actors',flush=True)
case_result=call('author','draft',date=today,incident='가상 장비 접촉',category='property')
case=case_result['id']; author=case_result['link']['token']
call('safety','open',403,token=author)
author_page=call('author','open',token=author)
call('author','sign',400,token=author,decision='submit',docHash=author_page['docHash'],consent=author_page['consent']['submit'],strokes=[])
author_evidence=sign('author',author,'submit')
assert call('author','open',token=author)['completed']
review=next(iter(links('safety').values()))
review_page=call('safety','open',token=review)
call('safety','sign',409,token=review,decision='approve',docHash=review_page['docHash'],consent=review_page['consent']['approve'],strokes=author_evidence['strokes'],causeStatus='investigating')
assert call('safety','status',id=case)['state']=='reported'
sign('safety',review,'approve')
v=call('safety','status',id=case)['version']
call('safety','plan',id=case,version=v,owner='가상 현장',due=today,plan='보관 위치 표시')
v=call('author','status',id=case)['version']
photo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5mQAAAAASUVORK5CYII='
call('author','action',id=case,version=v,result='바닥 표시 완료',day=today,photo=photo)
corrective=next(iter(links('safety').values()));sign('safety',corrective,'approve')
print('PASS drafter, safety report approval and corrective approval signatures',flush=True)
first=links('safety');assert set(first)=={users['exec1']['name'],users['exec2']['name']}
old=first[users['exec1']['name']]
call('pres','open',403,token=old)
call('safety','recall',id=case,version=call('safety','status',id=case)['version'],reason='시범 회수')
call('exec1','open',(403,409),token=old)
sign('safety',next(iter(links('safety').values())),'approve')
call('exec1','open',(403,409),token=old)
second=links('safety');new=second[users['exec1']['name']]
sign('exec1',new,'reject','',400)
sign('exec1',new,'reject','현장조치 사진 재확인')
call('exec2','open',(403,409),token=second[users['exec2']['name']])
sign('safety',next(iter(links('safety').values())),'approve')
final=links('safety')
document=call('exec1','open',token=final[users['exec1']['name']])['document']
assert document['plan']=='보관 위치 표시' and document['result']=='바닥 표시 완료'
p1=sign('exec1',final[users['exec1']['name']],'approve')
assert call('exec1','sign',**p1)['completed']
call('exec1','sign',409,**{**p1,'decision':'reject','reason':'사후 변경 시도'})
sign('exec2',final[users['exec2']['name']],'approve')
last=links('safety');assert set(last)=={users['pres']['name']}
sign('pres',next(iter(last.values())),'approve')
summary=call('safety','status',id=case)
assert summary['state']=='closed' and len(summary['receipts'])==9, (summary['state'],len(summary['receipts']))
last_receipt=summary['receipts'][-1]
ev=call('safety','receipt',id=case,receiptId=last_receipt['id'])['evidence']
assert ev['snapshot']['incident']=='가상 장비 접촉' and ev['strokes'] and ev['document_hash']==last_receipt['document_hash']
print('PASS executive rejection, recall, stale rounds, parallel approvals, final closure, nine atomic receipts',flush=True)
