"use strict";
let qualitySide='ar',riskData=null, riskSeq=0, scenario, lab=false, snapshot=false, riskFilter=''
const riskTabs=['Ringkasan','Piutang','Utang perusahaan','Simulasi kas','Anomali','Evaluasi ML','Riwayat']
function defaults(){return {horizon:30,share:100,delay:0,extra:0,day:7}}
function clearRisk(){riskSeq++;riskData=null;scenario=defaults();qualitySide='ar';lab=false;snapshot=false;riskFilter=''}
const pct=p=>p==null?'—':(p*100).toLocaleString('id-ID',{maximumFractionDigits:1})+'%'
const stages={'-1':'Saat dicatat','0':'Jatuh tempo','10':'10 hari lewat','20':'20 hari lewat'}
function statusTag(s){return pill(s,({'Lewat batas':'peach','Prioritas':'peach','Pantau':'gold','Rutin':'mint','Riwayat minim':'subtle'})[s])}
const rbtn=(label,op,v='',i='',c='')=>btn(label,'risk-'+op,v,i,c)
function switchTab(t){tab=t;riskPage();window.scrollTo(0,0)}
async function riskPage(){
 if(page!=='risk')return
 const root=$('#view'), top=$('.head>.flex')
 if(!admin()&&!S.preview){root.innerHTML=empty('Analisis terbatas untuk pemilik.');return}
 if(!riskData){
   let ticket=++riskSeq
   root.innerHTML='<section class="box block loading">Mengolah riwayat pembayaran secara lokal…</section>'
   top.innerHTML=''
   try{
     const data=S.preview?(lab?S.practice:S.risk):await api('risk'+(lab?'?practice=1':''))
     if(ticket!==riskSeq||page!=='risk')return
     riskData=data;scenario=defaults()
   }catch(e){if(ticket===riskSeq)root.innerHTML=empty(e.message)+rbtn('Coba lagi','refresh');return}
 }
 let d=riskData
 top.innerHTML=(S.demo?rbtn(lab?'Kembali ke data demo':'Coba simulasi ML','lab','','Layers',lab?'':'primary'):'')+
   (!S.preview&&!lab?rbtn('Muat ulang','refresh','','RefreshCw')+rbtn('Simpan hasil','save','','History',S.demo?'':'primary'):'')
 const sections=riskTabs.filter(t=>!(t==='Riwayat'&&(S.preview||lab)))
 const idx=sections.indexOf(tab)
 let content=[overview,receivables,payables,simulation,flags,quality,historyPanel][Math.max(0,idx)](d)
 root.innerHTML='<div class="risk">'+(lab?'<div class="risk-hint lab">'+ic('Layers')+'<div><b>Laboratorium ML · data sintetis</b> &nbsp; Seluruh angka di tab ini berasal dari buku latihan fiktif. Hasil ini tidak mengukur kinerja pada pelanggan Anda.</div></div>':'')+
 '<div class="between wrap risknav">'+tabs(sections)+'<div class="muted sub">Posisi '+pretty(d.asof)+'</div></div>'+content+'</div>'
 if($('#riskPlot'))drawRisk()
}
function simulate(d,opt=scenario){
 const series=Array.from({length:opt.horizon+1},(_,i)=>({i,date:shift(d.asof,i),in:0,out:0,details:[]}))
 let held=0;let late=0
 for(let r of d.schedule){
  let credit=r.side==='Piutang',day=diff((credit&&r.expected)||r.due,d.asof)
  if(credit&&day<=0&&!r.expected){held+=r.amount;continue}
  if(!credit&&day<0)late+=r.amount
  day=credit?day+opt.delay:Math.max(0,day)
  if(day>opt.horizon||day<0)continue
  const amount=credit?Math.round(r.amount*opt.share/100):r.amount
  series[day][credit?'in':'out']+=amount
  if(amount)series[day].details.push({name:r.party,id:r.id,amount:credit?amount:-amount})
 }
 if(opt.extra&&opt.day<=opt.horizon){
   series[opt.day].out+=opt.extra
   series[opt.day].details.push({name:'Biaya simulasi',amount:-opt.extra})
 }
 let bal=d.balance,min=bal,first=null,totalIn=0,totalOut=0
 for(let r of series){
   totalIn+=r.in;totalOut+=r.out;bal+=r.in-r.out;r.bal=bal
   if(bal<min)min=bal
   if(first===null&&bal<0)first=r.date
 }
 return {series,min,first,bal,held,totalIn,totalOut,late}
}
const moneyCard=(label,value,icn,cl,sub)=>'<div class="box moneyCard"><div class="flex"><span class="square '+cl+'">'+ic(icn)+'</span>'+esc(label)+'</div><strong>'+esc(value)+'</strong><small>'+esc(sub)+'</small></div>'
function riskCards(d,x){
 let overdue=d.items.filter(r=>r.age>=30),focus=d.items.filter(r=>['Prioritas','Lewat batas'].includes(r.status))
 return '<div class="cards">'+moneyCard('Piutang usaha',rp(sum(d.items,r=>r.left)),'HandCoins','blue',d.items.length+' faktur terbuka')+
 moneyCard('Perlu ditinjau',rp(sum(focus,r=>r.left)),'Clock3','peach',overdue.length+' faktur lewat ≥ 30 hari')+
 moneyCard('Saldo akhir',rp(x.bal),'Wallet','',scenario.horizon+' hari ke depan')+
 moneyCard('Kekurangan terbesar',rp(Math.max(0,-x.min)),'TrendingDown',x.first?'peach':'mint',x.first?'Mulai '+pretty(x.first):'Tanpa saldo negatif')+'</div>'
}
function plotBox(){
 return box('Proyeksi saldo harian','<div class="pad"><div class="flex wrap rlegend"><span><i class="dot purple"></i> Skenario terpilih</span><span><i class="dot" style="color:#e39a37"></i> Tanpa penerimaan</span></div><div id="riskPlot"></div><div id="riskDay"></div></div>',
 '<div class="segments">'+[7,30,90].map(n=>rbtn(n+' H','period',n,'',scenario.horizon===n?'small active':'small')).join('')+'</div>')
}
function riskNote(d){
 return '<div class="risk-hint">'+ic('Info')+'<div><b>'+(!d.model.ready?'Indikator berbasis aturan. ':'Model aktif pada tahap yang lolos uji. ')+'</b>'+(!d.model.ready?esc(d.model.reason)+' ':'')+fmt(d.model.count)+' faktur memiliki hasil 30 hari. Model menilai sisa tagihan pada hari ke-30 setelah jatuh tempo. Keputusan tetap pada tim keuangan.</div>'+(tab==='Evaluasi ML'?'':link('Evaluasi','risk-tab','Evaluasi ML'))+'</div>'
}
function overview(d){
 let x=simulate(d)
 return riskCards(d,x)+'<div class="grid riskgrid">'+plotBox()+
 box('Fokus penagihan',d.items.slice(0,4).map(r=>'<button class="row click"'+act('risk-item',r.id)+'><div class="grow"><b class="ell">'+esc(r.party)+'</b><small>'+no(r.id)+' · '+(r.age>0?r.age+' hari terlambat':pretty(r.due,false))+'</small></div><div class="end"><b>'+rp(r.left)+'</b>'+statusTag(r.status)+'</div></button>').join('')||empty('Tidak ada faktur usaha terbuka.'),link('Semua','risk-tab','Piutang'))+'</div>'+
 '<div class="two">'+box('Pergerakan kas','<div class="pad">'+pair('Saldo awal',rp(d.balance))+pair('Perkiraan penerimaan',rp(x.totalIn))+pair('Kewajiban dan biaya skenario',rp(x.totalOut))+'<p class="sub vspace">Hanya jadwal tercatat dan asumsi simulasi. Periksa gaji, pajak, sewa, dan biaya lain yang belum dimasukkan.</p></div>',link('Simulasikan','risk-tab','Simulasi kas'))+
 box('Transaksi perlu diperiksa','<div class="pad"><div class="risk-alert">'+ic('CircleAlert')+'<div><b>'+d.flags.length+' sinyal dalam 30 hari terakhir</b><p class="muted">Periksa transaksi bernilai tidak biasa atau kemungkinan duplikat.</p></div></div>'+ (x.held?pair('Piutang jatuh tempo tanpa estimasi',rp(x.held)):'')+pair('Utang terlambat dihitung hari ini',rp(x.late))+'</div>',link('Tinjau','risk-tab','Anomali'))+'</div>'+riskNote(d)
}
function drawRisk(){
 let el=$('#riskPlot');if(!el||!riskData)return
 let d=riskData,x=simulate(d),vals=x.series,down=simulate(d,{...scenario,share:0}).series
 const width=Math.max(265,el.clientWidth),height=223,L=width<420?52:72,R=width-15,B=height-32
 const ceiling=Math.max(1,d.balance,...vals.map(r=>r.bal)),floor=Math.min(0,...down.map(r=>r.bal))
 const unit=Math.pow(10,Math.floor(Math.log10((ceiling-floor)/4))),step=Math.ceil((ceiling-floor)/4/unit)*unit
 const lo=Math.floor(floor/step)*step,hi=Math.ceil(ceiling/step)*step
 const xx=i=>L+(R-L)*i/scenario.horizon,yy=v=>B-(B-14)*(v-lo)/(hi-lo)
 const text=(x,y,t,a='end')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+a+'" fill="#80869b" font-size="11">'+t+'</text>'
 let svg='<svg width="100%" viewBox="0 0 '+width+' '+height+'" aria-label="Saldo harian, garis ungu skenario terpilih dan garis putus-putus tanpa penerimaan">'
 if(lo<0)svg+='<rect x="'+L+'" y="'+yy(0)+'" width="'+(R-L)+'" height="'+(B-yy(0))+'" fill="#fff2ef"/>'
 for(let v=lo;v<=hi;v+=step){
   svg+='<path d="M'+L+' '+yy(v)+' H'+R+'" stroke="'+(v?'#e4e6ee':'#bbbfd2')+'" stroke-dasharray="4 3"/>'+text(L-7,yy(v)+4,v.toLocaleString('id-ID',{notation:'compact',maximumFractionDigits:1}))
 }
 const count=width<440?3:5
 for(let i=0;i<=count;i++){let j=Math.round(i*scenario.horizon/count);svg+=text(xx(j),B+21,pretty(vals[j].date,false),i===count?'end':'middle')}
 for(let [line,color,dash] of [[vals,'#6748ed',''],[down,'#e39a37','6 5']]){
   let path='M'+xx(0)+' '+yy(line[0].bal)+line.slice(1).map(r=>' H'+xx(r.i)+' V'+yy(r.bal)).join('')
   svg+='<path d="'+path+'" fill="none" stroke="'+color+'" stroke-width="'+(dash?2:3)+'" stroke-linejoin="round" stroke-dasharray="'+dash+'"/>'
 }
 el.innerHTML=svg+'<g id="riskHover"></g></svg>'
 function show(i){
  let r=vals[i]
  $('#riskHover').innerHTML='<path d="M'+xx(i)+' 10V'+B+'" stroke="#a7a8b8" stroke-dasharray="3 3"/><circle cx="'+xx(i)+'" cy="'+yy(r.bal)+'" fill="#6748ed" stroke="white" stroke-width="2" r="5"/>'
  $('#riskDay').innerHTML='<div class="between wrap"><b>'+pretty(r.date)+'</b><span class="'+(r.bal<0?'red':'purple')+'"><b>'+rp(r.bal)+'</b></span></div><div class="between wrap sub"><span>Masuk '+rp(r.in)+'</span><span>Keluar '+rp(r.out)+'</span></div>'
 }
 show(x.first?diff(x.first,d.asof):scenario.horizon)
 el.onpointermove=e=>show(Math.max(0,Math.min(scenario.horizon,Math.round((e.clientX-el.getBoundingClientRect().left-L)/(R-L)*scenario.horizon))))
}
window.addEventListener('resize',drawRisk)
function invoiceTable(d){
 const list=d.items.filter(r=>(r.party+' '+no(r.id)+' '+r.status).toLowerCase().includes(riskFilter.toLowerCase()))
 return table(['Pelanggan','Sisa','Jatuh tempo','Estimasi lunas','Risiko H+30','>Tinjauan'],list.map(r=>tr(['<b>'+esc(r.party)+'</b><small>'+no(r.id)+' · '+esc(r.branch)+'</small>',rp(r.left),pretty(r.due),r.estimate?pretty(r.estimate):'Belum cukup data',r.age>=30?'Sudah lewat':pct(r.prob),statusTag(r.status)],'risk-item',r.id)))
}
function receivables(d){
 return riskNote(d)+box('Faktur pelanggan','<div id="riskTable">'+invoiceTable(d)+'</div><div class="block sub">Klik baris untuk melihat dasar penilaian. Tanda — berarti persentase belum tersedia. Saldo awal piutang dan pinjaman tidak digunakan sebagai faktur baru.</div>','<input type="search" id="riskFilter" placeholder="Cari nama, nomor, status" value="'+esc(riskFilter)+'">')
}
function riskItem(id){
 const payable=riskData.payables.find(x=>x.id==id)
 const r=payable||riskData.items.find(x=>x.id==id)
 if(payable){
   modal('Utang perusahaan · '+no(id),'<div class="stack"><div class="between wrap"><h2>'+esc(r.party)+'</h2>'+statusTag(r.status)+'</div><div>'+pair('Sisa kewajiban',rp(r.left))+pair('Jatuh tempo',pretty(r.due))+pair('Risiko bersisa pada H+30',r.age>=30?'Batas terlewati':r.prob===null?'Belum ditampilkan':pct(r.prob))+(r.prob===null?'':pair('Penilaian per',pretty(r.at)))+'</div><div class="notice">'+r.reasons.map(esc).join('<br>')+'</div><p>Periksa jadwal kas dan bukti transfer. Risiko ini menggambarkan pembayaran perusahaan kepada pemasok, bukan kemampuan keuangan pemasok.</p>'+(!lab?btn('Buka tagihan','doc',r.id,'FileText','primary'):'')+'</div>')
   return
 }
 modal('Risiko piutang · '+no(r.id),'<div class="stack"><div class="between wrap"><h2>'+esc(r.party)+'</h2>'+statusTag(r.status)+'</div><div>'+pair('Sisa tagihan',rp(r.left))+pair('Jatuh tempo',pretty(r.due))+pair('Estimasi lunas',r.estimate?pretty(r.estimate):'Belum cukup data')+pair('Risiko bersisa pada H+30',r.age>=30?'Batas terlewati':r.prob===null?'Belum ditampilkan':pct(r.prob))+(r.prob!==null?pair('Tanggal acuan model',pretty(r.at)):'')+'</div><p class="muted">Estimasi tanggal memakai median selisih hari terhadap jatuh tempo pada pelunasan tunai yang sebanding. Ada '+r.samples+' contoh, minimum 3. Hasil ini dapat berubah.</p><div class="notice">'+r.reasons.map(esc).join('<br>')+'</div><p>Periksa bukti pembayaran dan konfirmasi jadwal dengan pelanggan. Sistem tidak mengubah batas kredit atau mengirim penagihan.</p>'+(lab||snapshot?'':btn('Buka faktur','doc',r.id,'FileText','primary'))+'</div>')
}
function simulation(d){
 let x=simulate(d),o=scenario
 return '<div class="risk-hint">'+ic('Info')+'<div>Ubah asumsi untuk melihat saldo harian. Porsi penerimaan adalah bagian nominal yang Anda perkirakan masuk, bukan probabilitas pelunasan. Simulasi tidak mengubah pembukuan.</div></div><div class="grid riskgrid">'+plotBox()+
 box('Asumsi skenario','<form id="simForm" class="pad stack"><div class="fields">'+num('Porsi masuk (%)','share',o.share,true)+num('Mundur (hari)','delay',o.delay,true)+num('Tambahan pengeluaran (Rp)','extra',o.extra,true,'full')+num('Bayar biaya tambahan pada hari ke','day',o.day,true,'full')+'</div><div class="between">'+rbtn('Atur ulang','reset')+'<button class="btn primary">Hitung ulang</button></div><div id="simError" class="error"></div></form>')+'</div>'+
 riskCards(d,x)+box('Jadwal simulasi',table(['Tanggal','Rincian','Penerimaan','Pengeluaran','>Saldo akhir hari'],x.series.filter(r=>r.details.length||r.i===0||r.i===o.horizon).map(r=>tr([pretty(r.date),r.details.map(z=>esc(z.name)+' '+(z.id?no(z.id):'')+' · '+signed(z.amount)).join('<br>')||'—',rp(r.in),rp(r.out),'<b class="'+(r.bal<0?'red':'')+'">'+rp(r.bal)+'</b>'])))+
 '<div class="block sub">Utang yang sudah jatuh tempo dibebankan pada hari ini. Piutang tanpa estimasi memakai tanggal jatuh tempo jika masih di masa depan. Piutang yang jatuh tempo hari ini atau lebih awal tanpa estimasi sebesar '+rp(x.held)+' tidak dihitung sebagai penerimaan. Sebanyak '+d.excluded.length+' saldo uang muka, dana dinas, atau retur tidak dimasukkan. Proyeksi ini menghitung kekurangan kas, bukan persentase gagal bayar perusahaan.</div>')
}
function flags(d){
 return '<div class="risk-hint">'+ic('Info')+'<div>Aturan memeriksa 30 hari terakhir. Sinyal nominal memerlukan 8 transaksi sebelumnya dari jenis yang sama. Selalu periksa bukti sebelum menyimpulkan ada kesalahan.</div></div>'+
 box('Pemeriksaan arus kas',d.flags.map(r=>'<div class="row wrap"><span class="square gold">'+ic('CircleAlert')+'</span><div class="grow"><b>'+esc(r.party||S.types[r.kind])+' · '+signed(r.flow)+'</b><small>'+pretty(r.date)+' · '+no(r.id)+(r.typical?' · Median '+rp(r.typical):'')+'</small><div class="subline">'+r.reasons.map(esc).join(' ')+'</div></div>'+(!lab&&!snapshot?btn('Periksa','doc',r.id,'FileText','small'):'')+'</div>').join('')||empty('Tidak ada sinyal dalam periode ini.'))
}
function payables(d){
 const a=d.payables
 return '<div class="three">'+metric('Utang usaha yang dianalisis',rp(sum(a,r=>r.left)),a.length+' tagihan pemasok')+metric('Lewat 30 hari atau lebih',rp(sum(a.filter(r=>r.age>=30),r=>r.left)),'Sisa tagihan aktual')+metric('Kewajiban tujuh hari',rp(sum(a.filter(r=>r.age<=0&&r.age>=-7),r=>r.left)),'Termasuk yang jatuh tempo hari ini')+'</div>'+
 riskNote({model:d.payModel})+box('Risiko pembayaran perusahaan',table(['Pemasok','Sisa utang','Jatuh tempo','Risiko H+30','>Tinjauan'],a.map(r=>tr(['<b>'+esc(r.party)+'</b><small>'+no(r.id)+' · '+esc(r.branch)+'</small>',rp(r.left),pretty(r.due),r.age>=30?'Sudah lewat':pct(r.prob),statusTag(r.status)],'risk-item',r.id)))+
 '<p class="pad vspace">Model utang menilai risiko tiap tagihan usaha masih terbuka 30 hari sesudah jatuh tempo. Angka ini tidak menyatakan perusahaan pailit. Simulasi kas tetap menganggarkan pembayaran penuh pada tanggal jatuh tempo.</p>',link('Simulasi kas','risk-tab','Simulasi kas'))
}
function quality(d){
 let m=qualitySide==='ap'?d.payModel:d.model
 return '<div class="tabs">'+rbtn('Piutang pelanggan','eval','ar','',qualitySide==='ar'?'active':'')+rbtn('Utang perusahaan','eval','ap','',qualitySide==='ap'?'active':'')+'</div>'+riskNote({model:m})+'<div class="three">'+metric('Hasil tersedia',m.count,'Dari '+m.total+' faktur kredit · minimum '+m.minimum)+metric('Faktur pelatihan',m.train,'Hasil diketahui sebelum periode uji')+metric('Faktur pengujian',m.test,m.split?'Sejak '+pretty(m.split):'Menunggu data')+'</div>'+
 box('Regresi logistik · '+m.version,(m.stats?table(['Tahap','Contoh uji','Brier model','Brier dasar','Galat kalibrasi','>Hasil'],m.stats.map(r=>tr([stages[r.stage],r.n,r.score,r.baseline,pct(r.gap),pill(r.passed?'Lolos':'Ditahan',r.passed?'mint':'gold')]))):'')+
 '<div class="pad stack"><p class="vspace">Model memperkirakan apakah saldo faktur masih positif pada akhir hari ke-30 setelah jatuh tempo. Hasil ditinjau pada saat dicatat, saat jatuh tempo, serta hari ke-10 dan ke-20 setelahnya. Angka terakhir berlaku pada tanggal acuan itu.</p><p>Model memakai nominal, termin, porsi tersisa, posisi terhadap nominal historis, jumlah dan proporsi keterlambatan sebelumnya, serta tahap penilaian. Untuk utang, model juga memakai rasio kas terhadap nilai tagihan. Riwayat dikelompokkan berdasarkan nama pihak yang sama persis. Nama tidak dimasukkan sebagai fitur model.</p><p>Pelatihan memakai periode lebih awal. Brier mengukur galat kuadrat probabilitas. Nilai yang lebih kecil lebih baik. Pembanding memakai proporsi keterlambatan data latih pada tahap yang sama. Galat kalibrasi merangkum selisih prediksi dan kejadian pada lima kelompok probabilitas.</p><p>Setiap tahap perlu minimal 45 contoh latih dan 25 contoh uji dengan minimal 4 hasil per kelas pada data uji, Brier lebih baik dari pembanding, serta galat kalibrasi maksimal 12%. Skor individual juga membutuhkan 3 hasil terdahulu. Ini batas uji awal dan perlu ditinjau ulang sebelum penggunaan nyata.</p></div>')
}
function historyPanel(d){
 return '<div class="risk-hint">'+ic('History')+'<div>Simpan hasil untuk mengarsipkan penilaian dan jadwal dasar. Riwayat menampilkan 12 hasil berbeda terbaru. Perubahan asumsi simulasi tidak disimpan.</div></div>'+
 box('Arsip analisis',d.history.map(r=>'<div class="row between"><div><b>'+esc(r.at.replace('T',' '))+'</b><small>'+esc(r.actor)+' · '+r.report.items.length+' faktur · '+esc(r.report.model.version)+'</small></div>'+rbtn('Lihat arsip','history',r.id,'History','small')+'</div>').join('')||empty('Belum ada hasil disimpan.'))
}

