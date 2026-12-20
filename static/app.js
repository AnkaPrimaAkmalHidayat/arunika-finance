"use strict";
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)], root=$('#root'),dlg=$('#dialog')
const esc=x=>String(x??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]))
const ic=(n,cl='')=>'<svg aria-hidden="true" class="i '+cl+'" viewBox="0 0 24 24">'+(glyphs[n]||glyphs.CircleHelp)+'</svg>'
const fmt=n=>Math.round(n||0).toLocaleString('id-ID'),rp=n=>(n<0?'−':'')+'Rp'+fmt(Math.abs(n)),signed=n=>(n>0?'+':'')+rp(n), sum=(a,f)=>a.reduce((s,x)=>s+f(x),0)
const pretty=(s,yr=true)=>new Date(s+'T12:00:00').toLocaleDateString('id-ID',{day:'numeric',month:'short',...(yr?{year:'numeric'}:{})})
const shift=(s,n)=>new Date(Date.parse(s)+n*86400000).toISOString().slice(0,10),diff=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000)
const no=i=>'TRX-'+String(i).padStart(4,'0'), empty=t=>'<div class="empty">'+ic('Files')+esc(t||'Belum ada data')+'</div>'
const act=(a,v='')=>' data-act="'+a+'" data-v="'+esc(v)+'"'
const btn=(t,a,v='',i='',c='')=>'<button type="button" class="btn '+c+'"'+act(a,v)+'>'+(i?ic(i):'')+esc(t)+'</button>'
const icon=(i,a,v='',title='')=>'<button type="button" aria-label="'+esc(title||a)+'" title="'+esc(title)+'" class="icon"'+act(a,v)+'>'+ic(i)+'</button>'
const link=(t,a,v='')=>'<button class="link" type="button"'+act(a,v)+'>'+esc(t)+ic('ArrowRight')+'</button>'
const pill=(t,c='')=>'<span class="pill '+c+'">'+esc(t)+'</span>'
const pair=(a,b)=>'<div class="split"><span>'+esc(a)+'</span><b>'+esc(b)+'</b></div>'
const box=(t,html,extra='',c='')=>'<section class="box '+c+'"><div class="boxhead between"><h2>'+esc(t)+'</h2>'+extra+'</div>'+html+'</section>'
const table=(h,rows,c='')=>!rows.length?empty('Tidak ada data yang sesuai'):'<div class="scroll"><table class="'+c+'"><thead><tr>'+h.map((s,i)=>'<th class="'+(s.startsWith('>')?'end ':'')+(c&&i==1?'hide-sm':'')+'">'+esc(s.replace(/^>/,''))+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>'
const tr=(data,a='',v='',cl='')=>'<tr '+(a?'class="click"'+act(a,v):'')+'>'+data.map((x,i)=>'<td class="'+(i===data.length-1?'end ':'')+(cl&&i===1?'hide-sm':'')+'">'+x+'</td>').join('')+'</tr>'
const cash='Kas / ', colors=['#694bef','#24b99e','#ffa960','#80a4ff','#d482db','#57b0db']
const nav=[['Menu utama'],['home','Dasbor','LayoutDashboard'],['transactions','Transaksi','ArrowLeftRight'],['cash','Kas & Bank','Landmark'],['dues','Utang & Piutang','HandCoins'],['Operasional'],['sales','Penjualan','ShoppingBag'],['buys','Pembelian','ShoppingCart'],['stock','Persediaan','Package'],['fund','Dana & Pinjaman','Wallet'],['Manajemen'],['approval','Persetujuan','ClipboardCheck'],['report','Laporan','ChartNoAxesCombined'],['journal','Jurnal Umum','BookOpen'],['master','Data Utama','Layers']]
nav.splice(2,0,['risk','Analisis risiko','TrendingUp'])
const names=Object.fromEntries(nav.map(a=>a.slice(0,2)));names.settings='Pengaturan'
const desc={home:'Pantau kondisi keuangan perusahaan Anda.',transactions:'Telusuri seluruh transaksi yang sudah dibukukan.',cash:'Saldo, mutasi, dan pencocokan rekening perusahaan.',dues:'Pantau tagihan dan catat pelunasan per pihak.',sales:'Penjualan barang, jasa, dan retur pelanggan.',buys:'Dari pesanan pemasok hingga penerimaan faktur.',stock:'Jumlah fisik dan nilai persediaan per lokasi.',fund:'Modal, dana pemilik, pinjaman, dan kasbon karyawan.',approval:'Periksa pengajuan sebelum memengaruhi pembukuan.',report:'Laba rugi, neraca, anggaran, dan proyeksi kas.',journal:'Periksa debit dan kredit setiap dokumen.',master:'Kelola barang, pihak, rekening, dan cabang.',settings:'Kelola buku, akses pengguna, cadangan, dan riwayat.'}
let S,M,page='home',from,to,period='30',tab='',query='',filter='',loc='',timer,hidden=false,aggregate='day',bankFilter='',btnToken='',busy=false
desc.risk='Prioritas penagihan dan ketahanan kas seluruh perusahaan.'
let admin=()=>S.role==='Pemilik',write=()=>S.role!=='Pembaca'
function toast(t){clearTimeout(timer);$('#toast').textContent=t;$('#toast').hidden=false;timer=setTimeout(()=>$('#toast').hidden=true,3600)}
function modal(title,body,wide=false){dlg.className=wide?'wide':'';dlg.innerHTML='<div class="dlghead between"><h2>'+esc(title)+'</h2>'+icon('X','close','','Tutup')+'</div><div class="dlgbody">'+body+'<div class="error"></div></div>';if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
function err(e){let t=e.message||String(e); if(dlg.open&&$('.error')){$('.error').textContent=t;$('.error').scrollIntoView({block:'nearest'})}else toast(t)}
async function api(path,payload,file){
 let opt={headers:{'X-App':'Arunika'}}
 if(S&&path!=='access'&&!path.startsWith('state'))opt.headers['X-Book']=S.demo?'demo':'local-'+encodeURIComponent(S.user)
 if(payload){opt.method='POST';if(file){opt.body=new FormData();opt.body.set('proof',file);opt.body.set('payload',JSON.stringify(payload))}else{opt.headers['Content-Type']='application/json';opt.body=JSON.stringify(payload)}}
 let r=await fetch('/api/'+path,opt);let j=await r.json().catch(()=>({error:'Gagal membaca data. Coba lagi.'}))
 if(!r.ok){if(r.status===401){root.innerHTML='';dlg.close();await accessForm()}throw Error(j.error)}
 return j
}
async function load(reset=false){
 if(typeof clearRisk==='function')clearRisk()
 let old=S;S=await api('state'+(to&&!reset?'?until='+to:''));M=S.meta;if(old&&old.demo!==S.demo)reset=true
 if(!from||reset){period='30';to=S.today;from=shift(to,-29);loc='';page='home';tab='';query='';filter='';bankFilter=''}
 render()
}
function go(name,t='',f=''){
 if(page==='risk'&&name!=='risk')clearRisk()
 if(name==='risk'&&(loc||to!==S.today)){loc='';to=S.today;from=shift(to,-29);period='30';dlg.close();document.body.classList.remove('menuopen');load().then(()=>go('risk',t)).catch(err);return}
 page=name;tab=t;filter=f;query='';bankFilter='';dlg.close();document.body.classList.remove('menuopen');render();window.scrollTo(0,0)
}
function options(list,val=''){return list.map(x=>{let [id,label]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(id)+'" '+(String(id)===String(val)?'selected':'')+'>'+esc(label)+'</option>'}).join('')}
function matchLoc(x){return !loc||x.branch===loc||x.data?.toBranch===loc}
function rows(){return S.rows.filter(x=>x.date>=from&&matchLoc(x)).reverse()}
function dueList(){return S.due.filter(matchLoc).sort((a,b)=>a.due.localeCompare(b.due))}
function duration(){return period==='30'?'30 hari terakhir':period==='7'?'7 hari terakhir':period==='month'?'Bulan ini':period==='all'?'Semua waktu':pretty(from,false)+' – '+pretty(to,false)}
function periodBtn(){return '<button class="btn"'+act('period')+'>'+ic('CalendarDays')+esc(duration())+ic('ChevronDown')+'</button>'}
function totalBal(a){return S.balances[a]||0}
function bankbal(b){return totalBal(cash+b)}
function flow(r){return r.kind==='opening'?0:r.flow}
function render(){
 const hot=dueList().filter(x=>x.left&&x.due<=shift(to,7)).length+S.pending.length
 let initials=(S.demo?'Aditya Pratama':S.user).split(' ').map(x=>x[0]).join('').toUpperCase().slice(0,2)
 let ns=$('nav')?.scrollTop||0
 const side=([k,t,i])=>!t?'<div class="section">'+k.toUpperCase()+'</div>':'<button class="nav '+(page===k?'active':'')+'"'+act('go',k)+'>'+ic(i)+t+(k==='approval'&&S.pending.length?'<span class="tag push">'+S.pending.length+'</span>':'')+'</button>'
 const create=({sales:'sale',buys:'buy',dues:tab==='Piutang'?'ar':'ap',fund:'capital',cash:'in',stock:'buy'})[page]||'in'
 let buttons=['settings','master','approval','risk'].includes(page)?'':(page==='stock'||page==='dues'?'':periodBtn())+(page==='report'||page==='journal'?btn('Cetak','print','','Printer','primary'):write()?page==='stock'?btn('Tambah barang','master','items','Plus','primary'):btn('Transaksi baru','new',create,'Plus','primary'):'')
 root.innerHTML='<div class="backdrop"'+act('menu')+'></div><aside><button class="brand"'+act('go','home')+'><img src="/static/mark.svg" alt="">Arunika</button><button class="company"'+act('switch')+'><span class="square">'+ic('Building2')+'</span><div class="grow"><b>'+esc(M.name)+'</b><small>'+esc(loc||'Kantor pusat')+'</small></div>'+ic('ChevronDown')+'</button><nav>'+nav.map(side).join('')+'</nav><div class="foot">'+side(['settings','Pengaturan','Settings'])+sideHelp()+'</div></aside><main><header class="top"><button class="mobile icon"'+act('menu')+'>'+ic('Menu')+'</button><button class="search"'+act('search')+'>'+ic('Search')+'<span>Cari transaksi, kontak, barang...</span><kbd>Ctrl K</kbd></button><button class="tag push '+(S.demo?'':'mint')+'"'+act('switch')+'><span class="dot"></span>'+(S.demo?'Mode demo':'Buku lokal')+'</button><button class="icon '+(hot?'hot':'')+'" aria-label="Pemberitahuan"'+act('notifications')+'>'+ic('Bell')+'</button><button class="user flex"'+act('profile')+'><span class="avatar">'+esc(initials)+'</span><div><b>'+esc(S.demo?'Aditya Pratama':S.user)+'</b><br><small>'+S.role+'</small></div>'+ic('ChevronDown')+'</button></header><div class="content"><div class="head between"><div><h1>'+(page==='home'?'Ringkasan keuangan':names[page])+'</h1><p class="muted">'+desc[page]+'</p></div><div class="flex">'+buttons+'</div></div>'+(to!==S.today?'<div class="notice between">Posisi historis hingga '+pretty(to)+btn('Kembali ke hari ini','today','','','small')+'</div><br>':'')+(loc?'<div class="notice between">Cabang '+esc(loc)+' · Saldo bank dan neraca tetap seluruh perusahaan.'+btn('Semua cabang','location','','','small')+'</div><br>':'')+'<div id="view"></div></div></main>'
 if(!admin()&&!S.preview)$('nav [data-v=risk]')?.remove()
 $('nav').scrollTop=ns;view()
}
function sideHelp(){return '<button class="nav"'+act('help')+'>'+ic('CircleHelp')+'Panduan</button>'}
function view(){
 let v=$('#view')
 if(page==='home')v.innerHTML=dashboard()
 else if(page==='risk'){riskPage();return}
 else if(page==='dues')v.innerHTML=dues()
 else if(page==='stock')v.innerHTML=stock()
 else if(page==='master')v.innerHTML=masters()
 else if(page==='report')v.innerHTML=report()
 else if(page==='settings')v.innerHTML=settings()
 else if(page==='approval')v.innerHTML=approvals()
 else v.innerHTML=entries()
 if($('#chart'))draw()
}
const tabs=values=>'<div class="tabs">'+values.map((t,i)=>btn(t,'tab',t,'',tab===t||!tab&&!i?'active':'')).join('')+'</div>'
function transactions(list,mini=false){
 return table(mini?['Transaksi','Tanggal','>Nominal']:['Dokumen','Transaksi','Tanggal','Pihak','Rekening','>Nilai'],list.map(r=>{
 let cls=r.flow>0?'mint':r.flow<0?'peach':'',amount=r.flow&&r.kind!=='transfer'?signed(r.flow):rp(r.amount)
 let label='<div class="flex"><span class="doticon '+cls+'">'+ic(r.flow>0?'ArrowDownLeft':r.flow<0?'ArrowUpRight':'ArrowRightLeft')+'</span><div><b class="ell">'+esc(mini?(r.note||S.types[r.kind]):S.types[r.kind])+'</b><div class="sub ell">'+esc(mini?r.party||r.data.bank||no(r.id):r.note||r.ref||r.branch)+'</div></div></div>'
 let val='<b class="'+(cls==='mint'?'green':cls?'red':'')+'">'+amount+'</b>'
 return tr(mini?[label,pretty(r.date),val]:[no(r.id),label,pretty(r.date),esc(r.party||'—'),esc(Object.keys(r.journal).filter(a=>a.startsWith(cash)).map(a=>a.slice(6)).join(' → ')||'—'),val],'doc',r.id,mini)
 }),mini?'mini':'')
}
function dueRows(list){
 return list.map(r=>{let days=diff(r.due,to)
 return '<button class="row click"'+act('doc',r.id)+'><div class="grow"><b class="ell">'+esc(r.party)+'</b><small>'+r.side+' · '+pretty(r.due)+'</small></div><div class="end"><b>'+rp(r.left)+'</b><small class="'+(days<=0?'red':'')+'">'+(days<0?'Terlambat '+(-days)+' hari':days===0?'Hari ini':days+' hari lagi')+'</small></div></button>'}).join('')||empty('Semua tagihan sudah lunas')
}
function dashboard(){
 let all=rows(), days=diff(to,from)+1, prev=S.rows.filter(x=>matchLoc(x)&&x.date<from&&x.date>=shift(from,-Math.min(days,36500)))
 const vals=a=>[sum(a,x=>Math.max(0,flow(x))),-sum(a,x=>Math.min(0,flow(x))),sum(a,flow)]
 let values=vals(all),last=vals(prev),total=sum(M.banks,bankbal)
 const wave='<svg class="wave" viewBox="0 0 210 145" preserveAspectRatio="none">'+Array.from({length:24},(_,i)=>'<path d="M '+(-80+i*6)+' 169 Q 74 '+(75+i*5)+' 130 '+(77+i*3)+' T '+(164+i*5)+' -24" stroke="white" opacity=".16" fill="none" stroke-width=".9"/>').join('')+'</svg>'
 let cards='<button class="card hero"'+act('go','cash')+'>'+wave+'<div class="label flex"><span class="square">'+ic('Wallet')+'</span>Total saldo<span class="push" role="button" title="Sembunyikan saldo" '+act('hide')+'>'+ic(hidden?'EyeOff':'Eye')+'</span></div><strong>'+(hidden?'Rp •••••••':rp(total))+'</strong><div class="sub flex">'+M.banks.length+' akun kas & bank '+ic('ChevronRight')+'</div></button>'
 values.forEach((n,i)=>{
 let delta=last[i]?100*(n-last[i])/Math.abs(last[i]):null
 let equal=delta===null||period==='all'
 let tag=equal?'<span>'+esc(duration())+'</span>':'<span class="flex badge '+((delta>=0)!==(i===1)?'green':'red')+'">'+ic(delta>=0?'TrendingUp':'TrendingDown')+' '+Math.abs(delta).toLocaleString('id-ID',{maximumFractionDigits:1})+'%</span> <span class="compare">vs periode lalu</span>'
 cards+='<button class="card"'+act('flow',['plus','minus','net'][i])+'><div class="label flex"><span class="square '+['mint','peach','blue'][i]+'">'+ic(['ArrowDownLeft','ArrowUpRight','ChartNoAxesCombined'][i])+'</span>'+['Kas masuk','Kas keluar','Arus kas bersih'][i]+'</div><strong>'+rp(n)+'</strong><div class="sub flex">'+tag+'</div></button>'
 })
 let totalBox='<div class="ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" stroke="#f2f2f8" fill="none" stroke-width="13"/>'
 let offset=0
 M.banks.forEach((b,i)=>{let pct=bankbal(b)/(total||1)*100
 if(pct)totalBox+='<circle cx="60" cy="60" r="50" fill="none" stroke="'+colors[i%6]+'" stroke-width="13" pathLength="100" stroke-dasharray="'+Math.max(0.1,pct-.7)+' 100" stroke-dashoffset="'+(-offset)+'"/>';offset+=pct})
 totalBox+='</svg><span><strong>'+M.banks.length+'</strong><span class="muted">Akun aktif</span></span></div><div class="bankrows">'+M.banks.map((b,i)=>'<button class="between click"'+act('bank',b)+'><span class="flex"><i class="dot" style="color:'+colors[i%6]+'"></i>'+esc(b)+'</span><b>'+(hidden?'••••••':rp(bankbal(b)))+'</b></button>').join('')+'</div>'
 return '<div class="cards">'+cards+'</div><div class="grid">'+box('Arus kas','<div class="legend flex"><span class="flex"><i class="dot" style="color:#694bef"></i>Kas masuk</span><span class="flex"><i class="dot" style="color:#23b899"></i>Kas keluar</span></div><div class="chart" id="chart"></div>','<select class="chartbtn" id="aggregate">'+options([['day','Harian'],['week','Mingguan'],['month','Bulanan']],aggregate)+'</select>')+box('Saldo per akun',totalBox,icon('ArrowUpRight','go','cash','Lihat kas dan bank'))+'</div><div class="grid">'+box('Transaksi terbaru',transactions(all.slice(0,6),true),link('Lihat semua','go','transactions'))+box('Jatuh tempo',dueRows(dueList().filter(r=>r.left).slice(0,5)),link('Lihat semua','go','dues'))+'</div>'
}
function draw(){
 let el=$('#chart');if(!el)return
 let w=el.clientWidth-(innerWidth<550?14:36),h=innerWidth>1500?264:innerWidth<550?198:235,l=w<440?43:53,end=w-14,b=h-30
 let n=diff(to,from)+1,step=aggregate==='day'?1:aggregate==='week'?7:30
 if(period==='all')n=diff(to,S.rows[0]?.date||to)+1;if(n>450&&aggregate==='day')step=Math.ceil(n/210)
 let begin=shift(to,1-n), buckets=[]
 for(let t=begin;t<=to;){let stop=aggregate==='month'?new Date(Date.UTC(+t.slice(0,4),+t.slice(5,7),0)).toISOString().slice(0,10):shift(t,step-1)
 if(stop>to)stop=to;buckets.push({t,stop,a:0,b:0});t=shift(stop,1)}
 rows().forEach(r=>{let o=buckets.find(x=>x.t<=r.date&&x.stop>=r.date);if(o){o.a+=Math.max(0,flow(r));o.b-=Math.min(0,flow(r))}})
 if(buckets.length<2)buckets.unshift({t:begin,stop:begin,a:0,b:0})
 let max=Math.max(100,...buckets.flatMap(o=>[o.a,o.b])), base=10**Math.floor(Math.log10(max/4)),unit=Math.ceil(max/4/base)*base
 let x=i=>l+(end-l)*i/(buckets.length-1),y=v=>b-(b-14)*v/(unit*4)
 let svg='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Grafik kas masuk dan keluar">'
 const txt=(x,y,s,an='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+an+'" fill="#8a8ea3" font-size="11">'+s+'</text>'
 for(let i=0;i<=4;i++){let v=unit*i;svg+='<path d="M'+l+' '+y(v)+' H'+end+'" stroke="#e7e8f0" stroke-dasharray="4 4"/>'+txt(l-10,y(v)+4,(v>=1e9?v/1e9+' M':v>=1e6?v/1e6+' jt':v>=1000?v/1000+' rb':v),'end')}
 let ticks=Math.min(buckets.length-1,w<490?3:6)
 for(let i=0;i<=ticks;i++){let j=Math.round(i*(buckets.length-1)/ticks);svg+=txt(x(j),b+22,pretty(buckets[j].t,false),i===ticks?'end':'middle')}
 for(let [key,col] of [['a','#694bef'],['b','#1bb798']]){
 let d='M'+x(0)+' '+y(buckets[0][key])
 for(let i=1;i<buckets.length;i++){let mid=(x(i)+x(i-1))/2;d+=' C '+mid+' '+y(buckets[i-1][key])+' '+mid+' '+y(buckets[i][key])+' '+x(i)+' '+y(buckets[i][key])}
 svg+='<defs><linearGradient id="'+key+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+col+'" stop-opacity=".17"/><stop offset="1" stop-color="'+col+'" stop-opacity=".005"/></linearGradient></defs><path d="'+d+' L'+end+' '+b+' H'+l+' Z" fill="url(#'+key+')"/><path d="'+d+'" stroke="'+col+'" stroke-width="2.7" stroke-linecap="round" fill="none"/>'
 }
 el.innerHTML=svg+'<g id="focus"></g></svg><div hidden class="tip"></div>'
 el.onpointermove=e=>{let pos=e.clientX-el.firstChild.getBoundingClientRect().left;let i=Math.max(0,Math.min(buckets.length-1,Math.round((pos-l)/(end-l)*(buckets.length-1)))),o=buckets[i]
 $('#focus').innerHTML='<path d="M'+x(i)+' 10V'+b+'" stroke="#b4adce" stroke-dasharray="4 3"/>'+['a','b'].map((k,j)=>'<circle cx="'+x(i)+'" cy="'+y(o[k])+'" fill="'+['#694bef','#1bb798'][j]+'" stroke="white" stroke-width="2" r="5"/>').join('')
 let tip=$('.tip');tip.hidden=false;tip.style.left=Math.max(5,pos+(pos>w-180?-154:32))+'px';tip.innerHTML=pretty(o.t)+(o.stop!==o.t?' – '+pretty(o.stop,false):'')+'<br>Masuk '+rp(o.a)+'<br>Keluar '+rp(o.b)}
 el.onpointerleave=()=>{$('#focus').innerHTML='';$('.tip').hidden=true}
}
window.addEventListener('resize',draw)

const related=r=>[r.party,r.note,r.ref,r.branch,S.types[r.kind],no(r.id),r.data.bank,...r.lines.map(l=>l.sku+' '+M.items[l.sku]?.name)].join(' ').toLowerCase()
const groupTypes={sales:['sale','returnSale','ar','receive','depositIn'],buys:['order','goods','bill','buy','returnBuy','pay','depositOut','ap'],fund:['capital','ownerIn','ownerOut','bail','ownerPay','loan','lend','employee','advance','expense','reimburse']}
function selected(){
 let list=rows()
 if(page==='cash')list=list.filter(r=>Object.keys(r.journal).some(a=>a.startsWith(cash))&&(!bankFilter||r.journal[cash+bankFilter]))
 if(groupTypes[page])list=list.filter(r=>groupTypes[page].includes(r.kind))
 return list.filter(r=>(!filter||(filter==='plus'?flow(r)>0:filter==='minus'?flow(r)<0:filter==='net'?flow(r)!==0:r.kind===filter))&&related(r).includes(query.toLowerCase()))
}
function tool(){return '<div class="tool"><input type="search" placeholder="Cari transaksi..." id="q" value="'+esc(query)+'"><select id="filter">'+options([['','Semua jenis'],['plus','Kas masuk'],['minus','Kas keluar'],['net','Arus eksternal'],...(groupTypes[page]||Object.keys(S.types)).map(k=>[k,S.types[k]])],filter)+'</select>'+btn('Ekspor CSV','export','','Download')+'</div>'}
function entries(){
 let intro=''
 if(page==='cash'){
 intro='<div class="tabs">'+btn('Semua akun','bank','', '',!bankFilter?'active':'')+M.banks.map(b=>btn(b+' · '+rp(bankbal(b)),'bank',b,'',bankFilter===b?'active':'')).join('')+'</div>'+(write()?'<div class="tabs">'+['in','out','transfer'].map(k=>btn(S.types[k],'new',k,'Plus')).join('')+(admin()?btn('Rekonsiliasi','reconcile','','CheckCheck')+btn('Tambah rekening','master','banks','Plus'):'')+'</div>':'')
 }
 if(groupTypes[page]&&write())intro+='<div class="tabs">'+groupTypes[page].filter(k=>!['ar','ap'].includes(k)).map(k=>btn(S.types[k],'new',k,'','small')).join('')+'</div>'
 if(page==='buys'){
 let open=S.orders.filter(x=>matchLoc(x)&&x.lines.some(l=>l.left))
 if(open.length)intro+=box('Menunggu penerimaan atau faktur',open.map(x=>'<div class="row between"><span>'+no(x.id)+' · '+esc(x.party)+' · '+sum(x.lines,l=>l.left)+' unit</span>'+(write()?btn(x.kind==='order'?'Terima barang':'Catat faktur','source',(x.kind==='order'?'goods':'bill')+':'+x.id,'','small'):'')+'</div>').join(''))+'<br>'
 }
 if(page==='fund')intro+=box('Saldo terbuka',dueRows(dueList().filter(d=>d.left&&['Karyawan','Dinas','Pinjaman','Pemilik'].includes(d.group))))+'<br>'
 return intro+'<section class="box">'+tool()+'<div id="results">'+results()+'</div></section>'
}
function results(){
 let list=selected()
 if(page==='journal')return table(['Tanggal','Dokumen','Akun','Debit','>Kredit'],list.flatMap(r=>Object.entries(r.journal).map(([a,n])=>tr([pretty(r.date),no(r.id),esc(a),n>0?rp(n):'—',n<0?rp(-n):'—'],'doc',r.id))))
 if(page==='cash')return table(['Tanggal','Transaksi','Akun','Status','>Mutasi'],list.flatMap(r=>Object.entries(r.journal).filter(([a])=>a.startsWith(cash)&&(!bankFilter||a===cash+bankFilter)).map(([a,n])=>tr([pretty(r.date),esc(S.types[r.kind]),esc(a.slice(6)),S.matches.some(x=>x.doc===r.id&&x.bank===a.slice(6))?pill('Cocok','mint'):pill('Belum cocok','subtle'),signed(n)],'doc',r.id))))
 return transactions(list)
}
function metric(t,val,sub=''){return '<div class="box block"><div class="muted">'+esc(t)+'</div><b class="metric">'+esc(val)+'</b><div class="sub">'+esc(sub)+'</div></div>'}
function dues(){
 let all=dueList(),list=all.filter(x=>(!tab||tab==='Semua'||x.side===tab||tab==='Terlambat'&&x.due<to||tab==='Lunas'&&!x.left)&&(tab==='Lunas'||x.left))
 return '<div class="three">'+['Utang','Piutang','Terlambat'].map(t=>metric(t,rp(sum(all.filter(x=>t==='Terlambat'?x.due<to:t===x.side),x=>x.left)),'Per '+pretty(to))).join('')+'</div>'+tabs(['Semua','Utang','Piutang','Terlambat','Lunas'])+(write()?'<div class="tabs">'+['pay','receive','apply','ownerPay'].map(k=>btn(S.types[k],'new',k,'Plus')).join('')+'</div>':'')+box('Kartu tagihan',table(['Dokumen','Pihak','Jenis','Jatuh tempo','Status','Awal','>Sisa'],list.map(x=>{
 let n=diff(to,x.due);return tr([no(x.id),esc(x.party),x.side+' · '+x.group,pretty(x.due),!x.left?pill('Lunas','mint'):n>0?pill(n+' hari terlambat','peach'):pill(x.amount!==x.left?'Sebagian':'Terbuka'),rp(x.amount),rp(x.left)],'doc',x.id)
 })),btn('Umur tagihan','age','','Clock3','small'))
}
function stock(){
 const items=(loc?[loc]:M.branches).flatMap(b=>Object.entries(M.items).map(([sku,item])=>({sku,...item,branch:b,qty:0,value:0,...S.stock.find(x=>x.branch===b&&x.sku===sku)})))
 return '<div class="three">'+metric('Nilai persediaan',rp(sum(items,x=>x.value)))+metric('Jenis barang',Object.keys(M.items).length)+metric('Di batas minimum',items.filter(x=>x.qty<=x.minimum).length,'Per lokasi')+'</div>'+(write()?'<div class="tabs">'+['stockOpen','buy','sale','count',...(M.branches.length>1?['move']:[])].map(k=>btn(S.types[k],'new',k,'Plus')).join('')+'</div>':'')+box('Kartu stok',table(['Barang','Lokasi','Jumlah','Biaya rata-rata','Status','>Nilai'],items.map(r=>tr(['<b>'+esc(r.name)+'</b><small>'+esc(r.sku)+'</small>',esc(r.branch),fmt(r.qty)+' '+esc(r.unit),rp(r.value/(r.qty||1)),r.qty<=r.minimum?pill('Stok rendah','gold'):pill('Tersedia','mint'),rp(r.value)],'sku',r.sku))))
}
function masters(){
 let batches=[['items','Barang',Object.entries(M.items).map(([k,v])=>k+' · '+v.name+' ('+v.unit+')')],['parties','Pihak',parties()],['banks','Rekening',M.banks],['branches','Cabang',M.branches]]
 return '<div class="two">'+batches.map(([k,t,l])=>box(t+' ('+l.length+')',l.map(s=>'<div class="row">'+esc(s)+'</div>').join('')||empty(),(admin()||write()&&['items','parties'].includes(k))?btn('Tambah','master',k,'Plus','small'):'')).join('')+'</div>'
}
function parties(){return [...new Set([...M.parties,...S.rows.flatMap(r=>[r.party,r.data.owner]).filter(Boolean)])].sort()}
function report(){
 let a=rows(),v=k=>sum(a,x=>x.journal[k]||0),gain=-v('Penjualan')-v('HPP'),net=gain-v('Beban')-v('Pendapatan lain'),money=sum(M.banks,bankbal)
 let assets=money+totalBal('Piutang')+totalBal('Persediaan'),profit=-['Penjualan','HPP','Beban','Pendapatan lain'].reduce((a,k)=>a+totalBal(k),0)
 const panel=(t,ar)=>box(t,'<div class="pad">'+ar.map(([l,n])=>pair(l,rp(n))).join('')+'</div>')
 let month=to.slice(0,7),ex=sum(S.rows.filter(x=>x.date.startsWith(month)),x=>x.journal.Beban||0)
 let plans=dueList().filter(r=>r.left)
 return '<div class="notice">Periode '+pretty(from)+' – '+pretty(to)+'. Neraca dan anggaran mencakup seluruh perusahaan. Proyeksi mengasumsikan tagihan usaha dibayar sesuai jatuh tempo.</div><br><div class="two">'+panel('Laba rugi',[['Penjualan bersih',-v('Penjualan')],['Harga pokok',v('HPP')],['Laba kotor',gain],['Pendapatan lain',-v('Pendapatan lain')],['Beban',v('Beban')],['Hasil periode',net]])+panel('Neraca per '+pretty(to),[['Kas dan bank',money],['Piutang dan uang muka',totalBal('Piutang')],['Persediaan',totalBal('Persediaan')],['Total aset',assets],['Utang termasuk penerimaan',-totalBal('Utang')-totalBal('Barang belum ditagih')],['Modal dan saldo awal',-totalBal('Modal')-totalBal('Ekuitas awal')],['Hasil kumulatif',profit],['Liabilitas dan ekuitas',profit-totalBal('Modal')-totalBal('Ekuitas awal')-totalBal('Utang')-totalBal('Barang belum ditagih')]])+panel('Arus kas eksternal',[['Masuk',sum(a,r=>Math.max(0,flow(r)))],['Keluar',-sum(a,r=>Math.min(0,flow(r)))],['Bersih',sum(a,flow)]])+panel('Anggaran beban · '+month,[['Pagu',M.budget],['Realisasi',ex],['Sisa',M.budget-ex]])+panel('Proyeksi saldo kas',[7,30,90].map(n=>[n+' hari',money+sum(plans.filter(r=>!['Uang muka','Dinas'].includes(r.group)&&r.due<=shift(to,n)),r=>r.left*(r.side==='Piutang'?1:-1))]))+panel('Saldo per akun',M.banks.map(b=>[b,bankbal(b)]))+'</div>'
}
function approvals(){
 return tabs(['Diajukan','Ditolak dan dibatalkan'])+box('Dokumen',table(['Dokumen','Transaksi','Tanggal','Pembuat','>Status'],(tab==='Ditolak dan dibatalkan'?S.voided:S.pending).map(x=>tr([no(x.id),S.types[x.data.kind],pretty(x.data.date),esc(x.author),pill(({pending:'Menunggu',denied:'Ditolak',void:'Dibatalkan'})[x.status])],'doc',x.id))))
}
function settings(){
 return '<div class="stack">'+box('Buku aktif','<div class="pad">'+pair('Nama',M.name)+pair('Pengguna',S.user+' · '+S.role)+pair('Terkunci sampai',M.closed||'Belum dikunci')+pair('Anggaran bulanan',rp(M.budget))+(!S.demo?pair('Autentikasi dua faktor',S.otp?'Aktif':'Belum aktif'):'')+'<div class="flex wrap vspace">'+btn(S.demo?'Buka buku perusahaan':'Keluar ke demo','switch','','LogOut')+(!S.demo&&!S.otp?btn('Aktifkan 2FA','enroll','','ShieldCheck'):'')+(admin()?btn('Ubah nama','master','name')+btn('Anggaran','master','budget')+btn('Kunci periode','master','closed','LockKeyhole')+btn('Unduh cadangan','backup','','Download'):'')+'</div></div>')+(admin()?box('Pengguna',S.demo?'<div class="pad muted">Akun tambahan tersedia di buku perusahaan. Data demo terpisah.</div>':S.users.map(u=>'<div class="row between"><b>'+esc(u.name)+' · '+u.role+'</b>'+(u.name!==S.user?btn(u.active?'Nonaktifkan':'Aktifkan','toggle',u.name,'','small'):pill('Anda'))+'</div>').join(''),!S.demo?btn('Tambah pengguna','user','','UserPlus','small'):'')+box('Riwayat tindakan',table(['Waktu','Pengguna','Aktivitas','>Rincian'],S.audit.map(x=>tr([x.at.replace('T',' '),esc(x.actor),esc(x.action),esc(x.detail)])))):'')+'</div>'
}
