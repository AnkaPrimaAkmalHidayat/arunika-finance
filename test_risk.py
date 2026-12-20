"""Uji lokal model AR30, AP30, pembatasan akses dan arsip."""
import unittest, tempfile
from datetime import date, timedelta
from pathlib import Path
from copy import deepcopy
import app, risk
from ledger import Ledger
from test_arunika import BASE, post, send, pw, txn, ok, state

today=date.today()
def at(delta=0):
    return str(today+timedelta(days=delta))

class Analysis(unittest.TestCase):
    def setUp(self):
        self.book=Ledger(dict(branches=['Pusat'],banks=['Kas'],items={}))
    def add(self,k,v,t,posted=None,**extra):
        n=len(self.book.rows)+1
        d=txn(k,v,date=at(t),bank='Kas',**extra)
        self.book.run(dict(id=n,data=d,at=at(t),posted_at=at(posted) if posted is not None else None))
        return n
    def ar(self,t=-90,due=-60,amount=100):
        return self.add('ar',amount,t,due=at(due))
    def invoice(self,i):
        return risk.Invoice(self.book,self.book.dues[i])
    def receive(self,i,t,v,posted=None):
        return self.add('receive',v,t,posted=posted,alloc=[dict(id=i,amount=v)])
    def test_empty(self):
        r=risk.analyze(self.book,at())
        self.assertEqual((r['balance'],r['items'],r['payables']),(0,[],[]))
        self.assertFalse(r['model']['ready'])
    def test_partial_on_cutoff_and_later_settlement(self):
        i=self.ar()
        self.receive(i,-30,75)
        self.receive(i,-29,25)
        self.assertEqual(self.invoice(i).late(),1)
        self.assertEqual(self.invoice(i).outstanding(risk.ordinal(at(-30))),25)
        self.assertEqual(self.book.dues[i]['left'],0)
    def test_full_on_cutoff(self):
        i=self.ar();self.receive(i,-30,100)
        self.assertEqual(self.invoice(i).late(),0)
    def test_backdated_approval_not_known(self):
        i=self.ar();self.receive(i,-55,100,posted=-10)
        self.assertEqual(self.invoice(i).late(),1)
        self.assertEqual(self.invoice(i).paid_delay(risk.ordinal(at(-20))),None)
    def test_reallocate_repairs_state_only_from_event(self):
        i=self.ar();j=self.ar()
        rec=self.receive(i,-45,100)
        self.add('reallocate',100,-12,source=rec,previous=i,invoice=j)
        self.assertEqual((self.invoice(i).late(),self.invoice(j).late()),(0,1))
        self.assertEqual(self.invoice(j).paid_delay(risk.ordinal(at())),None)
    def test_opening_and_owner_excluded(self):
        self.add('arOpen',900,-60)
        self.add('ownerIn',900,-55)
        self.add('ownerOut',200,-50)
        self.add('depositIn',50,-10)
        self.add('advance',400,-5)
        d=risk.analyze(self.book,at())
        self.assertEqual(len(d['schedule']),3)
        self.assertEqual(len(d['excluded']),2)
        self.assertFalse(d['items'] or d['payables'])
        self.assertEqual(d['balance'],350)
    def test_actual_payment_median_and_no_small_data_score(self):
        for i in (3,7,11):
            k=self.ar(-130,-90)
            self.receive(k,-90+i,100)
        self.ar(-10,4)
        info,results=risk.score(self.book,at())
        self.assertEqual(info['count'],3)
        self.assertEqual(results[0]['estimate'],at(11))
        self.assertIsNone(results[0]['prob'])
    def test_today_and_future_not_training(self):
        for due in [-30,-22,10]:self.ar(-40,due)
        info,results=risk.score(self.book,at())
        self.assertEqual(info['count'],0)
        self.assertEqual(results[0]['status'],'Lewat batas')
        self.assertIsNone(results[0]['prob'])
    def test_no_outcome_leakage(self):
        i=self.ar(-130,-105)
        j=self.ar(-95,-70)
        before=risk.features(self.invoice(j),[self.invoice(i)],risk.ordinal(at(-90)))
        self.receive(i,-60,100)
        after=risk.features(self.invoice(j),[self.invoice(i)],risk.ordinal(at(-90)))
        self.assertEqual(before,after)
        self.assertEqual(before[1],0)
    def test_anomalies_readonly(self):
        for t in range(-12,-2):self.add('in',120,t)
        self.add('in',500,-1);self.add('in',500,-1)
        original=deepcopy(self.book.rows)
        flags=risk.analyze(self.book,at())['flags']
        self.assertEqual(len(flags),2)
        self.assertEqual(len(flags[0]['reasons']),2)
        self.assertEqual(original,self.book.rows)
    def test_single_label_refused(self):
        for t in range(-400,-100):self.ar(t,t+1)
        info,items=risk.score(self.book,at())
        self.assertFalse(info['ready'])
        self.assertTrue(all(r['prob'] is None for r in items))
    def test_separate_models(self):
        self.ar(-90,-50)
        self.add('ap',50,-80,due=at(-45))
        self.add('apOpen',500,-70,due=at(-45))
        d=risk.analyze(self.book,at())
        self.assertEqual(d['model']['count'],1)
        self.assertEqual(d['payModel']['count'],1)
        self.assertEqual(d['payables'][0]['left'],50)
    def test_temporal_model_quality_gate(self):
        r=risk.practice(at())
        for m,items in [(r['model'],r['items']),(r['payModel'],r['payables'])]:
            self.assertTrue(m['ready'])
            self.assertLess(m['train']+m['test'],m['count'])
            self.assertTrue(any(x['prob'] is not None for x in items))
            for stage in m['stats']:
                if stage['passed']:
                    self.assertLess(stage['score'],stage['baseline'])
                    self.assertLessEqual(stage['gap'],.12)
            self.assertTrue(all(x['prob'] is None for x in items if x['age']>=30))
        self.assertEqual(r['balance'],25000000)

