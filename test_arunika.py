import os, tempfile, unittest, uuid, sqlite3, io, threading
from pathlib import Path
from datetime import date,timedelta
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch
import app as service
from ledger import *

BASE='http://127.0.0.1:'+str(service.PORT)
today=str(date.today())
old=str(date.today()-timedelta(days=1))
headers={'X-App':'Arunika','Origin':BASE}
bank='Kas Tunai'
def line(q=10,p=50000):return dict(sku='TEST',qty=q,price=p)
def post(c,url,d):
    return c.post('/api/'+url,json=d,base_url=BASE,headers=headers)
def send(c,action,**kw):
    body=dict(action=action,**kw);body.setdefault('token',str(uuid.uuid4()))
    return post(c,'do',body)
def ok(resp):
    assert resp.status_code==200,(resp.status_code,resp.data[:300])
    return resp.json
pw='pass-uji-otomatis'
def state(c,until=''):
    return ok(c.get('/api/state?until='+until,base_url=BASE))
def txn(k,v=None,**kw):
    return dict({'kind':k,'date':today,'party':'PT Uji','note':'uji','bank':bank,'amount':v},**kw)
class TestApp(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        service.DATA=Path(folder.name)
        service.init(False)
        self.c=service.app.test_client()
        ok(post(self.c,'access',dict(action='setup',name='owner',company='Uji',password=pw)))
        self.do('master',key='items',value='TEST',name='X',unit='pcs',minimum=4)
    def do(self,action,**kw):return ok(send(self.c,action,**kw))
    def add(self,k,v=None,**kw):return self.do('post',data=txn(k,v,**kw))['id']
    def info(self):return state(self.c)
    def balance(self,key):return self.info()['balances'].get(key,0)
    def reject(self,k,v=None,**kw):
        self.assertEqual(send(self.c,'post',data=txn(k,v,**kw)).status_code,400)
    def test_blueprint(self):
        self.add('capital',100000000)
        u=self.add('buy',lines=[line(1000)])
        self.add('pay',20000000,alloc=[dict(id=u,amount=20000000)])
        p=self.add('sale',lines=[line(400,80000)])
        self.add('receive',15000000,alloc=[dict(id=p,amount=15000000)])
        self.add('out',2000000)
        x=self.info()
        self.assertEqual(x['balances'],{CASH+bank:93000000,AP:-30000000,AR:17000000,INV:30000000,EXP:2000000,SALES:-32000000,COST:20000000,EQUITY:-100000000})
        self.assertEqual(x['stock'][0]['qty'],600)
        self.assertEqual(sum(n for r in x['rows'] for n in r['journal'].values() if n>0),239000000)
    def test_receive_and_bill(self):
        i=self.add('order',lines=[line(100)])
        for n in [60,40]:
            g=self.add('goods',source=i,quantities={'TEST':n})
            self.add('bill',source=g,quantities={'TEST':n})
        self.reject('goods',source=i,quantities={'TEST':1})
        self.assertEqual(self.balance(TRANSIT),0)
        self.assertEqual(self.balance(AP),-5000000)
        self.assertEqual(self.info()['stock'][0]['qty'],100)
    def test_duplicate_ref(self):
        self.add('buy',lines=[line()],ref='a')
        self.reject('buy',lines=[line()],ref='A')
    def test_prepayment_returns(self):
        self.add('stockOpen',lines=[line(25)])
        a=self.add('depositIn',200000)
        b=self.add('sale',lines=[line(10,80000)])
        self.add('apply',200000,source=a,invoice=b)
        self.add('receive',300000,alloc=[dict(id=b,amount=300000)])
        self.add('returnSale',source=b,quantities={'TEST':2})
        self.reject('returnSale',source=b,quantities={'TEST':9})
        self.assertEqual(self.balance(AR),140000)
        self.assertEqual(self.balance(COST),400000)
        self.assertEqual(self.info()['stock'][0]['qty'],17)
    def test_many_allocations(self):
        a=self.add('ar',400);b=self.add('ar',500)
        self.add('receive',700,alloc=[dict(id=a,amount=400),dict(id=b,amount=300)])
        self.assertEqual(self.balance(AR),200)
    def test_overpay(self):
        a=self.add('ar',300)
        self.reject('receive',500,alloc=[dict(id=a,amount=300)])
        b=self.add('receive',500,alloc=[dict(id=a,amount=300)],extra=True)
        c=self.add('ar',200)
        self.add('apply',200,source=b,invoice=c)
        self.reject('apply',200,source=b,invoice=c)
        self.assertEqual(self.balance(AR),0)
        self.assertEqual(self.balance(CASH+bank),500)
    def test_owner(self):
        self.add('opening',1500)
        i=self.add('buy',lines=[line(2,1000)])
        j=self.add('ownerPay',2000,owner='A',alloc=[dict(id=i,amount=2000)])
        self.add('pay',1500,party='A',alloc=[dict(id=j,amount=1500)])
        self.assertEqual(self.balance(AP),-500)
        self.assertEqual(self.balance(CASH+bank),0)
        self.assertEqual(self.balance(INV),2000)
    def test_loan(self):
        i=self.add('loan',2000)
        self.add('pay',800,interest=200,alloc=[dict(id=i,amount=800)])
        self.assertEqual(self.balance(EXP),200)
        self.assertEqual(self.balance(AP),-1200)
    def test_reconcile(self):
        self.do('master',key='banks',value='B')
        self.add('opening',12000)
        i=self.add('transfer',10000,to='B',fee=65)
        self.assertEqual(self.info()['rows'][-1]['flow'],-65)
        rows=[dict(bank='B',id=i,ref='abc',amount=10000)]
        self.do('match',lines=rows)
        self.assertEqual(send(self.c,'match',lines=rows).status_code,409)
        self.assertEqual(send(self.c,'void',id=i,reason='tes').status_code,400)
    def test_location(self):
        self.do('master',key='branches',value='Barat')
        self.add('stockOpen',lines=[line(20)])
        self.add('move',qty=4,sku='TEST',toBranch='Barat')
        self.assertEqual(sum(x['qty'] for x in self.info()['stock']),20)
        self.assertEqual(self.balance(INV),1000000)
    def test_travel(self):
        self.add('opening',500)
        i=self.add('advance',500)
        self.add('expense',400,source=i)
        self.add('receive',100,alloc=[dict(id=i,amount=100)])
        self.assertEqual(self.balance(AR),0)
        self.assertEqual(self.balance(EXP),400)
    def test_history(self):
        i=self.add('ar',700,date=old)
        self.add('receive',700,alloc=[dict(id=i,amount=700)])
        self.assertEqual(state(self.c,old)['balances'][AR],700)
        self.assertEqual(self.balance(AR),0)
    def test_retry(self):
        d=txn('opening',100)
        r=self.do('post',data=d,token='x')
        self.assertEqual(r,self.do('post',data=d,token='x'))
        self.assertEqual(send(self.c,'post',data=txn('opening',200),token='x').status_code,400)
        self.assertEqual(self.balance(CASH+bank),100)
    def parallel(self,d):
        cookies=self.c.get_cookie(service.app.config['SESSION_COOKIE_NAME'],domain='127.0.0.1')
        barrier=threading.Barrier(2)
        def run(i):
            c=service.app.test_client()
            c.set_cookie(cookies.key,cookies.value,domain='127.0.0.1')
            barrier.wait(timeout=5)
            return send(c,'post',data=d).status_code
        with ThreadPoolExecutor(2) as ex:self.assertEqual(sorted(ex.map(run,range(2))),[200,400])
    def test_same_bill(self):
        i=self.add('ar',400)
        self.parallel(txn('receive',400,alloc=[dict(id=i,amount=400)]))
        self.assertEqual(self.balance(CASH+bank),400)
    def test_same_items(self):
        self.add('stockOpen',lines=[line(5)])
        self.parallel(txn('sale',lines=[line(4,60000)]))
        self.assertEqual(self.info()['stock'][0]['qty'],1)
    def test_rollback(self):
        self.add('capital',100)
        with patch.object(service,'audit',side_effect=ValueError('gangguan')):
            self.reject('in',20)
        self.assertEqual(self.balance(CASH+bank),100)
        self.assertEqual(len(self.info()['rows']),1)
    def test_approval(self):
        self.do('user',name='staf',password=pw,role='Staf')
        c=service.app.test_client()
        ok(post(c,'access',dict(action='login',name='staf',password=pw)))
        idx=ok(send(c,'post',data=txn('in',350)))['id']
        self.assertEqual(self.balance(CASH+bank),0)
        self.assertEqual(send(c,'approve',id=idx).status_code,403)
        self.do('approve',id=idx)
        self.assertEqual(self.balance(CASH+bank),350)
        self.do('toggle',name='staf')
        self.assertEqual(c.get('/api/state',base_url=BASE).status_code,401)
    def test_period(self):
        x=self.add('stockOpen',lines=[line()])
        self.add('sale',lines=[line(3)])
        self.assertEqual(send(self.c,'void',id=x,reason='uji').status_code,400)
        self.do('master',key='closed',value=today)
        self.reject('in',20)
    def test_void(self):
        i=self.add('in',400)
        self.do('void',id=i,reason='Salah input')
        self.assertEqual(self.balance(CASH+bank),0)
        self.assertEqual(self.info()['voided'][0]['id'],i)
    def test_backup(self):
        self.add('opening',500)
        r=self.c.get('/api/backup',base_url=BASE)
        c=sqlite3.connect(':memory:')
        c.deserialize(r.data)
        self.assertEqual(c.execute('PRAGMA integrity_check').fetchone()[0],'ok')
        self.assertEqual(c.execute('SELECT count(*) FROM docs').fetchone()[0],1)
        c.close()
    def test_2fa(self):
        secret=ok(post(self.c,'enroll',{}))['secret']
        import hmac,base64,struct,time
        tick=int(time.time())//30
        sha=hmac.digest(base64.b32decode(secret),struct.pack('>Q',tick),'sha1')
        i=sha[-1]&15; code=str((int.from_bytes(sha[i:i+4],'big')&0x7fffffff)%1000000).zfill(6)
        ok(post(self.c,'enable',dict(secret=secret,password=pw,code=code)))
        self.assertTrue(self.info()['otp'])
        self.assertEqual(post(self.c,'access',dict(action='login',name='owner',password=pw,code=code)).status_code,400)
    def test_reallocate(self):
        a=self.add('ar',400)
        b=self.add('ar',500)
        i=self.add('receive',400,alloc=[dict(id=a,amount=400)])
        self.add('reallocate',400,source=i,previous=a,invoice=b)
        self.reject('reallocate',100,source=i,previous=a,invoice=b)
        self.assertEqual([x['left'] for x in self.info()['due']],[400,100])
        self.assertEqual(self.balance(CASH+bank),400)
    def test_book_switch(self):
        r=self.c.post('/api/do',json=dict(action='post',data=txn('in',600),token='a'),base_url=BASE,headers={**headers,'X-Book':'demo'})
        self.assertEqual(r.status_code,400)
        self.assertEqual(self.balance(CASH+bank),0)
    def test_average(self):
        self.add('buy',lines=[line(100,10000)])
        self.add('buy',lines=[line(100,12000)])
        self.add('sale',lines=[line(50,15000)])
        self.assertEqual(self.balance(COST),550000)
        self.assertEqual(self.balance(INV),1650000)
if __name__=='__main__':unittest.main(verbosity=2)