async function riskAction(a,v,b){
 if(a==='tab'){qualitySide=tab==='Utang perusahaan'?'ap':'ar';return switchTab(v)}
 if(a==='eval'){qualitySide=v;return riskPage()}
 if(a==='lab'){lab=!lab;riskData=null;tab='';riskFilter='';return riskPage()}
 if(a==='refresh'){riskData=null;return load()}
 if(a==='item')return riskItem(v)
 if(a==='period'){if(scenario.extra&&scenario.day>+v){toast('Biaya tambahan berada di luar horizon ini. Ubah hari biaya atau atur ulang skenario.');return}scenario.horizon=+v;scenario.day=Math.min(+v,scenario.day);return riskPage()}
 if(a==='reset'){scenario=defaults();return riskPage()}
 if(a==='save'){
   b.disabled=true
   try{
     let res=await api('risk/save',{digest:riskData.digest})
     toast(res.saved?'Hasil analisis tersimpan':'Hasil yang sama sudah tersimpan')
     riskData=null;tab='Riwayat';await riskPage()
   }finally{b.disabled=false}
 }
 if(a==='history'){
   let r=riskData.history.find(r=>r.id==v).report
   let x=simulate(r,defaults())
   modal('Arsip · '+pretty(r.asof),pair('Saldo awal',rp(r.balance))+pair('Saldo 30 hari skenario dasar',rp(x.bal))+pair('Sinyal anomali',r.flags.length)+pair('Model',r.model.version)+table(['Tagihan','Sisa','Risiko H+30','>Status'],[...r.items,...(r.payables||[])].map(i=>tr([(r.items.includes(i)?'Piutang · ':'Utang · ')+esc(i.party)+' · '+no(i.id),rp(i.left),pct(i.prob),statusTag(i.status)]))),true)
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act^="risk-"]')
 if(b)riskAction(b.dataset.act.slice(5),b.dataset.v,b).catch(err)
})
document.addEventListener('input',e=>{
 if(e.target.id==='riskFilter'){riskFilter=e.target.value;$('#riskTable').innerHTML=invoiceTable(riskData)}
})
document.addEventListener('submit',e=>{
 if(e.target.id!=='simForm')return
 e.preventDefault()
 const values=Object.fromEntries([...new FormData(e.target)].map(([k,v])=>[k,Number(v)]))
 if(values.share>100||values.delay>365||values.day>scenario.horizon||values.extra>1e14||!Object.values(values).every(n=>Number.isSafeInteger(n)&&n>=0)){
   $('#simError').textContent='Periksa porsi 0–100%, penundaan 0–365 hari dan hari pengeluaran hingga '+scenario.horizon+'.';return
 }
 Object.assign(scenario,values);riskPage()
})
