import os, json, secrets, sqlite3, time, io, threading, webbrowser, sys, hashlib
import hmac, base64, struct
from urllib.parse import quote
from pathlib import Path
from datetime import datetime, date, timedelta
from flask import Flask, request, session, jsonify, send_file, g, abort
from werkzeug.security import generate_password_hash,check_password_hash
from ledger import *

ROOT=Path(__file__).resolve().parent
DATA=Path(os.environ.get('ARUNIKA_HOME',Path.home()/'Documents'/'Codex'/'ArunikaData'))
DATA.mkdir(parents=True,exist_ok=True)
PORT=int(os.environ.get('ARUNIKA_PORT', '8765'))
app=Flask(__name__)
app.config.update(SECRET_KEY=secrets.token_bytes(32),MAX_CONTENT_LENGTH=5_000_000,SESSION_COOKIE_SAMESITE='Strict',SESSION_COOKIE_HTTPONLY=True,PERMANENT_SESSION_LIFETIME=timedelta(minutes=45),SESSION_COOKIE_NAME='arunika_'+str(PORT))
INITMETA=dict(name='Buku perusahaan',banks=['Kas Tunai'],items={},branches=['Pusat'],budget=0,closed='',parties=[])
SCHEMA="""
CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY, pass TEXT, role TEXT, active INTEGER DEFAULT 1, otp TEXT, last_otp INTEGER DEFAULT -1);
CREATE TABLE IF NOT EXISTS docs (id INTEGER PRIMARY KEY AUTOINCREMENT, body TEXT NOT NULL, author TEXT, status TEXT, at TEXT, journal TEXT, reason TEXT, reviewer TEXT, file BLOB, mime TEXT);
CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, actor TEXT, action TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS requests (token TEXT PRIMARY KEY, digest TEXT, result TEXT);
CREATE TABLE IF NOT EXISTS matches (doc INTEGER, bank TEXT, ref TEXT, amount INTEGER, actor TEXT, UNIQUE(doc,bank), UNIQUE(bank,ref));
CREATE TABLE IF NOT EXISTS risk_snapshots (id INTEGER PRIMARY KEY, at TEXT, actor TEXT, digest TEXT UNIQUE, body TEXT);
"""
def now():return datetime.now().isoformat(timespec='seconds')
def init(demo):
    db=sqlite3.connect(DATA/('demo.db' if demo else 'company.db'),timeout=12)
    db.row_factory=sqlite3.Row
    db.executescript(SCHEMA)
    db.execute('BEGIN IMMEDIATE')
    if not any(r[1]=='posted_at' for r in db.execute('PRAGMA table_info(docs)')):
        db.execute('ALTER TABLE docs ADD COLUMN posted_at TEXT')
        db.execute("""UPDATE docs SET posted_at=COALESCE(
          (SELECT MIN(at) FROM log WHERE action='Persetujuan'
           AND detail LIKE '#' || docs.id || ' %'),at) WHERE status='posted'""")
    if not any(r[1]=='otp' for r in db.execute('PRAGMA table_info(users)')):
        db.execute('ALTER TABLE users ADD COLUMN otp TEXT')
        db.execute('ALTER TABLE users ADD COLUMN last_otp INTEGER DEFAULT -1')
    if not db.execute('SELECT 1 FROM config').fetchone():
        db.execute('INSERT INTO config VALUES(1,?)',(json.dumps(INITMETA),))
        if demo:
            from seed import seed
            seed(db)
    db.commit()
    db.close()
def db():
    if 'db' not in g:
        g.db=sqlite3.connect(DATA/('demo.db' if session.get('demo',True) else 'company.db'),timeout=10)
        g.db.row_factory=sqlite3.Row
    return g.db
def sql(s,*args):return db().execute(s,args)
def config():return json.loads(sql('SELECT body FROM config').fetchone()[0])
def save(m):sql('UPDATE config SET body=?',json.dumps(m))
def actor():return session.get('name','Demo')
def role():
    if request.headers.get('X-Book') and request.headers['X-Book']!=('demo' if session.get('demo',True) else 'local-'+quote(actor(),safe="~()*!.'-")):
        raise ValueError('Buku atau sesi berubah. Muat ulang halaman sebelum melanjutkan.')
    if session.get('demo',True):return 'Pemilik'
    u=sql('SELECT role FROM users WHERE name=? AND active=1',actor()).fetchone()
    if not u or 'name' not in session:abort(401)
    return u[0]
