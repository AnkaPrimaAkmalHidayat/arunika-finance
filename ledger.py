"""Buku peristiwa. Nominal berupa rupiah bulat, stok dalam satuan dasar utuh."""
from datetime import date, timedelta
from collections import defaultdict
from fractions import Fraction

def require(ok, message):
    if not ok:
        raise ValueError(message)

def money(n):
    return 'Rp'+f'{n:,}'.replace(',','.')

def number(n, zero=False):
    require(type(n)==int and (0 if zero else 1)<=n<=10**14,'Periksa nominal atau jumlah. Gunakan bilangan bulat positif.')
    return n

def clean(v):
    require(isinstance(v,str) and 0<len(v.strip())<=160, 'Lengkapi nama atau keterangan (maksimal 160 karakter).')
    return v.strip()

def day(v):
    require(isinstance(v,str) and len(v)==10,'Tanggal wajib diisi.')
    try:
        return date.fromisoformat(v).isoformat()
    except ValueError:
        raise ValueError('Tanggal tidak valid.')

TYPES={
'capital':'Setoran modal','in':'Pendapatan tunai','out':'Biaya operasional','transfer':'Transfer internal',
'buy':'Pembelian','sale':'Penjualan','returnBuy':'Retur pembelian','returnSale':'Retur penjualan',
'ap':'Tagihan biaya','ar':'Tagihan jasa','pay':'Bayar utang','receive':'Terima piutang',
'ownerIn':'Pinjaman dari pemilik','ownerOut':'Pinjaman ke pemilik','bail':'Talangan biaya pemilik',
'ownerPay':'Pemilik bayar pemasok','loan':'Pinjaman diterima','lend':'Pinjaman diberikan',
'employee':'Kasbon karyawan','reimburse':'Klaim karyawan','advance':'Uang muka dinas','expense':'Pertanggungjawaban',
'depositIn':'Uang muka pelanggan','depositOut':'Uang muka pemasok','apply':'Pakai uang muka',
'reallocate':'Koreksi alokasi','order':'Pesanan pembelian','goods':'Penerimaan barang','bill':'Faktur penerimaan','move':'Transfer stok',
'count':'Koreksi stok','opening':'Saldo awal rekening','stockOpen':'Stok awal','apOpen':'Utang awal','arOpen':'Piutang awal'}
CASH='Kas / '
AR='Piutang'
AP='Utang'
INV='Persediaan'
SALES='Penjualan'
COST='HPP'
EXP='Beban'
TRANSIT='Barang belum ditagih'
EQUITY='Modal'
INIT='Ekuitas awal'
OWNER={'capital','ownerIn','ownerOut','bail','ownerPay'}
STAFF={'employee','advance','reimburse','expense'}
BANK={'in','out','transfer','capital','opening','pay','receive','ownerIn','ownerOut','loan','lend','employee','advance','depositIn','depositOut'}
GOODS={'buy','sale','order','stockOpen'}
def price(q,c,n):
    return c if q==n else round(Fraction(n*c,q))

