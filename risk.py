"""Analisis hanya-baca atas peristiwa pembukuan Arunika."""
from collections import defaultdict
from bisect import bisect_right
from datetime import date, timedelta
from math import log1p
from statistics import median, mean
from random import Random
from ledger import CASH, AP, AR, Ledger

VERSION = 'AR30-1'
MIN_HISTORY = 180
LABEL = 30
STAGES = (-1, 0, 10, 20)

def ordinal(s):
    return date.fromisoformat(s[:10]).toordinal()

def iso(n):
    return date.fromordinal(max(1,min(n,date.max.toordinal()))).isoformat()

def observed(row):
    return max(ordinal(row['date']),ordinal(row.get('posted_at') or row.get('at') or row['date']))

class Invoice:
    def __init__(self, book, d):
        self.d = d
        self.start = ordinal(d['date'])
        self.known = observed(book.docs[d['id']])
        self.due = ordinal(d['due'])
        self.cutoff = self.due + LABEL
        self.events = []
        for key,delta in book.due_events[d['id']]:
            row = book.docs[key]
            self.events.append((ordinal(row['date']),observed(row),delta,row['kind']))

    def outstanding(self,t):
        return self.d['amount']+sum(v for when,known,v,k in self.events if known<=t)

    def late(self):
        return int(self.outstanding(self.cutoff)>0)

    def paid_delay(self,at):
        # Estimasi penerimaan hanya memakai pelunasan aktual dari kas.
        events=[(day,kind) for day,known,v,kind in self.events if known<=at]
        if self.outstanding(at)!=0 or not events or any(k!='receive' for _,k in events):
            return None
        return max(x[0] for x in events)-self.due

def features(inv,history,at):
    earlier=[r for r in history if r is not inv and r.known<at and r.cutoff<at]
    earlier=earlier[-24:]
    n=len(earlier)
    late=sum(r.late() for r in earlier)
    typical=median([r.d['amount'] for r in earlier]) if earlier else inv.d['amount']
    value=inv.d['amount']
    stage=max(s for s in STAGES if s<=max(-1,at-inv.due))
    f=[log1p(value), inv.due-inv.start, inv.outstanding(at)/value,
       log1p(value/typical), (late+1)/(n+2), log1p(n)]
    if inv.d['side']==AP:
        f.append(log1p(max(0,inv.cash(at))/value))
    return f+[stage], n, late

def train(invoices,by_party,asof):
    matured=sorted((x for x in invoices if x.cutoff<asof and x.known<=x.due),key=lambda x:x.known)
    info=dict(version=VERSION,count=len(matured),minimum=MIN_HISTORY,ready=False,train=0,test=0,
              reason='Riwayat dengan hasil 30 hari belum cukup.')
    if len(matured)<MIN_HISTORY:
        return info,None
    split=matured[int(len(matured)*.7)].known
    train_set=[x for x in matured if x.cutoff<split]
    test_set=[x for x in matured if x.known>=split]
    info.update(train=len(train_set),test=len(test_set),split=iso(split))
    def diverse(group,minimum):
        positives=sum(r.late() for r in group)
        return min(positives,len(group)-positives)>=minimum
    if len(train_set)<80 or len(test_set)<40 or not diverse(train_set,12) or not diverse(test_set,6):
        info['reason']='Rentang waktu atau variasi hasil untuk latih dan uji belum mencukupi.'
        return info,None
    try:
        from sklearn.linear_model import LogisticRegression
        from sklearn.preprocessing import StandardScaler
        from sklearn.pipeline import make_pipeline
    except (ImportError,OSError):
        info['reason']='Pustaka scikit-learn belum tersedia. Analisis aturan tetap berjalan.'
        return info,None

    def examples(group):
        out=[]
        for x in group:
            for t in sorted(set([x.known,x.due,x.due+10,x.due+20])):
                if t<x.known or x.outstanding(t)<=0:continue
                f,_,_=features(x,by_party[x.d['party']],t)
                out.append((f,x.late()))
        return out
    tr=examples(train_set)
    te=examples(test_set)
    if not tr or not te or len(set(y for _,y in tr))<2:
        info['reason']='Belum cukup contoh tagihan terbuka.'
        return info,None
    model=make_pipeline(StandardScaler(),LogisticRegression(C=0.4,max_iter=800))
    model.fit([f for f,y in tr],[y for f,y in tr])
    preds=model.predict_proba([f for f,y in te])[:,1].tolist()
    # Baseline terpisah untuk setiap tahap, tanpa informasi dari periode uji.
    base={};passed=[];stats=[]
    for stage in STAGES:
        labels=[y for f,y in tr if f[-1]==stage]
        sample=[(p,y) for p,(f,y) in zip(preds,te) if f[-1]==stage]
        if not labels or not sample:continue
        base[stage]=mean(labels)
        bs=mean((p-y)**2 for p,y in sample)
        ref=mean((base[stage]-y)**2 for p,y in sample)
        gap=0
        for k in range(5):
            chunk=[p-y for p,y in sample if min(4,int(p*5))==k]
            if chunk:gap+=abs(sum(chunk))/len(sample)
        ok=(len(labels)>=45 and len(sample)>=25 and min(sum(y for p,y in sample),
             sum(1-y for p,y in sample))>=4 and bs<ref and gap<=.12)
        if ok:passed.append(stage)
        stats.append(dict(stage=stage,n=len(sample),train=len(labels),score=round(bs,4),
                          baseline=round(ref,4),gap=round(gap,4),passed=ok))
    info.update(ready=bool(passed),stats=stats,passed=passed,
                reason='Lolos untuk sebagian atau seluruh tahap.' if passed else 'Belum mengungguli pembanding atau belum cukup terkalibrasi.')
    return info,model

