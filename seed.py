from ledger import *
import json

def seed(db):
    banks=['BCA Operasional','Mandiri Bisnis','Kas Tunai','BRI Usaha']
    items={'KM-01':('Kursi kerja','unit',8),'MJ-01':('Meja kayu','unit',12),'LP-02':('Lampu meja','unit',5),'RK-01':('Rak besi','unit',10),'AL-03':('Alat tulis','pak',15)}
    m=dict(name='PT Nusa Karya',branches=['Pusat'],banks=banks,budget=95000000,items={s:dict(name=a,unit=b,minimum=c) for s,(a,b,c) in items.items()},closed='',parties=['CV Sinar Jaya','PT Mitra Sejahtera','PT Cipta Mandiri','UD Berkah Abadi','PT Nusa Indah','Andi Saputra','PT Ruang Karya','CV Prima Niaga'])
    db.execute('UPDATE config SET body=?',(json.dumps(m),))
    book=Ledger(m)
    def dt(i):return str(date.today()+timedelta(days=i))
    def add(i,k,v=None,p='',b=0,note='',due=None,**fields):
        d=dict(kind=k,date=dt(i),party=p,bank=banks[b],amount=v,note=note,due=dt(due) if due!=None else '',**fields)
        idx=db.execute("INSERT INTO docs(body,status,at,author) VALUES(?,'posted',?,'Demo')",(json.dumps(d),dt(i)+'T09:30:00')).lastrowid
        r=book.run(dict(id=idx,data=d))
        db.execute('UPDATE docs SET journal=? WHERE id=?',(json.dumps(r['journal']),idx))
        return idx
    for b,v in enumerate([48000000,32000000,11000000,23000000]):
        add(-75,'opening',v,b=b,note='Saldo awal')
    add(-69,'capital',12000000,'Andi Saputra')
    for j in range(6):
        add(-59+j*4,'in',39800000,m['parties'][1],0,'Pemasangan interior')
        add(-58+j*4,'out',24900000,m['parties'][3],0,'Biaya proyek')
    add(-40,'stockOpen',lines=[dict(sku=s,qty=n,price=u) for s,n,u in zip(items,[120,68,83,9,100],[400000,700000,125000,350000,45000])])
    inc=[45,64,49,39,75,68,101,120,88,70,81,65,56,80,96,83,112,141,123,91,76,86,102,95,110,136,125,99,104,126]
    out=[20,25,33,19,28,43,55,39,35,51,44,26,30,45,60,48,59,74,54,45,38,57,68,54,41,51,78,67,52,65]
    a=m['parties']
    for j in range(30):
        i=j-29
        if i==-22:add(i,'ap',8750000,a[0],note='Jasa perakitan',due=1)
        if i==-19:add(i,'ar',13200000,a[1],note='Jasa desain interior',due=2)
        if i==-15:add(i,'buy',p=a[3],lines=[dict(sku='MJ-01',qty=10,price=700000)],paid=0,due=5)
        if i==-12:add(i,'sale',p=a[2],lines=[dict(sku='KM-01',qty=12,price=625000)],paid=0,due=-1)
        if i==-8:add(i,'bail',1250000,a[5],note='Talangan transportasi',due=8)
        if i==-7:add(i,'ar',9700000,a[6],note='Konsultasi tata ruang',due=10)
        if i==-4:add(i,'ap',3650000,a[7],note='Sewa kendaraan',due=12)
        if i==-3:part=add(i,'sale',p=a[4],lines=[dict(sku='MJ-01',qty=15,price=1000000)],paid=0,due=14)
        b=[0,1,0,3,0,1,2][j%7]
        if i==0:
            add(0,'out',6500000,a[0],1,'Pembelian perlengkapan kantor',ref='BY-138')
            add(0,'receive',12600000,a[4],0,'Pelunasan sebagian faktur',alloc=[dict(id=part,amount=12600000)],ref='TR-208')
        else:
            add(i,'in',inc[j]*100000,a[(j+1)%5],b,['Jasa konsultasi','Jasa instalasi','Jasa desain interior','Jasa perakitan'][j%4])
            add(i,'out',out[j]*100000,a[(j+2)%5],b,['Logistik dan pengiriman','Sewa peralatan','Biaya operasional','Pembelian perlengkapan'][j%4])
    db.execute("INSERT INTO log(at,actor,action,detail) VALUES(?,'Demo','Buku simulasi dibuat','Data fiktif')",(dt(0),))
