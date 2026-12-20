"use strict";
const field=(t,n,type='text',v='',extra='',cls='')=>'<label class="'+cls+'">'+esc(t)+'<input name="'+n+'" type="'+type+'" value="'+esc(v)+'" '+extra+'></label>'
const num=(t,n,v='',zero=false,cls='')=>field(t,n,'number',v,'min="'+(zero?0:1)+'" step="1" required inputmode="numeric"',cls)
const select=(t,n,items,v='',cls='')=>'<label class="'+cls+'">'+esc(t)+'<select name="'+n+'" required>'+options(items,v)+'</select></label>'
const actions=(text='Simpan')=>'<div class="actions">'+btn('Batal','close')+'<button type="submit" class="btn primary">'+ic('Check')+text+'</button></div>'
const groups=[['Kas dan bank',['in','out','transfer','opening']],['Pembelian dan stok',['buy','returnBuy','order','goods','bill','count','move','stockOpen']],['Penjualan',['sale','returnSale']],['Utang dan piutang',['ap','ar','pay','receive','depositOut','depositIn','apply','apOpen','arOpen']],['Pemilik',['capital','ownerIn','ownerOut','bail','ownerPay']],['Pinjaman dan karyawan',['loan','lend','employee','advance','expense','reimburse']]]
const needBanks=['in','out','transfer','opening','buy','sale','pay','receive','depositOut','depositIn','capital','ownerIn','ownerOut','loan','lend','employee','advance']
const linesKinds=['buy','sale','order','stockOpen'],sourceKinds=['returnSale','returnBuy','goods','bill','expense','apply'],payKinds=['pay','receive','ownerPay']
function setupForm(title,html,send,wide=false,label='Simpan'){
 btnToken=crypto.randomUUID()
 modal(title,'<form id="form">'+html+actions(label)+'</form>',wide)
 $('#form').onsubmit=async e=>{
 e.preventDefault();if(busy)return
 let form=e.currentTarget;let f=new FormData(form),d=Object.fromEntries(f)
 let submit=form.querySelector('[type=submit]');submit.disabled=true;busy=true
 try{await send(d,f)}catch(e){err(e)}finally{busy=false;submit.disabled=false}
 }
}
async function save(payload,file){
 let res=await api('do',{...payload,token:btnToken},file)
 await load();dlg.close();toast(res.pending?'Diajukan untuk persetujuan':res.id?no(res.id)+' berhasil dibukukan':'Perubahan tersimpan')
}
function addLine(){
 let el=document.createElement('div');el.className='itemline'
 el.innerHTML=select('Barang','sku',Object.entries(M.items).map(([k,x])=>[k,x.name+' · '+k]))+num('Jumlah','qty',1)+num('Harga unit (Rp)','price')+icon('Trash2','remove','','Hapus baris')
 $('#lines').append(el)
}
function newDoc(k='in',source='',branch=loc||M.branches[0]){
 let type='<label class="full">Jenis transaksi<select id="kind">'+groups.map(([t,g])=>'<optgroup label="'+t+'">'+options(g.map(x=>[x,S.types[x]]),k)+'</optgroup>').join('')+'</select></label>'
 let html='<div class="fields">'+type+field('Tanggal buku','date','date',S.today,'max="'+S.today+'" required','half')+field('Nomor referensi','ref','text','','maxlength="80" placeholder="Opsional"','half')
 if(M.branches.length>1)html+=select('Cabang','branch',M.branches,branch,'full')
 const fromSource=sourceKinds.includes(k),payment=payKinds.includes(k)
 const lines=linesKinds.includes(k)
 const numOnly=!(lines||fromSource||payment)
 let isRead=['transfer','opening','stockOpen','count','move'].includes(k)
 let who=['capital','ownerIn','ownerOut','bail'].includes(k)?'Nama pemilik':['employee','advance','reimburse'].includes(k)?'Nama karyawan':['buy','order','ap','depositOut','apOpen'].includes(k)?'Pemasok':['sale','ar','depositIn','arOpen'].includes(k)?'Pelanggan':'Pihak terkait'
 if(!fromSource&&!payment&&!isRead)html+=field(who,'party','text','','list="contacts" maxlength="100" '+(!['in','out'].includes(k)?'required':''),'full')
 if(needBanks.includes(k))html+=select(k==='transfer'?'Dari akun':'Akun kas / bank','bank',M.banks,bankFilter||M.banks[0],lines?'full':'')
 if(k==='transfer')html+=select('Ke akun','to',M.banks,M.banks[1])
 if(lines)html+='<div class="full"><div id="lines"></div>'+btn('Tambah baris','addline','','Plus','small')+'</div>'
 if(['sale','buy'].includes(k))html+=num(k==='buy'?'Dibayar sekarang (Rp)':'Diterima sekarang (Rp)','paid',0,true)+'<div class="flex">'+btn('Isi lunas','full','','CheckCheck','small')+'</div>'
 if(k==='move'||k==='count'){
 html+=select('Barang','sku',Object.entries(M.items).map(([s,x])=>[s,x.name+' · '+s]))+num('Jumlah unit','qty',1)
 html+=k==='move'?select('Tujuan','toBranch',M.branches.filter(b=>b!==branch))+'<p class="full muted">Catat setelah barang diterima di lokasi tujuan. Tambahkan cabang melalui Data Utama bila belum tersedia.</p>':select('Arah koreksi','direction',[['out','Kurangi'],['in','Tambah']])+num('Biaya unit jika bertambah','price',0,true)
 }else if(numOnly)html+=num('Nominal (Rp)','amount')
 if(k==='transfer')html+=num('Biaya transfer (Rp)','fee',0,true)
 let ds=S.due.filter(x=>x.branch===branch&&x.left)
 let sel
 if(payment){
 let dd=ds.filter(r=>r.side===(k==='receive'?'Piutang':'Utang')&&(k!=='ownerPay'||r.group==='Usaha'))
 let pick=dd.find(r=>r.id==source)||dd[0]
 let people=[...new Set(dd.map(r=>r.party))]
 html+=select('Pihak','party',people,pick?.party,'full')+'<div class="full" id="allocations"></div>'+num('Total pokok dibayar (Rp)','amount')
 if(k==='ownerPay')html+=field('Dibayar oleh pemilik','owner','text','','required list="contacts"')
 else html+=num(k==='pay'?'Bunga periode ini (Rp)':'Bunga diterima (Rp)','interest',0,true)+'<label class="flex full"><input type="checkbox" name="extra">Simpan kelebihan pembayaran sebagai uang muka</label>'
 sel=()=>{
 let party=$('[name=party]').value
 $('#allocations').innerHTML=dd.filter(r=>r.party===party).map(r=>'<div class="between row"><div>'+no(r.id)+' · '+esc(r.group)+'<small>Sisa '+rp(r.left)+' · '+pretty(r.due)+'</small></div><div style="width:42%">'+num('Alokasi (Rp)','alloc'+r.id,r.id==source?r.left:0,true)+'</div></div>').join('')||'<p class="muted">Tidak ada tagihan terbuka untuk jenis ini.</p>'
 updateTotal(true)
 }
 }
 if(fromSource){
 let sources=['goods','bill'].includes(k)?S.orders.filter(x=>x.branch===branch&&x.kind===(k==='goods'?'order':'goods')&&x.lines.some(l=>l.left)):k==='apply'?ds.filter(r=>['Uang muka','Retur'].includes(r.group)):k==='expense'?ds.filter(r=>r.group==='Dinas'):S.rows.filter(r=>r.branch===branch&&r.kind===(k==='returnBuy'?'buy':'sale')).reverse()
 html+=select('Dokumen asal','source',sources.map(r=>[r.id,no(r.id)+' · '+r.party+(r.left?' · '+rp(r.left):'')]),source,'full')+'<div id="srcFields" class="fields full"></div>'
 sel=()=>{let r=sources.find(r=>r.id===$('[name=source]').value)
 $('#srcFields').innerHTML=!r?'<p class="full muted">Dokumen asal belum tersedia.</p>':r.lines?r.lines.map(l=>num(l.sku+' · '+M.items[l.sku].name+' (maks. '+(l.left??l.qty)+')','qty-'+l.sku,0,true)).join(''):num('Nominal (Rp)','amount',r.left)+(k==='apply'?select('Tagihan','invoice',ds.filter(x=>x.party===r.party&&x.side!==r.side&&x.group==='Usaha').map(x=>[x.id,no(x.id)+' · '+rp(x.left)])):'')
 }
 }
 if(['ap','ar','buy','sale','loan','lend','ownerIn','ownerOut','employee','bail','advance','ownerPay','reimburse','apOpen','arOpen','bill'].includes(k))html+=field('Jatuh tempo bila belum lunas','due','date',shift(S.today,30),'required','full')
 html+=field('Keterangan','note','text','','maxlength="350" '+(['out','in','count'].includes(k)?'required':''),'full')+field('Bukti transaksi · opsional, maks. 4 MB','proof','file','','accept="image/png,image/jpeg,application/pdf"','full')+'<datalist id="contacts">'+options(parties())+'</datalist><div class="notice full" id="preview"></div></div>'
 setupForm('Transaksi baru',html,async(d,f)=>{
 let file=d.proof; delete d.proof
 d.kind=k;d.branch=branch
 for(let key of ['amount','paid','fee','interest','qty','price','source','invoice'])if(key in d)d[key]=Number(d[key])
 if(payment){
 d.alloc=Object.keys(d).filter(s=>s.startsWith('alloc')&&+d[s]).map(s=>({id:+s.slice(5),amount:+d[s]}));d.extra=!!d.extra
 }
 if(lines){
 d.lines=$$('.itemline').map(el=>({sku:el.querySelector('select').value,qty:+el.querySelector('[name=qty]').value,price:+el.querySelector('[name=price]').value}))
 delete d.sku;delete d.qty;delete d.price
 }
 if(fromSource)d.quantities=Object.fromEntries(Object.keys(d).filter(s=>s.startsWith('qty-')).map(s=>[s.slice(4),+d[s]]))
 await save({action:'post',data:d},file?.size?file:null)
 },true,admin()?'Bukukan transaksi':'Ajukan transaksi')
 if(lines)addLine()
 if(sel){sel();$(payment?'[name=party]':'[name=source]').onchange=sel}
 $('#kind').onchange=e=>newDoc(e.target.value,'',branch)
 if($('[name=branch]'))$('[name=branch]').onchange=e=>newDoc(k,'',e.target.value)
 $('#form').oninput=e=>{if(e.target.id!=='kind')updateTotal(e.target.name.startsWith('alloc'))}
 updateTotal()
}
function lineValue(){return sum($$('.itemline'),el=>+el.querySelector('[name=qty]').value*+el.querySelector('[name=price]').value)}
function updateTotal(sync=false){
 let k=$('#kind').value,v=+$('[name=amount]')?.value||0,t='Hanya mencatat transaksi. Tidak ada transfer uang melalui aplikasi.'
 if(linesKinds.includes(k)){
 let total=lineValue(),paid=+$('[name=paid]')?.value||0
 t='Total '+rp(total)+(k==='order'?' · Belum mengubah stok atau kas':k==='stockOpen'?' · Saldo pembuka':' · '+(k==='sale'?'Piutang ':'Utang ')+rp(total-paid))
 }else if(payKinds.includes(k)){
 let allocated=sum($$('input[name^=alloc]'),x=>+x.value)
 if(sync)$('[name=amount]').value=v=allocated
 t='Alokasi '+rp(allocated)+' · Selisih '+rp(v-allocated)+' · Kas '+rp(k==='ownerPay'?0:v+(+$('[name=interest]')?.value||0))
 }else if(k==='transfer')t='Akun asal berkurang '+rp(v+(+$('[name=fee]').value))+' · Akun tujuan bertambah '+rp(v)
 $('#preview').textContent=t
}
function master(k){
 const title={banks:'Rekening',items:'Barang',branches:'Cabang',parties:'Pihak',budget:'Anggaran bulanan',name:'Nama perusahaan',closed:'Kunci periode'}[k]
 let form=field(k==='items'?'Kode barang (SKU)':title,'value',k==='closed'?'date':k==='budget'?'number':'text',k==='name'?M.name:k==='budget'?M.budget:'','required maxlength="120"','full')
 if(k==='items')form+=field('Nama barang','name','text','','required','full')+field('Satuan','unit','text','pcs','required')+num('Stok minimum','minimum',0,true)
 if(k==='closed')form+='<div class="full notice warn">Penguncian tidak dapat dibuka kembali dari aplikasi. Periksa laporan dan simpan cadangan dahulu.</div><label class="full flex"><input type="checkbox" required>Saya telah meninjau saldo dan cadangan.</label>'
 setupForm(title,'<div class="fields">'+form+'</div>',d=>save({action:'master',key:k,...d,minimum:+d.minimum||0}))
}
async function accessForm(){
 let r=await api('access',{action:'check'})
 let form='<div class="notice full">Buku lokal terpisah dari demo. Gunakan data uji sampai kontrol keamanan dan pembukuan diverifikasi.</div>'+(!r.exists?field('Nama perusahaan','company','text','','required','full'):'')+field('Nama pengguna','name','text','','required autocomplete="username"','full')+field('Kata sandi minimal 12 karakter','password','password','','minlength="12" required autocomplete="'+(r.exists?'current':'new')+'-password"','full')+(r.exists?field('Kode 2FA bila sudah aktif','code','text','','inputmode="numeric" autocomplete="one-time-code"','full'):'')
 setupForm(r.exists?'Masuk ke buku perusahaan':'Buat buku perusahaan','<div class="fields">'+form+'</div>',async d=>{await api('access',{action:r.exists?'login':'setup',...d});await load(true);dlg.close()},false,r.exists?'Masuk':'Buat akun pemilik')
 dlg.onclose=async()=>{dlg.onclose=null;if(!root.querySelector('main')||S?.demo){await api('access',{action:'demo'});await load(true)}}
}
function showDoc(id){
 let r=[...S.rows,...S.pending,...S.voided].find(x=>x.id==id)
 if(!r)return toast('Dokumen tidak tersedia pada tanggal ini.')
 let d=r.data,u=S.due.find(x=>x.id==id),posted=r.status==='posted',k=d.kind
 let body='<div class="entry">'+pill(({posted:'Dibukukan',pending:'Diajukan',void:'Dibatalkan',denied:'Ditolak'})[r.status],posted?'mint':'gold')+'<h3>'+esc(S.types[k])+'</h3><div class="metric">'+rp(r.amount??d.amount??sum(d.lines||[],l=>l.qty*l.price))+'</div>'+pair('Tanggal',pretty(d.date))+pair('Pihak',r.party||d.party||'—')+pair('Cabang',r.branch||d.branch||'Pusat')+pair('Pembuat',r.author)+(d.ref?pair('Referensi',d.ref):'')+(d.note?pair('Catatan',d.note):'')+(d.owner?pair('Ditalangi oleh',d.owner):'')+(d.source?pair('Dokumen asal',no(d.source)):'')+(r.reviewer?pair('Pemeriksa',r.reviewer):'')+(r.reason?pair('Keputusan',r.reason):'')
 if(d.previous)body+=pair('Dari faktur',no(d.previous))+pair('Ke faktur',no(d.invoice))
 if(r.mime)body+='<a class="link vspace" href="/api/file/'+id+'">'+ic('Download')+'Unduh bukti</a>'
 if(u)body+=pair('Jatuh tempo',pretty(u.due))+pair('Sisa '+u.side.toLowerCase(),rp(u.left))
 if(r.lines?.length)body+='<h3>Rincian barang</h3>'+r.lines.map(l=>pair(l.sku+' · '+M.items[l.sku].name,l.qty+' × '+rp(l.price))).join('')
 if(d.alloc)body+=d.alloc.map(l=>pair('Alokasi awal '+no(l.id),rp(l.amount))).join('')
 if(posted&&d.alloc)body+=S.allocations.filter(z=>z.payment==id).map(l=>pair('Alokasi aktif '+no(l.invoice),rp(l.amount))).join('')
 if(!posted)body+='<details><summary>Data pengajuan</summary>'+Object.entries(d).filter(([k,v])=>v!==''&&k!=='kind').map(([k,v])=>pair(k,typeof v==='object'?JSON.stringify(v):v)).join('')+'</details>'
 body+='<h3>'+(posted?'Jurnal':'Jurnal asal / usulan')+'</h3>'+table(['Akun','Debit','>Kredit'],Object.entries(r.journal).map(([a,n])=>tr([esc(a),n>0?rp(n):'—',n<0?rp(-n):'—'])))
 let rel=S.rows.filter(x=>x.data.source==id||x.data.previous==id||x.data.invoice==id||x.data.alloc?.some(a=>a.id==id))
 if(rel.length)body+='<h3>Dokumen terkait</h3>'+rel.map(x=>link(no(x.id)+' · '+S.types[x.kind]+' '+rp(x.amount),'doc',x.id)).join('')
 body+='</div><div class="actions">'
 if(posted&&admin())body+=btn('Batalkan catatan','void',id,'RotateCcw','danger small')
 if(posted&&write()&&['sale','buy','order','goods'].includes(k))body+=btn(({sale:'Retur',buy:'Retur',order:'Terima barang',goods:'Catat faktur'})[k],'source',({sale:'returnSale',buy:'returnBuy',order:'goods',goods:'bill'})[k]+':'+id)
 if(posted&&admin()&&['pay','receive'].includes(k))body+=btn('Koreksi alokasi','reallocate',id)
 if(u?.left&&write())body+=btn(u.side==='Utang'?'Catat pembayaran':'Catat penerimaan','source',(u.side==='Utang'?'pay':'receive')+':'+id,'','primary')
 if(r.status==='pending'&&admin())body+=btn('Tolak','reject',id,'','danger')+btn('Setujui','approve',id,'Check','primary')
 modal(no(id),body+'</div>',true)
}