class API(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.original=app.DATA
        self.addCleanup(setattr,app,'DATA',self.original)
        app.DATA=Path(temp.name)
        app.init(False)
        self.c=app.app.test_client()
        ok(post(self.c,'access',dict(action='setup',company='Uji',name='owner',password=pw)))
    def get(self,url=''):
        return self.c.get('/api/risk'+url,base_url=BASE)
    def test_archive_isolated_from_financial_records(self):
        ok(send(self.c,'post',data=txn('ar',700)))
        before=state(self.c)
        report=ok(self.get())
        self.assertFalse(report['history'])
        self.assertTrue(ok(post(self.c,'risk/save',dict(digest=report['digest'])))['saved'])
        self.assertFalse(ok(post(self.c,'risk/save',dict(digest=report['digest'])))['saved'])
        self.assertEqual(len(ok(self.get())['history']),1)
        after=state(self.c)
        for k in ('balances','stock','due','rows'):
            self.assertEqual(before[k],after[k])
        ok(send(self.c,'post',data=txn('ap',99)))
        self.assertEqual(post(self.c,'risk/save',dict(digest=report['digest'])).status_code,400)
    def test_role_and_synthetic_separation(self):
        self.assertEqual(self.get('?practice=1').status_code,403)
        ok(send(self.c,'user',name='staf',password=pw,role='Staf'))
        ok(post(self.c,'access',dict(action='login',name='staf',password=pw)))
        self.assertEqual(self.get().status_code,403)
        self.assertEqual(post(self.c,'risk/save',{}).status_code,403)
    def test_pending_not_used(self):
        ok(send(self.c,'post',data=txn('ar',800),submit=True))
        self.assertEqual(ok(self.get())['model']['total'],0)
    def test_void_not_used(self):
        r=ok(send(self.c,'post',data=txn('ar',800)))
        ok(send(self.c,'void',id=r['id'],reason='uji'))
        self.assertEqual(ok(self.get())['items'],[])
if __name__=='__main__':unittest.main(verbosity=2)