class Ledger:
    def __init__(self,m):
        self.m=m
        self.stock=defaultdict(lambda:[0,0])
        self.bal=defaultdict(int)
        self.docs={}
        self.dues={}
        # Perubahan sisa per tanggal, hanya di memori untuk analisis historis.
        self.due_events=defaultdict(list)
        self.orders={}
        self.allocations=defaultdict(int)
        self.left={}
        self.refs=set()
        self.rows=[]

    def run(self,e):
        d=e['data']
        k=d['kind']
        require(k in TYPES,'Jenis transaksi tidak dikenal.')
        no=e['id']
        dt=day(d['date'])
        require(dt<=str(date.today()),'Tanggal pembukuan tidak boleh di masa depan.')
        branch=d.get('branch','Pusat')
        require(branch in self.m['branches'],'Cabang tidak tersedia.')
        ref=d.get('ref','').strip()
        p=d.get('party','').strip()
        note=d.get('note','').strip()
        require(len(p)<=100 and len(ref)<=80 and len(note)<=350,'Nama, referensi atau catatan terlalu panjang.')
        if k not in {'transfer','opening','count','stockOpen','move','in','out','goods','bill','returnSale','returnBuy','expense','apply','reallocate'}:
            clean(p)
        if k in {'in','out','count'}: clean(note)
        if ref:
            key=(k,p.casefold(),ref.casefold())
            require(key not in self.refs,'Nomor referensi ini sudah digunakan oleh pihak yang sama.')
            self.refs.add(key)
        j=defaultdict(int)
        def post(a,b,v):
            if v:
                j[a]+=v
                j[b]-=v
        def bank(key='bank'):
            b=d.get(key)
            require(b in self.m['banks'],'Pilih rekening yang tersedia.')
            return CASH+b
        due=day(d.get('due') or dt)
        def openitem(side,amount,group,who=None):
            if not amount: return
            require(due>=dt,'Jatuh tempo mendahului tanggal pembukuan.')
            self.dues[no]=dict(id=no,party=who or p,branch=branch,date=dt,due=due,side=side,amount=amount,left=amount,group=group,kind=k)
        def target(i,side=None):
            r=self.dues.get(i)
            require(r and r['branch']==branch and (not side or r['side']==side),'Tagihan tidak ditemukan di cabang ini.')
            return r
        def reduce(r,v):
            require(0<v<=r['left'],'Alokasi melebihi sisa tagihan atau tagihan sudah lunas.')
            r['left']-=v
            self.due_events[r['id']].append((no,-v))
        def move(sku,n,value):
            require(sku in self.m['items'],'Barang tidak terdaftar.')
            q,c=self.stock[branch,sku]
            require(q+n>=0 and c+value>=0, 'Stok '+sku+' tidak cukup.')
            self.stock[branch,sku]=[q+n,c+value]
        def pool(sku):
            vals=[v for (b,s),v in self.stock.items() if s==sku]
            return sum(v[0] for v in vals),sum(v[1] for v in vals)
        def take(sku,n):
            q,c=pool(sku)
            require(n<=self.stock[branch,sku][0] and n<=q,'Stok '+sku+' tidak cukup. Periksa lokasi dan tanggal.')
            cost=price(q,c,n)
            self.stock[branch,sku][0]-=n
            self.stock[branch,sku][1]-=cost
            return cost
        def distribute():
            for sku in self.m['items']:
                q,c=pool(sku)
                require(c>=0 and (q or not c),'Nilai persediaan tidak konsisten. Periksa transaksi sebelumnya.')
                for b in self.m['branches']:
                    pos=self.stock[b,sku]
                    pos[1]=price(q,c,pos[0]) if q else 0
                    q-=pos[0];c-=pos[1]
        v=d.get('amount')
        lines=[]
        src=d.get('source')
        if k in GOODS:
            require(isinstance(d.get('lines'),list) and 0<len(d['lines'])<=100,'Tambahkan minimal satu barang.')
            v=0
            seen=set()
            for l in d['lines']:
                sku=clean(l['sku'])
                require(sku in self.m['items'] and sku not in seen,'SKU tidak dikenal atau tercatat dua kali.')
                seen.add(sku)
                n=number(l['qty']);u=number(l['price']);total=number(n*u);v+=total
                if k=='sale':
                    cost=take(sku,n);post(COST,INV,cost)
                else:
                    cost=total
                    if k!='order': move(sku,n,total)
                lines.append(dict(sku=sku,qty=n,price=u,cost=cost))
                self.left[no,sku]=[n,cost]
            number(v)
            if k=='order':
                self.orders[no]=dict(id=no,party=p,branch=branch,kind=k,lines=[dict(l,left=l['qty']) for l in lines])
            elif k=='stockOpen':post(INV,INIT,v)
            else:
                paid=number(d.get('paid',0),True)
                require(paid<=v,'Pembayaran awal melebihi nilai faktur.')
                if k=='buy':
                    post(INV,AP,v)
                    if paid:post(AP,bank(),paid)
                    openitem(AP,v-paid,'Usaha')
                else:
                    post(AR,SALES,v)
                    if paid:post(bank(),AR,paid)
                    openitem(AR,v-paid,'Usaha')
        elif k in ('goods','bill'):
            order=self.orders.get(src)
            require(order and order['branch']==branch and order['kind']==('order' if k=='goods' else 'goods'),'Dokumen asal tidak tersedia.')
            p=order['party'];v=0
            for l in order['lines']:
                n=number(d['quantities'].get(l['sku'],0),True)
                require(n<=l['left'],'Jumlah melampaui sisa dokumen.')
                if n:
                    l['left']-=n
                    value=n*l['price'];v+=value
                    lines.append(dict(sku=l['sku'],qty=n,price=l['price'],cost=value))
                    if k=='goods':move(l['sku'],n,value)
            number(v)
            if k=='goods':
                post(INV,TRANSIT,v)
                self.orders[no]=dict(id=no,party=p,branch=branch,kind=k,lines=[dict(l,left=l['qty']) for l in lines])
            else:
                post(TRANSIT,AP,v);openitem(AP,v,'Usaha')
        elif k in ('returnSale','returnBuy'):
            orig=self.docs.get(src)
            sale=k=='returnSale'
            require(orig and orig['branch']==branch and orig['kind']==('sale' if sale else 'buy'),'Faktur asal tidak tersedia.')
            p=orig['party'];v=0
            for l in orig['lines']:
                s=l['sku'];n=number(d['quantities'].get(s,0),True)
                if not n: continue
                q,c=self.left[src,s];require(n<=q,'Retur melebihi sisa jumlah asal.')
                cost=price(q,c,n);self.left[src,s]=[q-n,c-cost]
                amount=n*l['price'];v+=amount
                if sale:
                    move(s,n,cost);post(INV,COST,cost)
                else:
                    removed=take(s,n)
                    post(COST,INV,removed);post(AP,COST,amount)
                lines.append(dict(sku=s,qty=n,price=l['price'],cost=cost))
            number(v)
            if sale:post(SALES,AR,v)
            rest=min(self.dues.get(src,{}).get('left',0),v)
            if rest:reduce(self.dues[src],rest)
            if v>rest:
                post(AR,AP,v-rest)
                openitem(AP if sale else AR,v-rest,'Retur')
        elif k in ('pay','receive','ownerPay'):
            side=AR if k=='receive' else AP
            v=number(v)
            used=0
            for x in d['alloc']:
                r=target(x['id'],side)
                require(p==r['party'],'Pihak alokasi tidak sama.')
                n=number(x['amount']); reduce(r,n);used+=n
                self.allocations[no,r['id']]+=n
            require(0<used<=v,'Periksa jumlah alokasi pembayaran.')
            if k=='ownerPay':
                require(used==v,'Talangan harus sesuai alokasi.')
                openitem(AP,v,'Pemilik',clean(d['owner']))

            else:
                extra=v-used
                require(not extra or d.get('extra') is True,'Konfirmasi kelebihan sebagai uang muka.')
                if side==AP:
                    post(AP,bank(),used);post(AR,bank(),extra);openitem(AR,extra,'Uang muka')
                else:
                    post(bank(),AR,used);post(bank(),AP,extra);openitem(AP,extra,'Uang muka')
                interest=number(d.get('interest',0),True)
                if interest:
                    if side==AP:post(EXP,bank(),interest)
                    else:post(bank(),'Pendapatan lain',interest)
                    v+=interest
        elif k=='reallocate':
            pay=self.docs.get(src)
            require(pay and pay['kind'] in ['pay','receive'],'Pembayaran asal tidak ditemukan.')
            before=target(d['previous'])
            after=target(d['invoice'],before['side'])
            require(before['party']==after['party']==pay['party'] and before['id']!=after['id'] and before['group']==after['group']=='Usaha','Pilih dua faktur usaha berbeda untuk pihak yang sama.')
            number(v);clean(note)
            require(v<=self.allocations[src,before['id']],'Nilai melebihi alokasi yang tersisa.')
            reduce(after,v)
            before['left']+=v
            self.due_events[before['id']].append((no,v))
            self.allocations[src,before['id']]-=v
            self.allocations[src,after['id']]+=v
            p=pay['party']
        elif k=='apply':
            a=target(src);b=target(d['invoice'])
            require(a['party']==b['party'] and a['side']!=b['side'] and a['group'] in ['Uang muka','Retur'] and b['group']=='Usaha','Uang muka dan tagihan harus sesuai.')
            p=a['party'];number(v);reduce(a,v);reduce(b,v);post(AP,AR,v)
        elif k=='expense':
            a=target(src,AR)
            require(a['group']=='Dinas','Pilih uang muka dinas.')
            number(v);reduce(a,v);p=a['party'];post(EXP,AR,v)
        elif k in ('count','move'):
            s=d['sku'];n=number(d['qty'])
            if k=='count' and d['direction']=='in':
                v=number(d['price'])*n;move(s,n,v);post(INV,'Pendapatan lain',v)
            else:
                v=take(s,n)
                if k=='count':post(EXP,INV,v)
                else:
                    dest=d['toBranch']
                    require(dest in self.m['branches'] and dest!=branch,'Pilih lokasi tujuan berbeda.')
                    self.stock[dest,s][0]+=n;self.stock[dest,s][1]+=v
            lines=[dict(sku=s,qty=n,cost=v,price=0)]
        else:
            number(v)
            b=bank() if k in BANK else ''
            if k=='transfer':
                to=bank('to');require(b!=to,'Rekening asal dan tujuan harus berbeda.')
                post(to,b,v);post(EXP,b,number(d.get('fee',0),True))
            elif k in ('in','out','capital','opening'):
                a,c={'in':(b,'Pendapatan lain'),'out':(EXP,b),'capital':(b,EQUITY),'opening':(b,INIT)}[k]
                post(a,c,v)
            elif k in ('ap','apOpen','ownerIn','loan','depositIn','bail','reimburse'):
                a={'ap':EXP,'apOpen':INIT,'bail':EXP,'reimburse':EXP}.get(k,b)
                post(a,AP,v)
                openitem(AP,v,{'ownerIn':'Pemilik','loan':'Pinjaman','depositIn':'Uang muka','bail':'Pemilik','reimburse':'Karyawan'}.get(k,'Usaha'))
            elif k in ('ar','arOpen','ownerOut','lend','depositOut','employee','advance'):
                a={'ar':SALES,'arOpen':INIT}.get(k,b)
                post(AR,a,v)
                openitem(AR,v,{'ownerOut':'Pemilik','lend':'Pinjaman','depositOut':'Uang muka','employee':'Karyawan','advance':'Dinas'}.get(k,'Usaha'))
            else:raise ValueError('Jenis tidak didukung.')
        distribute()
        j={a:n for a,n in j.items() if n}
        require(sum(j.values())==0,'Jurnal tidak seimbang.')
        for a,n in j.items():
            self.bal[a]+=n
            if a.startswith(CASH):
                require(self.bal[a]>=0,'Saldo '+a[6:]+' tidak mencukupi pada '+dt+'.')
        for side,mul in [(AP,-1),(AR,1)]:
            require(self.bal[side]*mul==sum(r['left'] for r in self.dues.values() if r['side']==side),'Buku pembantu tidak sesuai.')
        require(sum(x[1] for x in self.stock.values())==self.bal[INV],'Nilai stok tidak cocok dengan jurnal.')
        row=dict(e,id=no,kind=k,party=p,date=dt,note=note,ref=ref,branch=branch,amount=v,journal=j,lines=lines,
                 flow=sum(n for a,n in j.items() if a.startswith(CASH)))
        self.docs[no]=row;self.rows.append(row)
        return row