def score(book,until,side=AR):
    today=ordinal(until)
    kinds=('sale','ar') if side==AR else ('buy','bill','ap')
    all_inv=[Invoice(book,x) for x in book.dues.values()
             if x['kind'] in kinds and x['side']==side and x['group']=='Usaha']
    if side==AP:
        changes=defaultdict(int)
        for row in book.rows:
            changes[observed(row)]+=row['flow']
        dates=sorted(changes)
        running=[0]
        for dt in dates:
            running.append(running[-1]+changes[dt])
        def cash_at(dt):return running[bisect_right(dates,dt)]
        for inv in all_inv:inv.cash=cash_at
    histories=defaultdict(list)
    for inv in sorted(all_inv,key=lambda x:x.cutoff):
        histories[inv.d['party']].append(inv)
    info,model=train(all_inv,histories,today)
    if side==AP:info['version']='AP30-1'
    info['total']=len(all_inv)
    results=[]
    for inv in all_inv:
        d=inv.d
        if not d['left']:continue
        age=today-inv.due
        group=histories[d['party']]
        t=inv.known if age<0 else inv.due+min(20,(age//10)*10)
        t=min(t,today)
        f,n,late=features(inv,group,t)
        stage=f[-1]
        prob=None
        reasons=[]
        if age>=LABEL:
            reasons.append('Tagihan masih terbuka dan kini melewati batas 30 hari.')
        elif inv.known>t or inv.outstanding(t)<=0:
            reasons.append('Belum tercatat terbuka pada tanggal penilaian.')
        elif n<3:
            reasons.append('Belum ada tiga hasil historis pihak ini pada tanggal penilaian.')
        elif info['ready'] and stage in info['passed']:
            prob=round(float(model.predict_proba([f])[0,1]),4)
        else:
            reasons.append('Model belum lolos untuk tahap ini.')
        if n:reasons.append(f'{late} dari {n} tagihan terdahulu masih bersisa pada hari ke-30.')
        if d['amount']!=d['left']:reasons.append('Saldo berubah sejak faktur dibuat. Periksa alokasi dan retur.')
        if age>0:reasons.append(f'Terlambat {age} hari pada tanggal laporan.')
        if side==AP:
            reasons.append('Saldo kas seluruh perusahaan pada tanggal acuan sebesar Rp'+format(inv.cash(t),',').replace(',','.')+'.')
        delays=[x.paid_delay(today) for x in group if side==AR and x is not inv and x.known<=today]
        delays=[v for v in delays if v is not None and v>age][-24:]
        estimate=iso(inv.due+round(median(delays))) if len(delays)>=3 else None
        if age>=30:status='Lewat batas'
        elif age>=10 or (prob is not None and prob>=.6) or (n>=3 and late/n>=.5):status='Prioritas'
        elif age>0 or (prob is not None and prob>=.3):status='Pantau'
        elif prob is None and n<3:status='Riwayat minim'
        else:status='Rutin'
        results.append(dict(id=d['id'],party=d['party'],due=d['due'],left=d['left'],age=age,
                         status=status,prob=prob,reasons=reasons,n=n,late=late,at=iso(t),
                         estimate=estimate,samples=len(delays),branch=d['branch']))
    rank=['Lewat batas','Prioritas','Pantau','Riwayat minim','Rutin']
    results.sort(key=lambda r:(rank.index(r['status']),-r['age'],-r['left']))
    return info,results

def anomalies(book,until):
    past=defaultdict(list)
    seen={}
    flags=[]
    for r in book.rows:
        if r['kind'] in ('opening','transfer') or not r['flow']:continue
        v=abs(r['flow'])
        k=r['kind']
        t=ordinal(r['date'])
        prior=[n for day,n in past[k][-90:] if day>=t-90]
        reasons=[]
        key=(r['date'],k,r['party'].casefold(),r['data'].get('bank'),v)
        if r['party'] and key in seen:
            reasons.append('Tanggal, pihak, rekening, jenis dan nominal sama dengan TRX-'+str(seen[key]).zfill(4)+'.')
        seen[key]=r['id']
        if len(prior)>=8:
            center=median(prior)
            mad=median(abs(x-center) for x in prior)
            if v>max(center*2,center+5*mad):
                reasons.append('Nominal lebih dari dua kali median dan di atas batas deviasi historis.')
        if reasons and t>ordinal(until)-30:
            flags.append(dict(id=r['id'],party=r['party'],date=r['date'],flow=r['flow'],
                         kind=k,reasons=reasons,typical=round(median(prior)) if prior else None))
        past[k].append((t,v))
    return flags[::-1]

def analyze(book,until):
    info,risks=score(book,until)
    pay_model,payables=score(book,until,AP)
    dates={r['id']:r['estimate'] for r in risks}
    # Arus nonkas dan penyelesaian uang muka tidak boleh dihitung dua kali.
    schedule=[];excluded=[]
    for d in book.dues.values():
        if not d['left']:continue
        if d['group'] in ('Uang muka','Dinas','Retur'):
            excluded.append(d['id']);continue
        schedule.append(dict(id=d['id'],party=d['party'],side=d['side'],amount=d['left'],
                         due=d['due'],expected=dates.get(d['id']),group=d['group']))
    return dict(model=info,items=risks,payModel=pay_model,payables=payables,asof=until,flags=anomalies(book,until),schedule=schedule,
        excluded=excluded,balance=sum(v for k,v in book.bal.items() if k.startswith(CASH)))

def practice(until):
    """Buku latihan sementara, tidak membaca atau menyimpan data bisnis."""
    today=ordinal(until)
    rng=Random(7301)
    b=Ledger(dict(branches=['Pusat'],banks=['Kas'],items={}))
    def add(k,t,v,p='Latihan',**kw):
        i=len(b.rows)+1
        d=dict(kind=k,date=iso(today+t),amount=v,party=p,note='Simulasi',bank='Kas',**kw)
        b.run(dict(id=i,data=d))
        return i
    companies=['Bumi Raya','Citra Niaga','Damar Jati','Fajar Abadi','Griya Indah','Karya Sentosa','Maju Bersama','Nusa Timur','Puri Makmur','Surya Kencana','Tunas Jaya','Warna Utama']
    schedule=defaultdict(list)
    bills=defaultdict(list)
    vendors=['Lintas Logistik','Pangan Inti','Ruang Mitra','Awan Media','Sentra Kemas']
    other=Random(192)
    add('opening',-1081,25000000)
    for t in range(-1080,1):
        for inv,amount,party in bills[t]:
            add('in',t,amount,'Pendanaan latihan')
            add('pay',t,amount,party,alloc=[dict(id=inv,amount=amount)])
        if t < -96 and t%2==0:
            party=vendors[(t//2)%5]
            amount=other.randint(3,26)*1000000
            lag=other.randint(32,58) if other.random()<(0.07 if amount<14000000 else .8) else other.randint(-3,20)
            key=add('ap',t,amount,party,due=iso(today+t+14))
            bills[t+14+lag].append((key,amount,party))
        for inv,amount,party in schedule[t]:
            add('receive',t,amount,party,alloc=[dict(id=inv,amount=amount)])
            add('out',t,amount,'Biaya latihan')
        if t < -96:
            index=(t+1080)%len(companies)
            party=companies[index]
            amount=rng.randint(10,45)*100000
            lag=rng.randint(34,62) if rng.random()<[.04,.12,.3,.85][index%4] else rng.randint(-4,16)
            key=add('ar',t,amount,party,due=iso(today+t+14))
            schedule[t+14+lag].append((key,amount,party))
    add('opening',-29,17000000)
    for t in range(-15,-3):add('out',t,500000,'Alat kantor')
    add('out',-2,5500000,'Jasa logistik')
    add('out',-2,5500000,'Jasa logistik')
    for index,days,v in [(3,-32,9),(6,-11,14),(7,-2,8),(0,5,18),(9,8,11),(11,18,21)]:
        add('ar',days-21,v*1000000,companies[index],due=iso(today+days))
    for i,(days,v) in enumerate([(3,10),(9,23),(19,14),(36,10),(66,5)]):
        add('ap',-1,v*1000000,vendors[i],due=iso(today+days))
    return analyze(b,until)