def audit(act,detail=''):sql('INSERT INTO log(at,actor,action,detail) VALUES(?,?,?,?)',now(),actor(),act,str(detail))
@app.teardown_appcontext
def close(exc):
    if 'db' in g:g.db.close()
@app.before_request
def secure():
    if request.host not in [f'127.0.0.1:{PORT}',f'localhost:{PORT}']:abort(403)
    if request.method=='POST':
        if request.headers.get('Origin')!=request.host_url.rstrip('/') or request.headers.get('X-App')!='Arunika':abort(403)
@app.after_request
def headers(r):
    r.headers.update({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; base-uri 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; form-action 'self'"})
    return r
@app.errorhandler(ValueError)
def bad(e):return jsonify(error=str(e)),400
@app.errorhandler(KeyError)
@app.errorhandler(TypeError)
@app.errorhandler(AttributeError)
@app.errorhandler(IndexError)
def missing(e):return jsonify(error='Data tidak lengkap atau format salah. Periksa isian.'),400
@app.errorhandler(sqlite3.IntegrityError)
def duplicate(e):return jsonify(error='Data duplikat. Periksa kode atau referensi.'),409
@app.errorhandler(401)
def loginrequired(e):return jsonify(error='Sesi berakhir. Masuk kembali.'),401
@app.errorhandler(403)
def denied(e):return jsonify(error='Anda tidak memiliki izin ini.'),403
@app.errorhandler(413)
def big(e):return jsonify(error='Lampiran terlalu besar.'),413
@app.get('/')
def home():return app.send_static_file('index.html')
def asdoc(row):
    x=dict(row);x['data']=json.loads(x.pop('body'));x['journal']=json.loads(x['journal'] or '{}')
    return x
def documents():
    return [asdoc(r) for r in sql('SELECT id,body,author,status,at,posted_at,journal,reason,reviewer,mime FROM docs ORDER BY json_extract(body,\'$.date\'),id')]
def replay(m,docs,until=None):
    book=Ledger(m)
    for x in docs:
        if x['status']=='posted' and (not until or x['data']['date']<=until):
            row=book.run(x)
            if x['journal']!=row['journal']:
                raise ValueError('Biaya atau jurnal #'+str(x['id'])+' akan berubah. Koreksi transaksi berikutnya lebih dahulu.')
    return book
def validate(m,idx):
    docs=documents()
    book=Ledger(m)
    for x in docs:
        if x['status']=='posted' or x['id']==idx:
            r=book.run(x)
            if x['id']==idx:sql('UPDATE docs SET journal=? WHERE id=?',json.dumps(r['journal']),idx)
            else:require(x['journal']==r['journal'],'Transaksi mengubah biaya historis #'+str(x['id'])+'. Gunakan tanggal terbaru.')
@app.get('/api/state')
def state():
    db().execute('BEGIN')
    level=role();m=config()
    until=day(request.args.get('until') or str(date.today()))
    docs=documents()
    book=replay(m,docs,until)
    res=dict(demo=session.get('demo',True),user=actor(),role=level,types=TYPES,meta=m,today=str(date.today()),until=until,rows=book.rows,
        stock=[dict(branch=b,sku=s,qty=q,value=c) for (b,s),(q,c) in book.stock.items()],
        due=list(book.dues.values()),balances=dict(book.bal),orders=list(book.orders.values()),
        pending=[x for x in docs if x['status']=='pending'],voided=[x for x in docs if x['status'] in ('void','denied')],
        matches=[dict(x) for x in sql('SELECT * FROM matches')],users=[],audit=[],
        allocations=[dict(payment=i,invoice=j,amount=v) for (i,j),v in book.allocations.items() if v])
    res['otp']=bool(sql('SELECT 1 FROM users WHERE name=? AND otp IS NOT NULL',actor()).fetchone())
    if level=='Pemilik':
        res['users']=[dict(x) for x in sql('SELECT name,role,active FROM users')]
        res['audit']=[dict(x) for x in sql('SELECT * FROM log ORDER BY id DESC LIMIT 1000')]
    return jsonify(res)
def check_otp(secret,code,last=-1):
    tick=int(time.time())//30
    for ctr in [tick,tick-1,tick+1]:
        if ctr<=last:continue
        data=hmac.digest(base64.b32decode(secret),struct.pack('>Q',ctr),'sha1')
        offset=data[-1]&15
        pin=(int.from_bytes(data[offset:offset+4],'big')&0x7fffffff)%1000000
        if hmac.compare_digest(f'{pin:06}',str(code).strip()):return ctr
    raise ValueError('Kode autentikasi salah atau telah digunakan. Masukkan kode terbaru.')
attempts={}
@app.post('/api/access')
def access():
    a=request.get_json()
    session.clear();session.permanent=True
    if a['action']=='demo':
        session['demo']=True
        return jsonify(ok=True)
    session['demo']=False
    db().execute('BEGIN IMMEDIATE')
    exists=bool(sql('SELECT 1 FROM users').fetchone())
    if a['action']=='check':return jsonify(exists=exists)
    name=clean(a['name'])
    if a['action']=='setup':
        require(not exists,'Buku sudah tersedia. Silakan masuk.')
        m=config();m['name']=clean(a['company']);save(m)
        adduser(name,a['password'],'Pemilik')
    else:
        attempts['local']=[t for t in attempts.get('local',[]) if t>time.time()-60]
        require(len(attempts['local'])<8,'Terlalu banyak percobaan. Tunggu satu menit.')
        u=sql('SELECT * FROM users WHERE name=? AND active=1',name).fetchone()
        if not u or not check_password_hash(u['pass'],a['password']):
            attempts['local'].append(time.time())
            raise ValueError('Nama pengguna atau kata sandi salah.')
        if u['otp']:
            attempts['local'].append(time.time())
            tick=check_otp(u['otp'],a.get('code',''),u['last_otp'])
            sql('UPDATE users SET last_otp=? WHERE name=?',tick,name)
    session['name']=name
    audit('Masuk ke buku perusahaan');db().commit()
    return jsonify(ok=True)
def adduser(name,pw,level):
    require(level in ('Pemilik','Staf','Pembaca') and 12<=len(pw)<=128,'Gunakan kata sandi 12–128 karakter dan peran yang valid.')
    sql('INSERT INTO users(name,pass,role) VALUES(?,?,?)',name,generate_password_hash(pw),level)
@app.post('/api/enroll')
def enroll():
    role()
    if session.get('demo',True):abort(403)
    require(not sql('SELECT otp FROM users WHERE name=?',actor()).fetchone()[0],'Sudah aktif.')
    secret=base64.b32encode(secrets.token_bytes(20)).decode()
    session['enrolling']=hashlib.sha256(secret.encode()).hexdigest()
    return jsonify(secret=secret)
@app.post('/api/enable')
def enable():
    db().execute('BEGIN IMMEDIATE')
    role()
    if session.get('demo',True):abort(403)
    payload=request.get_json()
    secret=payload['secret']
    require(session.get('enrolling')==hashlib.sha256(secret.encode()).hexdigest(),'Ulangi pendaftaran.')
    u=sql('SELECT * FROM users WHERE name=?',actor()).fetchone()
    require(not u['otp'] and check_password_hash(u['pass'],payload['password']),'Periksa kata sandi atau status akun.')
    tick=check_otp(secret,payload['code'])
    sql('UPDATE users SET otp=?,last_otp=? WHERE name=?',secret,tick,actor())
    session.pop('enrolling',None)
    audit('Autentikasi dua faktor diaktifkan');db().commit()
    return jsonify(ok=True)
@app.post('/api/do')
def change():
    db().execute('BEGIN IMMEDIATE')
    level=role()
    if level=='Pembaca':abort(403)
    f=request.files.get('proof')
    blob=f.read() if f else None
    mime=None
    if blob:
        require(len(blob)<=4000000,'Lampiran maksimal 4 MB.')
        for sig,v in [(b'%PDF-','application/pdf'),(b'\xff\xd8\xff','image/jpeg'),(b'\x89PNG\r\n\x1a\n','image/png')]:
            if blob.startswith(sig):mime=v
        require(mime,'Bukti harus berupa PDF, JPG atau PNG.')
    a=json.loads(request.form['payload']) if f else request.get_json()
    action=a['action'];token=clean(a['token'])
    digest=hashlib.sha256((actor()+json.dumps(a,sort_keys=True)).encode()+(blob or b'')).hexdigest()
    old=sql('SELECT * FROM requests WHERE token=?',token).fetchone()
    if old:
        require(old['digest']==digest,'Kunci permintaan sudah digunakan untuk isi berbeda.')
        return jsonify(json.loads(old['result']))
    m=config();result=dict(ok=True)
    if not session.get('demo',True):
        backup_path=DATA/('awal-'+str(date.today())+'.db')
        if not backup_path.exists():
            tmp=backup_path.with_suffix('.tmp')
            tmp.write_bytes(db().serialize())
            tmp.replace(backup_path)
    if action=='post':
        d=a['data']
        require(day(d['date'])>m['closed'],'Periode sudah dikunci.')
        pending=level=='Staf' or a.get('submit',False)
        idx=sql('INSERT INTO docs(body,author,status,at,file,mime) VALUES(?,?,?,?,?,?)',json.dumps(d),actor(),'pending' if pending else 'posted',now(),blob,mime).lastrowid
        validate(m,idx)
        result.update(id=idx,pending=pending)
        audit('Pengajuan' if pending else 'Pembukuan',f"#{idx} {TYPES[d['kind']]}")
    elif action in ('approve','reject','void'):
        if level!='Pemilik':abort(403)
        idx=a['id'];x=sql('SELECT * FROM docs WHERE id=?',idx).fetchone()
        require(x and x['status']==('posted' if action=='void' else 'pending'),'Status dokumen sudah berubah.')
        if action=='approve':require(x['author']!=actor(),'Pembuat tidak boleh menyetujui sendiri.')
        if action!='reject':require(json.loads(x['body'])['date']>m['closed'],'Periode sudah dikunci.')
        require(not sql('SELECT 1 FROM matches WHERE doc=?',idx).fetchone(),'Batalkan pencocokan bank lebih dahulu.')
        reason=clean(a['reason']) if action!='approve' else 'Disetujui'
        sql('UPDATE docs SET status=?,reason=?,reviewer=? WHERE id=?',{'approve':'posted','reject':'denied','void':'void'}[action],reason,actor(),idx)
        if action=='approve':
            sql('UPDATE docs SET posted_at=? WHERE id=?',now(),idx)
            validate(m,idx)
        if action=='void':replay(m,documents())
        audit({'void':'Pembatalan','approve':'Persetujuan','reject':'Penolakan'}[action],f'#{idx} {reason}')
    elif action=='master':
        key=a['key'];val=clean(a['value'])
        if level!='Pemilik' and key not in ['parties','items']:abort(403)
        if key in ['banks','branches','parties']:
            require(val.casefold() not in [v.casefold() for v in m[key]],'Nama ini sudah terdaftar.')
            m[key].append(val)
        elif key=='items':
            val=val.upper()
            require(val not in m[key] and len(val)<=30,'SKU sudah ada atau terlalu panjang.')
            m[key][val]=dict(name=clean(a['name']),unit=clean(a['unit']),minimum=number(a['minimum'],True))
        elif key=='name':m[key]=val
        elif key=='budget':m[key]=number(int(val),True)
        elif key=='closed':
            require(m['closed']<day(val)<=str(date.today()),'Tanggal penguncian tidak valid.')
            require(not any(e['status']=='pending' and e['data']['date']<=val for e in documents()),'Masih ada pengajuan pada periode ini.')
            m[key]=val
        else:abort(403)
        save(m);audit('Pengaturan '+key,val)
    elif action in ('match','unmatch'):
        if level!='Pemilik':abort(403)
        for l in a['lines']:
            x=sql("SELECT * FROM docs WHERE id=? AND status='posted'",l['id']).fetchone()
            require(x and json.loads(x['body'])['date']>m['closed'],'Transaksi tidak tersedia atau sudah dikunci.')
            require(json.loads(x['journal']).get(CASH+l['bank'])==l['amount']!=0,'Nilai bank tidak cocok.')
            if action=='match':sql('INSERT INTO matches VALUES(?,?,?,?,?)',l['id'],l['bank'],clean(l['ref']),l['amount'],actor())
            else:sql('DELETE FROM matches WHERE doc=? AND bank=?',l['id'],l['bank'])
            audit('Pencocokan' if action=='match' else 'Lepas pencocokan',str(l['id'])+' '+l['bank'])
    elif action in ('user','toggle'):
        if level!='Pemilik' or session.get('demo',True):abort(403)
        name=clean(a['name'])
        if action=='user':adduser(name,a['password'],a['role'])
        else:
            require(name!=actor(),'Tidak dapat menonaktifkan diri sendiri.')
            sql('UPDATE users SET active=1-active WHERE name=?',name)
        audit('Pengaturan akses',name)
    else:abort(403)
    sql('INSERT INTO requests VALUES (?,?,?)',token,digest,json.dumps(result))
    db().commit()
    return jsonify(result)
@app.get('/api/file/<int:idx>')
def proof(idx):
    role()
    r=sql('SELECT file,mime FROM docs WHERE id=?',idx).fetchone()
    if not r or not r['file']:abort(404)
    audit('Unduh bukti',idx);db().commit()
    return send_file(io.BytesIO(r['file']),mimetype=r['mime'],as_attachment=True,download_name=f"bukti-{idx}."+r['mime'].split('/')[-1])
@app.get('/api/backup')
def backup():
    if role()!='Pemilik':abort(403)
    audit('Cadangan lokal');db().commit()
    return send_file(io.BytesIO(db().serialize()),as_attachment=True,download_name=('demo' if session.get('demo',True) else 'company')+'-'+str(date.today())+'.db',mimetype='application/octet-stream')
from functools import lru_cache
import risk

@lru_cache(maxsize=1)
def laboratory(dt):
    return risk.practice(dt)

def risk_report(dt):
    book=replay(config(),documents(),dt)
    report=risk.analyze(book,dt)
    report['digest']=hashlib.sha256(json.dumps(report,sort_keys=True).encode()).hexdigest()
    return report

@app.get('/api/risk')
def get_risk():
    db().execute('BEGIN')
    if role()!='Pemilik':abort(403)
    dt=str(date.today())
    if request.args.get('practice')=='1':
        if not session.get('demo',True):abort(403)
        return jsonify(dict(laboratory(dt),practice=True,history=[]))
    report=risk_report(dt)
    report['history']=[dict(id=x['id'],at=x['at'],actor=x['actor'],report=json.loads(x['body']))
        for x in sql('SELECT * FROM risk_snapshots ORDER BY id DESC LIMIT 12')]
    return jsonify(report)

@app.post('/api/risk/save')
def save_risk():
    db().execute('BEGIN IMMEDIATE')
    if role()!='Pemilik':abort(403)
    report=risk_report(str(date.today()))
    require(request.get_json().get('digest')==report['digest'],'Data berubah. Muat ulang dan periksa hasil terbaru.')
    cur=sql('INSERT OR IGNORE INTO risk_snapshots(at,actor,digest,body) VALUES(?,?,?,?)',
            now(),actor(),report['digest'],json.dumps(report))
    if cur.rowcount:audit('Simpan analisis risiko',report['digest'][:12])
    db().commit()
    return jsonify(saved=bool(cur.rowcount))

def main():
    init(True);init(False)
    from werkzeug.serving import make_server
    server=make_server('127.0.0.1',PORT,app,threaded=True)
    url=f'http://127.0.0.1:{PORT}'
    print('Arunika tersedia di '+url+'  Tekan Ctrl+C untuk berhenti.',flush=True)
    if '--open' in sys.argv:threading.Timer(1,webbrowser.open,args=[url]).start()
    server.serve_forever()
if __name__=='__main__':main()