function reconcile(){
 let html=select('Rekening','bank',M.banks,bankFilter)+'<p class="vspace">Pilih satu pasangan per mutasi. Untuk impor CSV sederhana gunakan kolom tanggal, referensi, nominal bertanda dalam rupiah bulat. Contoh 2026-12-15,TR-02,-50000.</p>'+field('Impor mutasi','csv','file','','accept=".csv"')+'<div id="matches"></div>'
 modal('Rekonsiliasi bank',html,true)
 let bank=$('[name=bank]'),el=$('#matches')
 const lines=()=>rows().filter(r=>r.journal[cash+bank.value])
 function refresh(){
 el.innerHTML=lines().map(r=>{let x=S.matches.find(x=>x.doc===r.id&&x.bank===bank.value)
 return '<div class="row wrap"><div class="grow">'+no(r.id)+' · '+pretty(r.date)+'<small>'+rp(r.journal[cash+bank.value])+'</small></div>'+(x?esc(x.ref)+btn('Lepas','unmatch',r.id,'','small'):'<input style="width:36%" placeholder="Referensi bank" id="m'+r.id+'">'+btn('Cocokkan','match',r.id,'','small'))+'</div>'}).join('')||empty()
 }
 bank.onchange=refresh;refresh()
 $('[name=csv]').onchange=async e=>{
 try{let text=await e.target.files[0].text(), entries=text.trim().split(/\r?\n/).map(s=>s.split(/[,;]/).map(v=>v.trim()))
 if(entries[0][0].toLowerCase()==='tanggal')entries.shift()
 el.innerHTML=entries.map(([date,ref,amount],i)=>{
 let hits=lines().filter(r=>r.date===date&&r.journal[cash+bank.value]===Number(amount)&&!S.matches.some(x=>x.bank===bank.value&&x.doc===r.id))
 let old=S.matches.some(x=>x.bank===bank.value&&x.ref===ref)
 return '<div class="row wrap"><div class="grow">'+esc(ref)+' · '+esc(date)+'<small>'+rp(+amount)+'</small></div>'+(old?'Sudah cocok':!hits.length?'Tidak cocok':'<select style="width:38%" data-ref="'+esc(ref)+'" data-amt="'+Number(amount)+'" class="import">'+options([['','Pilih pasangan'],...hits.map(r=>[r.id,no(r.id)+' '+r.party])])+'</select>')+'</div>'}).join('')+'<div class="actions">'+btn('Simpan pasangan','matchCSV','','Check','primary')+'</div>'
 }catch(e){err(e)}
 }
}
function exportCSV(){
 let cells=page==='journal'?[['Tanggal','Dokumen','Akun','Debit','Kredit'],...selected().flatMap(r=>Object.entries(r.journal).map(([k,v])=>[r.date,no(r.id),k,Math.max(v,0),Math.max(-v,0)]))]:[['Tanggal','Dokumen','Jenis','Pihak','Cabang','Nilai','Arus kas','Catatan'],...selected().map(r=>[r.date,no(r.id),S.types[r.kind],r.party,r.branch,r.amount,r.flow,r.note])]
 const format=x=>'"'+(typeof x==='string'&&/^[\s=+@-]/.test(x)?"'":'')+String(x).replaceAll('"','""')+'"'
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\ufeff'+cells.map(r=>r.map(format).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download=page+'-'+to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
function search(){
 modal('Pencarian','<input type="search" id="find" placeholder="Nomor transaksi, pihak, atau barang"><div id="found"></div>',true)
 $('#find').focus()
 $('#find').oninput=e=>{let s=e.target.value.toLowerCase();$('#found').innerHTML=Object.entries(M.items).filter(([k,x])=>s&&(k+' '+x.name).toLowerCase().includes(s)).map(([k,x])=>'<button class="row"'+act('sku',k)+'>'+ic('Package')+esc(x.name)+'</button>').join('')+transactions(S.rows.filter(x=>related(x).includes(s)).slice(-15).reverse(),true)}
 $('#find').dispatchEvent(new Event('input'))
}
async function handle(a,v,b){
 if(a==='menu')document.body.classList.toggle('menuopen')
 if(a==='close')dlg.close()
 if(a==='go')go(v)
 if(a==='search')search()
 if(a==='tab'){tab=v;render()}
 if(a==='reallocate'){
 let orig=S.rows.find(r=>r.id==v),dues=S.due.filter(r=>r.party===orig.party&&r.group==='Usaha'&&r.branch===orig.branch&&r.side===(orig.kind==='pay'?'Utang':'Piutang'))
 let start=S.allocations.filter(z=>z.payment==v&&dues.some(d=>d.id===z.invoice))
 if(!start.length||!dues.some(d=>d.left))throw Error('Tidak ada faktur usaha lain yang bisa menerima alokasi.')
 setupForm('Koreksi alokasi '+no(v),'<div class="stack"><p>Hanya memindahkan alokasi pembayaran antar tagihan usaha. Kas tetap sama.</p>'+select('Faktur asal','previous',start.map(x=>[x.invoice,no(x.invoice)+' · '+rp(x.amount)]))+select('Faktur tujuan','invoice',dues.filter(x=>x.left).map(x=>[x.id,no(x.id)+' · '+rp(x.left)]))+num('Jumlah dipindahkan','amount')+field('Alasan','note','text','','required')+'</div>',d=>save({action:'post',data:{kind:'reallocate',date:S.today,branch:orig.branch,previous:+d.previous,invoice:+d.invoice,source:+v,amount:+d.amount,note:d.note}}))
 }
 if(a==='new')newDoc(v)
 if(a==='doc')showDoc(v)
 if(a==='source'){let [k,id]=v.split(':');newDoc(k,id,S.rows.find(r=>r.id==id)?.branch)}
 if(a==='master')master(v)
 if(a==='addline'){addLine();updateTotal()}
 if(a==='remove'){b.closest('.itemline').remove();updateTotal()}
 if(a==='full'){$('[name=paid]').value=lineValue();updateTotal()}
 if(a==='hide'){hidden=!hidden;view()}
 if(a==='flow')go('transactions','',v)
 if(a==='print')window.print()
 if(a==='bank'){go('cash');bankFilter=v;view()}
 if(a==='location'){loc=v;go('home')}
 if(a==='export')exportCSV()
 if(a==='sku')modal(M.items[v].name,'<p class="muted">Riwayat sampai '+pretty(to)+'</p>'+table(['Tanggal','Dokumen','Kegiatan','>Unit'],S.rows.filter(r=>matchLoc(r)&&r.lines.some(l=>l.sku===v)&&!['order','bill'].includes(r.kind)).reverse().map(r=>tr([pretty(r.date),no(r.id),S.types[r.kind]+' · '+esc(r.branch),(['sale','returnBuy'].includes(r.kind)||r.kind==='count'&&r.data.direction==='out'?'−':r.kind==='move'?'→':'+')+r.lines.find(l=>l.sku===v).qty],'doc',r.id))),true)
 if(a==='today'){to=S.today;from=shift(to,-29);period='30';dlg.close();await load()}
 if(a==='period'){
 setupForm('Pilih periode','<div class="tabs">'+[['7','7 hari terakhir'],['30','30 hari terakhir'],['month','Bulan ini'],['all','Semua waktu']].map(([x,t])=>btn(t,'range',x)).join('')+'</div><div class="fields">'+field('Mulai','start','date',from,'required max="'+S.today+'"')+field('Sampai','end','date',to,'required max="'+S.today+'"')+'</div>',async d=>{if(d.end<d.start||diff(d.end,d.start)>3650)throw Error('Periksa urutan tanggal. Rentang maksimum 10 tahun.');period='custom';from=d.start;to=d.end;await load();dlg.close()},false,'Terapkan')
 }
 if(a==='range'){
 period=v;to=S.today;from=v==='all'?'1900-01-01':v==='month'?to.slice(0,8)+'01':shift(to,1-Number(v));await load();dlg.close()
 }
 if(a==='notifications')modal('Perlu perhatian','<div class="stack">'+box('Persetujuan · '+S.pending.length,'',link('Lihat','go','approval'))+box('Jatuh tempo dalam 7 hari dan terlambat',dueRows(dueList().filter(x=>x.left&&x.due<=shift(to,7))))+box('Persediaan',S.stock.filter(r=>r.qty<=M.items[r.sku].minimum).map(r=>'<button class="row"'+act('sku',r.sku)+'>'+esc(M.items[r.sku].name)+' · '+fmt(r.qty)+' tersisa</button>').join('')||empty('Stok mencukupi'))+'</div>')
 if(a==='profile'||a==='switch'){
 modal('Buku dan pengguna','<div class="stack"><div class="notice">'+esc(M.name)+' · '+esc(S.user)+' · '+S.role+'<br>'+(S.demo?'Data simulasi tersimpan terpisah. Jangan masukkan data pribadi ke mode ini.':'Buku lokal tersimpan pada komputer ini.')+'</div><div class="flex wrap">'+btn(S.demo?'Buka buku perusahaan':'Keluar ke demo',S.demo?'access':'logout','','LogOut','primary')+btn('Pengaturan','go','settings','Settings')+'</div>'+(M.branches.length>1?'<h3>Filter lokasi</h3><div class="tabs">'+btn('Semua cabang','location')+M.branches.map(x=>btn(x,'location',x)).join('')+'</div>':'')+'</div>')
 }
 if(a==='logout'){await api('access',{action:'demo'});await load(true);dlg.close()}
 if(a==='access')await accessForm()
 if(a==='enroll'){
 let data=await api('enroll',{})
 setupForm('Aktifkan autentikasi dua faktor','<div class="stack"><p>Tambahkan kunci berikut ke aplikasi autentikator sebagai TOTP 6 digit, 30 detik. Simpan kunci cadangan secara privat. Tanpa perangkat atau kunci ini, akses tidak dapat dipulihkan dari aplikasi.</p><div class="notice entry">'+esc(data.secret)+'</div>'+field('Kata sandi saat ini','password','password','','required autocomplete="current-password"')+field('Kode 6 digit','code','text','','required inputmode="numeric"')+'</div>',async d=>{await api('enable',{...d,secret:data.secret});await load();dlg.close();toast('Autentikasi dua faktor aktif')})
 }
 if(a==='user')setupForm('Tambah pengguna','<div class="stack">'+field('Nama pengguna','name','text','','required')+field('Kata sandi','password','password','','minlength="12" required autocomplete="new-password"')+select('Peran','role',['Staf','Pembaca','Pemilik'])+'<p class="notice warn">Semua akun dapat membaca seluruh data keuangan, termasuk dana pemilik dan lampiran. Staf hanya mengajukan. Pemilik dapat membukukan langsung dan mengatur akses.</p></div>',d=>save({action:'user',...d}))
 if(a==='toggle'){btnToken=crypto.randomUUID();await save({action:a,name:v})}
 if(a==='age')modal('Umur tagihan per '+pretty(to),table(['Status','Utang','>Piutang'],[['Belum jatuh tempo',-1e6,-1],['Hari ini',0,0],['1–30 hari',1,30],['31–60 hari',31,60],['61–90 hari',61,90],['> 90 hari',91,1e6]].map(([t,lo,hi])=>tr([t,...['Utang','Piutang'].map(s=>rp(sum(dueList().filter(x=>x.side===s&&diff(to,x.due)>=lo&&diff(to,x.due)<=hi),x=>x.left)))]))),true)
 if(['approve','reject','void'].includes(a))setupForm(({approve:'Setujui pengajuan',reject:'Tolak pengajuan',void:'Batalkan catatan'})[a],'<p class="notice warn">'+no(v)+(a==='void'?' akan dikeluarkan dari seluruh saldo periode terbuka. Catatan asal tetap di riwayat. Gunakan hanya untuk salah input, bukan pengembalian dana nyata.':' akan diproses sesuai keputusan Anda.')+'</p>'+(a!=='approve'?field('Alasan','reason','text','','required maxlength="150"'):'')+'<label class="flex vspace"><input type="checkbox" required>Saya sudah memeriksa dokumen ini.</label>',d=>save({action:a,id:+v,...d}),false,'Konfirmasi')
 if(a==='reconcile')reconcile()
 if(['match','unmatch','matchCSV'].includes(a)){
 let bank=$('[name=bank]').value
 let lines=a==='matchCSV'?$$('.import').filter(el=>el.value).map(el=>({bank,ref:el.dataset.ref,amount:+el.dataset.amt,id:+el.value})):[{bank,id:+v,ref:$('#m'+v)?.value||'',amount:S.rows.find(r=>r.id==v).journal[cash+bank]}]
 if(!lines.length)throw Error('Pilih pasangan terlebih dahulu.')
 btnToken=crypto.randomUUID();await save({action:a==='unmatch'?a:'match',lines})
 }
 if(a==='backup')modal('Cadangan lokal','<div class="notice warn">Berkas SQLite memuat semua data dan bukti, termasuk hash kata sandi. Cadangan tidak terenkripsi. Simpan hanya di lokasi privat yang terlindungi.</div><div class="actions"><a class="btn primary" href="/api/backup" download>Unduh cadangan</a></div>')
 if(a==='help')modal('Panduan singkat','<div class="stack"><p>1. Gunakan mode demo untuk berlatih. Klik nama perusahaan untuk membuka buku lokal yang terpisah.</p><p>2. Tambah barang dan rekening lewat Data Utama. Catat saldo awal rekening dan stok awal lewat Transaksi baru.</p><p>3. Untuk pembelian atau penjualan kredit, isi pembayaran awal nol. Buka Utang & Piutang untuk mencatat pelunasan.</p><p>4. Pilih salah satu transaksi untuk melihat jurnal, bukti, alokasi dan dokumen terkait. Rekonsiliasi tersedia di Kas & Bank.</p><p>5. Gunakan Pengaturan untuk cadangan dan akun staf. Aplikasi mencatat uang yang sudah berpindah di luar sistem.</p><div class="notice warn">Versi uji lokal. Jangan masukkan data sensitif atau gunakan sebagai satu-satunya pembukuan.</div></div>')
}
document.addEventListener('click',e=>{let b=e.target.closest('[data-act]');if(b){e.preventDefault();handle(b.dataset.act,b.dataset.v,b).catch(err)}})
document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key.toLowerCase()==='k'&&S&&!dlg.open){e.preventDefault();search()}if(e.key==='Escape')document.body.classList.remove('menuopen')})
document.addEventListener('input',e=>{if(e.target.id==='q'){query=e.target.value;$('#results').innerHTML=results()}})
document.addEventListener('change',e=>{if(e.target.id==='filter'){filter=e.target.value;$('#results').innerHTML=results()}if(e.target.id==='aggregate'){aggregate=e.target.value;draw()}})
load(true).catch(e=>{if(!dlg.open)root.innerHTML='<div class="loading">'+esc(e.message)+'<br>'+btn('Mode demo','logout')+'</div>'})
