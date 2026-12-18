{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ST={disp:{t:'Disponible',p:'Disponibles',c:'#2fbf71'},res:{t:'Reservado',p:'Reservados',c:'#f2b705'},cont:{t:'Vendido al contado',p:'Contado',c:'#6b7280'},cuo:{t:'En cuotas',p:'En cuotas',c:'#3b6cf6'}};
const LATE='#e5484d',V2=1.4308,UK='lotes-ui',LSK='lotes-data';
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const TODAY=ymd(new Date());
function addM(s,k){const [y,m,d]=String(s).split('-').map(Number);const t=new Date(y,m-1+k,1);const last=new Date(t.getFullYear(),t.getMonth()+1,0).getDate();t.setDate(Math.min(d||1,last));return ymd(t)}
function addD(s,k){const [y,m,d]=s.split('-').map(Number);return ymd(new Date(y,m-1,d+k))}
const fd=s=>{if(!s)return '—';const p=String(s).split('-');return p.length===3?esc(p[2]+'/'+p[1]+'/'+p[0]):esc(s)};
const money=(n,dec)=>'$'+(+n||0).toLocaleString('en-US',{minimumFractionDigits:dec?2:0,maximumFractionDigits:dec?2:0});
const r6=v=>Math.round(v*1e6)/1e6;
const hasPts=l=>!!l&&Array.isArray(l.pts)&&l.pts.length>2;

/* Pagos vigentes: los anulados no cuentan para nada */
const live=p=>!p.void;
const ptype=p=>p.t||'cuota';
const sumT=(l,...ts)=>Math.round((l.pays||[]).filter(p=>live(p)&&ts.includes(ptype(p))).reduce((a,p)=>a+(+p.a||0),0)*100)/100;
const r2=v=>Math.round(v*100)/100;
function calc(l){
  const price=+l.price||0,n=Math.max(0,Math.round(+l.n||0));
  const r={paid:0,due:0,plan:0,cuota:0,pc:0,n,dc:0,atr:0,next:null,late:false,sp:0,sch:[],recGen:0,recPaid:0,recExo:0,recPend:0,primaPaid:0,primaDue:0,oldest:null};
  if(l.st==='cont'){r.plan=price;r.paid=sumT(l,'contado','reserva','prima');r.due=Math.max(0,r2(price-r.paid))}
  else if(l.st==='res'){r.plan=+l.reserva||0;r.paid=sumT(l,'reserva')}
  else if(l.st==='cuo'){
    const prima=+l.prima||0,P=Math.max(0,price-prima),i=(+l.rate||0)/1200;
    r.cuota=n>0?r2(i>0?P*i/(1-Math.pow(1+i,-n)):P/n):0;
    r.primaPaid=sumT(l,'prima','reserva');r.primaDue=Math.max(0,r2(prima-r.primaPaid));
    r.sp=sumT(l,'cuota');
    r.paid=r2(r.primaPaid+r.sp);r.plan=r2(prima+r.cuota*n);r.due=Math.max(0,r2(r.plan-r.paid));
    r.pc=r.cuota>0?Math.min(n,Math.floor((r.sp+0.01)/r.cuota)):0;
    if(l.start&&n){for(let k=0;k<n;k++){if(addM(l.start,k)<=TODAY)r.dc++;else break}}
    r.atr=Math.max(0,r.dc-r.pc);r.late=r.atr>0;
    r.next=(l.start&&r.pc<n)?addM(l.start,r.pc):null;
    r.sch=sched(l,r);
    r.recGen=r2(r.sch.reduce((a,x)=>a+x.rec,0));
    r.recPaid=sumT(l,'recargo');r.recExo=sumT(l,'exo');
    r.recPend=Math.max(0,r2(r.recGen-r.recPaid-r.recExo));
    const od=r.sch.find(x=>!x.paid&&x.due<TODAY);r.oldest=od?od.due:null;
  }
  return r;
}
const isCuotaPay=p=>live(p)&&ptype(p)==='cuota';
/* Tabla de amortización (sistema francés) y reparto de cada pago de cuota entre capital e interés */
function amort(l,r){
  r=r||calc(l);const out=[];if(l.st!=='cuo'||!r.n||!r.cuota)return out;
  const i=(+l.rate||0)/1200;let bal=Math.max(0,(+l.price||0)-(+l.prima||0));
  for(let k=0;k<r.n;k++){let int=r2(bal*i),cap=r2(r.cuota-int);if(k===r.n-1)cap=r2(bal);bal=r2(bal-cap);out.push({k:k+1,int,cap,amt:r2(int+cap),bal:Math.max(0,bal)})}
  return out;
}
function paySplit(l){
  /* devuelve {id:{cap,int}} para cada pago de cuota vigente */
  const r=calc(l),tab=amort(l,r),res={};
  const ps=(l.pays||[]).map((p,i)=>({p,i})).filter(o=>isCuotaPay(o.p)).sort((a,b)=>a.p.d<b.p.d?-1:a.p.d>b.p.d?1:a.i-b.i);
  let k=0,leftInt=tab[0]?tab[0].int:0,leftCap=tab[0]?tab[0].cap:0;
  for(const {p} of ps){let a=+p.a||0,ci=0,cc=0;
    while(a>0.004&&k<tab.length){const ti=Math.min(a,leftInt);ci+=ti;a-=ti;leftInt-=ti;const tc=Math.min(a,leftCap);cc+=tc;a-=tc;leftCap-=tc;
      if(leftInt<0.005&&leftCap<0.005){k++;if(tab[k]){leftInt=tab[k].int;leftCap=tab[k].cap}}}
    cc+=a;res[p.id]={cap:r2(cc),int:r2(ci)}}
  return res;
}
function dayN(s){const [y,m,d]=String(s).split('-').map(Number);return Math.round(new Date(y,m-1,d).getTime()/864e5)}
/* calendario de cuotas: fecha de vencimiento, fecha en que quedó cubierta, días de atraso y recargo */
function sched(l,r){
  const n=r.n,c=r.cuota,out=[];if(!n||!c||!l.start)return out;
  const pays=(l.pays||[]).map((p,i)=>({p,i})).filter(o=>isCuotaPay(o.p)).sort((a,b)=>a.p.d<b.p.d?-1:a.p.d>b.p.d?1:a.i-b.i);
  const pd=new Array(n).fill(null);let cum=0,k=0;
  for(const o of pays){cum+=+o.p.a||0;while(k<n&&cum>=(k+1)*c-0.01){pd[k]=o.p.d;k++}}
  const C=(S&&S.cfg)||{},g=+C.grace||0;
  for(let i=0;i<n;i++){
    const due=addM(l.start,i),paid=pd[i],end=paid||TODAY,late=Math.max(0,dayN(end)-dayN(due));
    let rec=0;
    if(late>g&&(paid||due<TODAY)){
      if(C.lateType==='fijo')rec=+C.lateAmt||0;
      else if(C.lateType==='pct')rec=c*(+C.latePct||0)/100;
      else if(C.lateType==='mes')rec=c*(+C.latePct||0)/100*Math.ceil(late/30);
    }
    out.push({k:i+1,due,amt:c,paid,late:(paid?paid>due:due<TODAY)?late:0,rec:Math.round(rec*100)/100});
  }
  return out;
}
const color=l=>(l.st==='cuo'&&calc(l).late)?LATE:(ST[l.st]||ST.disp).c;
const stText=l=>calc(l).late?'En mora':(ST[l.st]||ST.disp).t;

const blank=()=>migrate({v:4,ts:Date.now(),sample:false,name:'Mi proyecto',seq:0,fseq:0,img:null,lots:[],free:[],clients:[]});
/* v1 guardaba vértices en píxeles; v2 los guarda normalizados (0–1) respecto de la imagen.
   v4 (programa 1.1): prima, reserva y contado son pagos con recibo, y los clientes tienen su propia ficha. */
function cliId(name,dui){let h=0;const s=String(name).trim().toLowerCase()+'|'+String(dui||'').trim();for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;return 'C'+h.toString(36)+s.length.toString(36)}
function migrate(o){
  if(!o||!Array.isArray(o.lots))return null;
  if(!Array.isArray(o.free))o.free=[];
  if(!Array.isArray(o.clients))o.clients=[];
  if((o.v||1)<2){const w=(o.img&&o.img.w)||1,h=(o.img&&o.img.h)||1;for(const l of o.lots)if(hasPts(l))l.pts=l.pts.map(p=>[r6(p[0]/w),r6(p[1]/h)]);o.v=2}
  o.cfg=Object.assign({empresa:'',dir:'',tel:'',grace:0,lateType:'none',lateAmt:0,latePct:0,waDays:5,
    waRem:'Estimado(a) {cliente}: le recordamos que su cuota del lote {lote} por {monto} vence el {fecha}. {empresa}',
    waMora:'Estimado(a) {cliente}: su lote {lote} tiene {atrasadas} cuota(s) pendiente(s) por {monto} desde el {fecha}. Le agradeceremos ponerse al día. {empresa}'},o.cfg||{});
  delete o.cfg.defRole;delete o.roles;
  o.rseq=o.rseq||0;
  for(const l of o.lots){l.pays=Array.isArray(l.pays)?l.pays:[];for(const p of l.pays){if(!p.t)p.t='cuota';if(!p.method)p.method='efectivo'}}
  if((o.v||1)<4){
    const add=(l,t,a,d,rn,pre)=>{if(!(+a>0)||l.pays.some(p=>p.t===t))return;l.pays.push({id:pre+'-'+l.id,d:d||TODAY,a:+a,t,rn:rn||null,note:'',method:'efectivo'})};
    for(const l of o.lots){
      if(l.st==='cuo')add(l,'prima',l.prima,l.pdate||(l.start?addM(l.start,-1):''),l.prn,'pm');
      if(l.st==='res')add(l,'reserva',l.reserva,l.rdate,l.rrn,'rs');
      if(l.st==='cont')add(l,'contado',l.price,l.sdate,l.crn,'ct');
      if(!l.client_id&&String(l.cli||'').trim()){const id=cliId(l.cli,l.dui);
        if(!o.clients.some(c=>c.id===id))o.clients.push({id,name:String(l.cli).trim(),dui:String(l.dui||'').trim(),nit:'',tel:l.tel||'',email:'',address:'',beneficiary:'',notes:''});
        l.client_id=id}
    }
    o.v=4;
  }
  const all=[];for(const l of o.lots)for(const p of l.pays)if(!p.rn&&p.t!=='exo')all.push(p);
  all.sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0).forEach(p=>{o.rseq++;p.rn=o.rseq});
  o.seq=o.seq||0;o.fseq=o.fseq||0;return o;
}

/* ---------- estado ---------- */
let S=blank();
let U={};try{U=JSON.parse(sessionStorage.getItem(UK)||'{}')||{}}catch(e){}
let sel=U.sel||null,vb=U.vb||null,tab=['lista','cobros','clientes'].includes(U.tab)?U.tab:'plano',mode=['edit','draw'].includes(U.mode)?U.mode:'view',redrawId=U.redraw||null,hist=[];
let draft=[],cut=[],hover=null,flt='all',q='',dirty=false,tmr=null,selVert=null;
let RV=false,CAND=[],cseq=0,DET=null,pickColor=false;
const DO={useRef:false,ref:null,tol:60,gap:1,min:3,view:false};
const byId=id=>S.lots.find(l=>l.id===id);
const isCand=id=>typeof id==='string'&&id[0]==='C';
function shape(id){if(!id)return null;if(id[0]==='C')return CAND.find(c=>c.id===id)||null;if(id[0]==='F')return S.free.find(f=>f.id===id)||null;return byId(id)||null}
/* ---------- conexión con la base de datos (Supabase) ---------- */
const CONN_KEY='lotes-conexion';
function connConfig(){
  const c=window.LOTES_CONFIG||{};
  if(c.supabaseUrl&&c.supabaseAnonKey)return {url:c.supabaseUrl,key:c.supabaseAnonKey,fixed:true};
  try{const o=JSON.parse(localStorage.getItem(CONN_KEY)||'null');if(o&&o.url&&o.key)return o}catch(e){}
  return null;
}
let sb=null,SESSION=null,ME_PROFILE=null,PROFILES={},LOADED=false;
const LOT_COLS=['id','num','mz','area','price','st','cli','dui','tel','notes','prima','n','rate','start','pdate','reserva','rdate','sdate','prn','rrn','crn','pts','demo','fid','client_id'];
const NUMF=['area','price','prima','n','rate','reserva','prn','rrn','crn'],DATEF=['start','pdate','rdate','sdate'],NULLF=['fid','client_id'];
function rowToLot(r){const l={};for(const k of LOT_COLS){let v=r[k];if(v==null)v=(k==='pts'?null:k==='demo'?false:'');else if(NUMF.includes(k))v=+v;l[k]=v}if(!l.demo)delete l.demo;if(!l.fid)delete l.fid;l.pays=[];return l}
function lotToRow(l){const r={};for(const k of LOT_COLS){let v=l[k];if(k==='pts'){r.pts=hasPts(l)?l.pts:null;continue}if(k==='demo'){r.demo=!!v;continue}
  if(NUMF.includes(k)||DATEF.includes(k)||NULLF.includes(k))r[k]=(v===''||v==null||(NUMF.includes(k)&&!isFinite(+v)))?null:(NUMF.includes(k)?+v:v);else r[k]=v==null?'':String(v)}
  if(!r.num)r.num='?';if(!['disp','res','cont','cuo'].includes(r.st))r.st='disp';if(r.n!=null)r.n=Math.max(1,Math.round(r.n));return r}
const PAYF=['note','method','bank','ref','void_reason','dte_code','dte_num'];
function payToRow(p,lid){const r={id:p.id,lot_id:lid,d:p.d,a:r2(+p.a||0),t:p.t||'cuota',rn:p.rn||null,by:p.by||null,void:!!p.void,dte_date:p.dte_date||null};
  for(const k of PAYF)r[k]=p[k]==null?'':String(p[k]);if(!r.method)r.method='efectivo';return r}
const rowToPay=r=>({id:r.id,d:r.d,a:+r.a,t:r.t,note:r.note||'',rn:r.rn,by:r.by,method:r.method||'efectivo',bank:r.bank||'',ref:r.ref||'',void:!!r.void,void_reason:r.void_reason||'',void_at:r.void_at||null,void_by:r.void_by||null,dte_code:r.dte_code||'',dte_num:r.dte_num||'',dte_date:r.dte_date||'',created_at:r.created_at||null});
const CLIF=['name','dui','nit','tel','email','address','beneficiary','notes'];
function cliToRow(c){const r={id:c.id};for(const k of CLIF)r[k]=c[k]==null?'':String(c[k]);if(!r.name.trim())r.name='Sin nombre';return r}
const settingsRow=()=>({name:S.name||'Mi proyecto',cfg:S.cfg,plan:S.img&&S.img.path?{path:S.img.path,w:S.img.w,h:S.img.h}:null});
/* Fotografía de lo último guardado en el servidor, para enviar solo lo que cambió */
let BASE=null,ATTS=[];
function snapMaps(){
  const lots=new Map(),pays=new Map(),free=new Map(),clis=new Map(),rows={lot:{},pay:{},cli:{},payLot:{}};
  for(const l of S.lots){const r=lotToRow(l);rows.lot[l.id]=r;lots.set(l.id,JSON.stringify(r));
    for(const p of l.pays||[]){const pr=payToRow(p,l.id);rows.pay[p.id]=pr;rows.payLot[p.id]=l.id;pays.set(p.id,JSON.stringify(pr))}}
  for(const f of S.free)free.set(f.id,JSON.stringify(f.pts));
  for(const c of S.clients||[]){const r=cliToRow(c);rows.cli[c.id]=r;clis.set(c.id,JSON.stringify(r))}
  return {lots,pays,free,clis,rows,settings:JSON.stringify(settingsRow())};
}
function takeBase(){BASE=snapMaps()}
const DB_OLD='DB_OLD';
async function fetchAll(){
  const page=async(t,cols)=>{let out=[],from=0;for(;;){const {data,error}=await sb.from(t).select(cols).order('id').range(from,from+999);if(error)throw error;out=out.concat(data);if(data.length<1000)break;from+=1000}return out};
  let clients,atts;
  try{[clients,atts]=await Promise.all([page('clients','*'),page('attachments','*')])}
  catch(e){if(e&&(e.code==='42P01'||e.code==='PGRST205'||/clients|attachments|schema cache/i.test(e.message||'')))throw new Error(DB_OLD);throw e}
  const [st,lots,pays,free,profs]=await Promise.all([sb.from('settings').select('*').eq('id',1).maybeSingle(),page('lots','*'),page('payments','*'),page('free_polygons','id,pts'),page('profiles','id,email,name,role,active,created_at')]);
  if(st.error)throw st.error;
  return {settings:st.data,lots,pays,free,profs,clients,atts};
}
let IMGCACHE={path:null,url:null};
async function applyServer(D){
  const s=D.settings||{name:'Mi proyecto',cfg:{},plan:null};
  const byLot=new Map();const L=D.lots.map(rowToLot);for(const l of L)byLot.set(l.id,l);
  for(const r of D.pays){const l=byLot.get(r.lot_id);if(l)l.pays.push(rowToPay(r))}
  let img=null;
  if(s.plan&&s.plan.path){
    if(IMGCACHE.path!==s.plan.path){const {data,error}=await sb.storage.from('planos').download(s.plan.path);if(!error&&data){if(IMGCACHE.url)URL.revokeObjectURL(IMGCACHE.url);IMGCACHE={path:s.plan.path,url:URL.createObjectURL(data)}}}
    if(IMGCACHE.path===s.plan.path)img={src:IMGCACHE.url,w:s.plan.w,h:s.plan.h,path:s.plan.path};
  }
  PROFILES={};for(const p of D.profs)PROFILES[p.id]=p;
  const o={v:4,ts:Date.now(),sample:false,name:s.name,seq:0,fseq:0,img,lots:L,free:D.free.map(f=>({id:f.id,pts:f.pts})),clients:D.clients.map(c=>{const x={id:c.id};for(const k of CLIF)x[k]=c[k]||'';return x}),cfg:s.cfg||{},rseq:0};
  migrate(o);
  for(const l of o.lots){const m=/^L(\d+)$/.exec(l.id);if(m)o.seq=Math.max(o.seq,+m[1])}
  for(const f of o.free){const m=/^F(\d+)$/.exec(f.id);if(m)o.fseq=Math.max(o.fseq,+m[1])}
  ATTS=D.atts||[];
  S=o;takeBase();
  if(SESSION)ME_PROFILE=PROFILES[SESSION.user.id]||ME_PROFILE;
  if(DET&&(!S.img||DET.src!==S.img.src))DET=null;
}
/* ---------- guardar cambios ---------- */
let syncTimer=null,SYNCING=null,PENDING=false;
function queueSync(){PENDING=true;setSave('Guardando…');clearTimeout(syncTimer);syncTimer=setTimeout(()=>syncNow(),350)}
function syncNow(){
  clearTimeout(syncTimer);
  if(SYNCING)return SYNCING.then(()=>PENDING?syncNow():null);
  SYNCING=doSync().finally(()=>{SYNCING=null});
  return SYNCING;
}
const chunks=(a,n=500)=>{const o=[];for(let i=0;i<a.length;i+=n)o.push(a.slice(i,i+n));return o};
async function doSync(){
  if(!sb||!BASE||!LOADED)return;
  PENDING=false;
  const cur=snapMaps(),R=cur.rows;
  const diff=(a,b)=>{const ins=[],upd=[],del=[];for(const [k,v] of b){if(!a.has(k))ins.push(k);else if(a.get(k)!==v)upd.push(k)}for(const k of a.keys())if(!b.has(k))del.push(k);return {ins,upd,del}};
  const dl=diff(BASE.lots,cur.lots),dp=diff(BASE.pays,cur.pays),dfr=diff(BASE.free,cur.free),dc=diff(BASE.clis,cur.clis);
  const dS=cur.settings!==BASE.settings;
  const any=[dl,dp,dfr,dc].some(d=>d.ins.length||d.upd.length||d.del.length)||dS;
  if(!any){setSave('Guardado');return}
  const E=r=>{if(r.error)throw r.error;return r};
  try{
    /* los pagos nunca se borran (se anulan); solo desaparecen con un lote de ejemplo borrado */
    const gone=new Set(dl.del),badDel=dp.del.filter(id=>!gone.has(BASE.rows.payLot[id]));
    if(badDel.length){const e=new Error('Los pagos registrados no se borran ni se deshacen: anúlalos con su motivo');e.code='LOCAL';throw e}
    if(dS)E(await sb.from('settings').update(settingsRow()).eq('id',1));
    for(const c of chunks(dc.ins))E(await sb.from('clients').insert(c.map(id=>R.cli[id])));
    for(const id of dc.upd){const {id:_,...r}=R.cli[id];E(await sb.from('clients').update(r).eq('id',id))}
    for(const c of chunks(dl.ins))E(await sb.from('lots').insert(c.map(id=>R.lot[id])));
    if(ROLE==='admin'){for(const c of chunks(dl.upd))E(await sb.from('lots').upsert(c.map(id=>R.lot[id])))}
    else for(const id of dl.upd){const {id:_,...r}=R.lot[id];E(await sb.from('lots').update(r).eq('id',id))}
    for(const c of chunks(dp.ins)){const r=E(await sb.from('payments').insert(c.map(id=>{const x={...R.pay[id]};if(x.rn==null)delete x.rn;return x})).select('id,rn,created_at'));
      for(const row of r.data||[]){for(const l of S.lots){const p=(l.pays||[]).find(q=>q.id===row.id);if(p){p.rn=row.rn;p.created_at=row.created_at;break}}}}
    for(const id of dp.upd){const {id:_,...r}=R.pay[id];E(await sb.from('payments').update(r).eq('id',id))}
    for(const c of chunks(dl.del))E(await sb.from('lots').delete().in('id',c));
    for(const c of chunks(dc.del))E(await sb.from('clients').delete().in('id',c));
    for(const c of chunks(dfr.ins.concat(dfr.upd)))E(await sb.from('free_polygons').upsert(c.map(id=>({id,pts:S.free.find(f=>f.id===id).pts}))));
    for(const c of chunks(dfr.del))E(await sb.from('free_polygons').delete().in('id',c));
    takeBase();setSave(PENDING?'Guardando…':'Guardado');
    if(dp.ins.length||dp.upd.length)renderAll();
  }catch(err){
    const net=!err||!err.code&&/fetch|network|Failed/i.test(String(err.message||err));
    if(net){setSave('Sin conexión: se reintentará en unos segundos');PENDING=true;setTimeout(()=>syncNow(),5000);return}
    console.error(err);toast('No se guardó un cambio: '+(err.message||'error')+'. Se recargan los datos del servidor.');
    setSave('Error al guardar');await refresh(true);
  }
}
/* ---------- traer cambios de otras oficinas ---------- */
let refreshTimer=null;
function scheduleRefresh(){clearTimeout(refreshTimer);refreshTimer=setTimeout(()=>refresh(),900)}
async function refresh(force){
  if(!sb||!LOADED)return;
  if(!force&&(PENDING||SYNCING||ptrDown||draft.length||cut.length||(dirty&&$('#lf')))){scheduleRefresh();return}
  try{const D=await fetchAll();await applyServer(D);if(sel&&!shape(sel))sel=null;renderAll();if(!$('#modal').hidden&&RREF)openReceipt(RREF,true)}catch(e){console.error(e)}
}
let CHAN=null;
function subscribe(){
  if(CHAN)sb.removeChannel(CHAN);
  CHAN=sb.channel('lotes');
  for(const t of ['lots','payments','free_polygons','settings','profiles','clients','attachments'])CHAN.on('postgres_changes',{event:'*',schema:'public',table:t},()=>scheduleRefresh());
  CHAN.subscribe();
}
let ptrDown=false;

const setSave=t=>{$('#save').textContent=t};
const toast=t=>{const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,4200)};
function saveUI(){try{sessionStorage.setItem(UK,JSON.stringify({sel:isCand(sel)?null:sel,vb,tab,mode:RV?'view':(mode==='split'?'edit':mode),redraw:redrawId}))}catch(e){}}
const snap=()=>JSON.stringify({...S,img:null});
function pushHist(){hist.push(snap());if(hist.length>15)hist.shift()}
function commit(fn){pushHist();fn();renderAll();queueSync();return SYNCING||Promise.resolve()}
function undo(){if(RV||!hist.length||ROLE==='consulta')return;
  const prevS=JSON.parse(hist[hist.length-1]),pv={},pl=new Set((prevS.lots||[]).map(l=>l.id));for(const l of prevS.lots||[])for(const q of l.pays||[])pv[q.id]=q;
  for(const l of S.lots)for(const q of l.pays||[]){const o=pv[q.id];if((!o&&pl.has(l.id))||(o&&!!o.void!==!!q.void)){toast('Los pagos registrados y las anulaciones no se deshacen. Si un pago está mal, anúlalo con su motivo.');return}}
  const p=migrate(JSON.parse(hist.pop()));p.img=S.img;S=p;if(sel&&!shape(sel))sel=null;selVert=null;dirty=false;renderAll();queueSync()}

/* ---------- geometría del mapa ---------- */
const svg=$('#map'),gL=$('#gl'),gF=$('#gf'),gC=$('#gc'),gW=$('#gw'),gH=$('#gh'),gD=$('#gd'),pimg=$('#pimg');
const IW=()=>S.img?S.img.w:1400,IH=()=>S.img?S.img.h:900;
const px=pts=>pts.map(p=>[(+p[0]||0)*IW(),(+p[1]||0)*IH()]);
const toN=p=>[r6(p[0]/IW()),r6(p[1]/IH())];
const ptsAttr=P=>P.map(p=>p[0].toFixed(2)+','+p[1].toFixed(2)).join(' ');
function cen(p){let a=0,x=0,y=0;for(let i=0;i<p.length;i++){const P=p[i],Q=p[(i+1)%p.length],c=P[0]*Q[1]-Q[0]*P[1];a+=c;x+=(P[0]+Q[0])*c;y+=(P[1]+Q[1])*c}
  if(Math.abs(a)<1e-9){let sx=0,sy=0;for(const q of p){sx+=q[0];sy+=q[1]}return [sx/p.length,sy/p.length]}return [x/(3*a),y/(3*a)]}
function bbox(p){const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]}
function lsz(p){const b=bbox(p);return Math.max(3,Math.round(Math.min(b[2]-b[0],b[3]-b[1])*.3*10)/10)}
function pip(pt,P){let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a[1]>pt[1])!==(b[1]>pt[1])&&pt[0]<(b[0]-a[0])*(pt[1]-a[1])/(b[1]-a[1])+a[0])c=!c}return c}
function match(l){
  if(flt==='nopoly'){if(hasPts(l))return false}
  else if(flt!=='all'&&!(flt==='late'?calc(l).late:l.st===flt))return false;
  if(!q)return true;return (l.num+' '+(l.cli||'')+' '+(l.mz||'')).toLowerCase().includes(q);
}
function setVB(){svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);drawDraft();drawHandles();drawWarn()}
function fit(){vb={x:0,y:0,w:IW(),h:IH()};setVB();saveUI()}
function scale(){const r=svg.getBoundingClientRect();return Math.max(vb.w/(r.width||1),vb.h/(r.height||1))}
function pt(e){const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const m=svg.getScreenCTM();if(!m)return [0,0];const r=p.matrixTransform(m.inverse());return [r.x,r.y]}
function zoom(f,cx,cy){if(cx==null){cx=vb.x+vb.w/2;cy=vb.y+vb.h/2}const nw=Math.min(IW()*3,Math.max(IW()/40,vb.w*f)),k=nw/vb.w;vb={x:cx-(cx-vb.x)*k,y:cy-(cy-vb.y)*k,w:nw,h:vb.h*k};setVB()}
function zoomTo(pts,keep){if(!pts||pts.length<3)return;const P=px(pts),b=bbox(P),cx=(b[0]+b[2])/2,cy=(b[1]+b[3])/2;
  if(keep){vb={...vb,x:cx-vb.w/2,y:cy-vb.h/2}}else{const r=svg.getBoundingClientRect(),asp=(r.width||1)/(r.height||1);let w=Math.max(b[2]-b[0],(b[3]-b[1])*asp)*4;w=Math.max(IW()/40,Math.min(IW()*1.2,w));vb={x:cx-w/2,y:cy-w/asp/2,w,h:w/asp}}
  setVB();saveUI()}

/* ---------- dibujo ---------- */
function drawMap(){
  const has=!!S.img;$('#empty').hidden=has;pimg.style.display=has?'':'none';
  if(has){if(pimg.getAttribute('href')!==S.img.src)pimg.setAttribute('href',S.img.src);pimg.setAttribute('width',S.img.w);pimg.setAttribute('height',S.img.h)}
  gL.setAttribute('class',RV?'ghost':'');gF.setAttribute('class',RV?'ghost':'');
  const recs=S.lots.filter(hasPts).sort((a,b)=>(a.id===sel)-(b.id===sel));
  gL.innerHTML=recs.map(l=>{const P=px(l.pts),c=color(l),[cx,cy]=cen(P),fs=lsz(P);
    return `<g class="lot${l.id===sel?' sel':''}${match(l)?'':' dim'}" data-id="${esc(l.id)}"><title>${esc(l.num)} · ${esc(stText(l))}</title><polygon points="${ptsAttr(P)}" fill="${c}" stroke="${c}"/><text x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" font-size="${fs}" stroke-width="${(fs*.22).toFixed(2)}">${esc(l.num)}</text></g>`}).join('');
  gF.innerHTML=S.free.filter(hasPts).map(f=>`<g class="free${f.id===sel?' sel':''}" data-id="${esc(f.id)}"><title>Polígono sin vincular</title><polygon points="${ptsAttr(px(f.pts))}"/></g>`).join('');
  gC.innerHTML=RV?CAND.map(c=>`<g class="cand ${c.ok?'ok':'no'}${c.id===sel?' sel':''}" data-id="${c.id}"><polygon points="${ptsAttr(px(c.pts))}"/></g>`).join(''):'';
  svg.style.aspectRatio=IW()+' / '+IH();
  svg.classList.toggle('cross',mode==='draw'||mode==='split'||pickColor);
  drawHandles();drawWarn();
}
function drawWarn(){if(!RV){gW.innerHTML='';return}const r=(5*scale()).toFixed(2);gW.innerHTML=CAND.filter(c=>c.why.length&&!c.seen).map(c=>{const m=cen(px(c.pts));return `<circle cx="${m[0].toFixed(2)}" cy="${m[1].toFixed(2)}" r="${r}"/>`}).join('')}
function updShape(id){
  const g=svg.querySelector(`[data-id="${CSS.escape(id)}"]`),s=shape(id);if(!g||!s)return;
  const P=px(s.pts);g.querySelector('polygon').setAttribute('points',ptsAttr(P));
  const t=g.querySelector('text');if(t){const c=cen(P);t.setAttribute('x',c[0]);t.setAttribute('y',c[1])}
  drawHandles();
}
function drawHandles(){
  const s=mode==='edit'&&shape(sel);
  if(!s||!hasPts(s)||(RV&&!isCand(sel))){gH.innerHTML='';return}
  const P=px(s.pts),k=scale(),n=P.length;let h='';
  for(let i=0;i<n;i++){const a=P[i],b=P[(i+1)%n],r=5*k;h+=`<rect data-h="m${i}" class="hm" x="${(a[0]+b[0])/2-r}" y="${(a[1]+b[1])/2-r}" width="${2*r}" height="${2*r}" rx="${r*.3}"><title>Agregar vértice</title></rect>`}
  for(let i=0;i<n;i++)h+=`<circle data-h="v${i}" class="hv${i===selVert?' on':''}" cx="${P[i][0]}" cy="${P[i][1]}" r="${8*k}"/>`;
  gH.innerHTML=h;
}
function drawDraft(){
  if(mode==='split'&&cut.length){const a=cut[0],b=hover||a;gD.innerHTML=`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><circle cx="${a[0]}" cy="${a[1]}" r="${6*scale()}"/>`;return}
  if(mode!=='draw'||!draft.length){gD.innerHTML='';return}
  const s=scale(),line=hover?[...draft,hover]:draft;
  gD.innerHTML=(draft.length>2?`<polygon points="${ptsAttr(draft)}"/>`:'')+`<polyline points="${ptsAttr(line)}"/>`+draft.map((p,i)=>`<circle cx="${p[0]}" cy="${p[1]}" r="${(i===0?8:5)*s}" class="${i===0?'c0':''}"/>`).join('');
}

/* ---------- edición de formas ---------- */
const newFid=()=>{S.fseq=(S.fseq||0)+1;return 'F'+S.fseq};
function newLid(){let n=(S.seq||0)+1;while(byId('L'+n))n++;return n}
function finishDraw(){
  const s=scale();const pts=draft.filter((p,i,a)=>i===0||Math.hypot(p[0]-a[i-1][0],p[1]-a[i-1][1])>4*s);
  if(pts.length>3){const f=pts[0],l=pts[pts.length-1];if(Math.hypot(f[0]-l[0],f[1]-l[1])<10*s)pts.pop()}
  if(pts.length<3){toast('Marca al menos 3 esquinas para formar un polígono.');return}
  draft=[];hover=null;const N=pts.map(toN);
  if(RV){cseq++;const id='C'+cseq;CAND.push({id,pts:N,ok:true,why:['Dibujado a mano'],seen:true});sel=id;mode='edit';renderAll();return}
  if(redrawId&&byId(redrawId)){const id=redrawId;redrawId=null;mode='edit';sel=id;commit(()=>{byId(id).pts=N});toast('Forma guardada en el lote.');return}
  redrawId=null;let fid;commit(()=>{fid=newFid();S.free.push({id:fid,pts:N})});sel=fid;renderAll();
  toast('Polígono creado sin número. Asígnale su lote en el panel.');
}
function doSplit(){
  const s=shape(sel);const a=cut[0],b=cut[1];cut=[];hover=null;drawDraft();
  if(!s||!hasPts(s))return;
  const r=splitPoly(px(s.pts),a,b);
  if(!r){toast('La línea debe cruzar la figura de un lado al otro, una sola vez.');return}
  const [A,B]=r.map(p=>p.map(toN)).sort((x,y)=>Math.abs(sarea(y))-Math.abs(sarea(x)));
  if(isCand(sel)){const i=CAND.indexOf(s);cseq++;CAND.splice(i,1,{...s,pts:A,why:['Dividida a mano'],ok:true,seen:true},{id:'C'+cseq,pts:B,ok:true,why:['Dividida a mano'],seen:true});renderAll();toast('Figura dividida en dos.');return}
  if(sel[0]==='F'){commit(()=>{shape(sel).pts=A;S.free.push({id:newFid(),pts:B})});toast('Polígono dividido en dos.');return}
  const id=sel;commit(()=>{byId(id).pts=A;S.free.push({id:newFid(),pts:B})});toast('El lote conserva la parte mayor; la otra quedó como polígono sin vincular.');
}
function removeVert(){
  const s=shape(sel);if(!s||selVert==null)return;if(s.pts.length<=3){toast('Un polígono necesita al menos 3 vértices.');return}
  const i=selVert;selVert=null;
  if(isCand(sel)){s.pts.splice(i,1);drawMap();renderPanel();return}
  commit(()=>{shape(sel).pts.splice(i,1)});
}
function insertMid(i){
  const s=shape(sel);if(!s)return;const a=s.pts[i],b=s.pts[(i+1)%s.pts.length],m=[r6((a[0]+b[0])/2),r6((a[1]+b[1])/2)];
  if(isCand(sel)){s.pts.splice(i+1,0,m);selVert=i+1;drawMap();renderPanel();return}
  selVert=i+1;commit(()=>{shape(sel).pts.splice(i+1,0,m)});
}
function afterShapeEdit(){if(isCand(sel)){const c=shape(sel);if(c)c.seen=true;drawMap();renderPanel();return}drawMap();renderPanel();renderList();queueSync()}
function setMode(m){
  if(RV&&m==='view')m='edit';
  mode=m;cut=[];hover=null;
  if(m!=='draw'){draft=[];if(!RV&&m!=='edit')redrawId=null}
  if(m!=='edit')selVert=null;
  renderTools();drawMap();drawDraft();renderPanel();saveUI();
}

/* ---------- puntero ---------- */
const PT=new Map();let drag=null,pinch=null,raf=0;
svg.addEventListener('pointerdown',e=>{
  if(e.button>0)return;
  const t=e.target,h=t.closest&&t.closest('[data-h]'),g=t.closest&&t.closest('[data-id]');
  try{svg.setPointerCapture(e.pointerId)}catch(_){}
  PT.set(e.pointerId,{x:e.clientX,y:e.clientY});ptrDown=true;
  if(PT.size===2){const [a,b]=[...PT.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y)||1,vb:{...vb}};drag=null;return}
  drag={x:e.clientX,y:e.clientY,vb:{...vb},moved:false,id:g?g.dataset.id:null,h:h?h.dataset.h:null,s:scale(),kind:null,start:pt(e)};
});
svg.addEventListener('pointermove',e=>{
  if(PT.has(e.pointerId))PT.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&PT.size===2){const [a,b]=[...PT.values()],d=Math.hypot(a.x-b.x,a.y-b.y)||1;vb={...pinch.vb};setVB();const m=pt({clientX:(a.x+b.x)/2,clientY:(a.y+b.y)/2});zoom(pinch.d/d,m[0],m[1]);return}
  if(drag){
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)>5){
      drag.moved=true;const s=shape(sel);
      if(mode==='edit'&&can('plan')&&drag.h&&s){drag.kind='vert';if(!isCand(sel))pushHist();
        if(drag.h[0]==='m'){const i=+drag.h.slice(1),a=s.pts[i],b=s.pts[(i+1)%s.pts.length];s.pts.splice(i+1,0,[(a[0]+b[0])/2,(a[1]+b[1])/2]);drag.vi=i+1;drawHandles()}else drag.vi=+drag.h.slice(1);selVert=drag.vi}
      else if(mode==='edit'&&can('plan')&&drag.id&&drag.id===sel&&s){drag.kind='move';if(!isCand(sel))pushHist();drag.orig=s.pts.map(p=>p.slice())}
      else{drag.kind='pan';svg.style.cursor='grabbing'}
    }
    if(drag.moved){
      if(drag.kind==='pan'){vb={...drag.vb,x:drag.vb.x-dx*drag.s,y:drag.vb.y-dy*drag.s};setVB();return}
      const s=shape(sel);if(!s)return;
      if(drag.kind==='vert'){const p=pt(e);s.pts[drag.vi]=toN([Math.max(0,Math.min(IW(),p[0])),Math.max(0,Math.min(IH(),p[1]))])}
      else{const p=pt(e),ox=(p[0]-drag.start[0])/IW(),oy=(p[1]-drag.start[1])/IH();s.pts=drag.orig.map(q=>[r6(q[0]+ox),r6(q[1]+oy)])}
      cancelAnimationFrame(raf);raf=requestAnimationFrame(()=>updShape(sel));return;
    }
  }
  if((mode==='draw'&&draft.length)||(mode==='split'&&cut.length)){hover=pt(e);cancelAnimationFrame(raf);raf=requestAnimationFrame(drawDraft)}
});
function endPtr(e){
  PT.delete(e.pointerId);if(!PT.size)ptrDown=false;
  if(pinch){if(PT.size<2)pinch=null;drag=null;saveUI();return}
  const d=drag;drag=null;svg.style.cursor='';if(!d)return;
  if(d.moved){if(d.kind==='vert'||d.kind==='move')afterShapeEdit();saveUI();return}
  if(e.type==='pointercancel'||!S.img)return;
  const p=pt(e);
  if(pickColor){pickAt(p);return}
  if(mode!=='view'&&!can('plan')){select(d.id);return}
  if(mode==='draw'){
    if(draft.length>=3){const f=draft[0];if(Math.hypot(p[0]-f[0],p[1]-f[1])<12*scale()){finishDraw();return}}
    draft.push(p);drawDraft();renderTools();return;
  }
  if(mode==='split'){
    if(!sel||!shape(sel)||(RV&&!isCand(sel))){if(d.id&&(!RV||isCand(d.id))){select(d.id);toast('Ahora marca dos puntos de una línea que cruce la figura.')}else toast('Primero toca la figura que quieres dividir.');return}
    cut.push(p);if(cut.length===2)doSplit();else drawDraft();return;
  }
  if(mode==='edit'&&d.h){const i=+d.h.slice(1);if(d.h[0]==='v'){selVert=selVert===i?null:i;drawHandles();renderPanel()}else insertMid(i);return}
  if(RV){if(d.id&&isCand(d.id)){if(sel===d.id){toggleCand(d.id)}else select(d.id)}else select(null);return}
  select(d.id);
}
svg.addEventListener('pointerup',endPtr);svg.addEventListener('pointercancel',endPtr);
svg.addEventListener('dblclick',e=>{e.preventDefault();if(mode==='draw'&&draft.length>=3)finishDraw()});
svg.addEventListener('wheel',e=>{e.preventDefault();const p=pt(e);zoom(Math.exp(Math.max(-60,Math.min(60,e.deltaY))*.004),p[0],p[1]);clearTimeout(svg.wt);svg.wt=setTimeout(saveUI,400)},{passive:false});
document.addEventListener('keydown',e=>{
  if(e.target.closest&&e.target.closest('input,textarea,select'))return;
  const k=e.key;
  if(mode==='draw'&&k==='Enter'){e.preventDefault();finishDraw()}
  else if(mode==='draw'&&(k==='Backspace'||k==='Delete')&&draft.length){e.preventDefault();draft.pop();drawDraft();renderTools()}
  else if(mode==='edit'&&(k==='Backspace'||k==='Delete')&&selVert!=null){e.preventDefault();removeVert()}
  else if(RV&&isCand(sel)&&(k==='a'||k==='A')){setCand(sel,true)}
  else if(RV&&isCand(sel)&&(k==='r'||k==='R')){setCand(sel,false)}
  else if(RV&&(k==='n'||k==='N')){nextFlag()}
  else if(k==='Escape'){if(pickColor){pickColor=false;drawMap()}else if(draft.length||cut.length){draft=[];cut=[];hover=null;drawDraft();renderTools()}else if(mode!=='view'&&!RV)setMode('view');else select(null)}
});

/* ---------- barra de herramientas ---------- */
const MSG={
  edit:'Toca una figura para seleccionarla. Arrastra sus vértices (círculos) para moverlos, toca un cuadrito azul para agregar un vértice o arrastra la figura completa para moverla.',
  draw:'Haz clic en cada esquina. Para cerrar: clic en el primer punto, doble clic o Enter. Arrastra para mover el plano.',
  split:'Toca la figura a dividir y luego marca dos puntos de una línea que la cruce de lado a lado (pueden quedar fuera de la figura). Esc para elegir otra figura.'
};
function renderTools(){
  const P=can('plan');
  document.querySelectorAll('.seg button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.m===mode));b.disabled=(RV&&b.dataset.m==='view')||(b.dataset.m!=='view'&&(!S.img||!P))});
  $('#det').disabled=RV||!S.img||!P;$('#up').disabled=RV||!P;
  const bar=$('#drawbar');bar.hidden=mode==='view'&&!RV;bar.classList.toggle('rv',RV);
  let m=MSG[mode]||'';
  if(mode==='draw'&&redrawId&&!RV)m=`Dibujando la forma del lote ${(byId(redrawId)||{}).num||''}. `+m;
  if(mode==='draw'&&draft.length)m=`${draft.length} punto${draft.length>1?'s':''}. Cierra con clic en el primer punto, doble clic o Enter.`;
  if(RV&&mode==='edit')m='Revisión: primer toque selecciona, segundo toque acepta o rechaza. Verde = aceptada, gris punteado = rechazada, punto naranja = tiene observaciones. '+'Arrastra vértices para corregir.';
  if(RV&&mode==='draw')m='Dibuja un lote que la detección no encontró. '+m;
  $('#dmsg').textContent=m;
  $('#fin').hidden=mode!=='draw';$('#fin').disabled=draft.length<3;
  const bk=$('#bk');
  if(mode==='draw'){bk.hidden=false;bk.textContent='Quitar punto';bk.disabled=!draft.length}
  else if(mode==='edit'){bk.hidden=false;bk.textContent='Quitar vértice';bk.disabled=selVert==null}
  else if(mode==='split'){bk.hidden=false;bk.textContent='Reiniciar corte';bk.disabled=!cut.length}
  $('#cx').textContent=RV?(mode==='edit'?'Ir a la revisión':'Volver a revisar'):'Listo';$('#cx').hidden=RV&&mode==='edit';
  $('#undo').disabled=RV||!hist.length||ROLE==='consulta';
}
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>{if(b.dataset.m!=='view'&&!S.img){pick();return}setMode(b.dataset.m)});
$('#fin').onclick=finishDraw;$('#det').onclick=runDetect;
$('#bk').onclick=()=>{if(mode==='draw'){draft.pop();drawDraft()}else if(mode==='edit')removeVert();else if(mode==='split'){cut=[];hover=null;drawDraft()}renderTools()};
$('#cx').onclick=()=>setMode(RV?'edit':'view');
$('#zi').onclick=()=>{zoom(1/1.4);saveUI()};$('#zo').onclick=()=>{zoom(1.4);saveUI()};$('#zf').onclick=fit;$('#undo').onclick=undo;
const pick=()=>$('#file').click();$('#up').onclick=pick;$('#up2').onclick=pick;$('#start').onclick=pick;
$('#file').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)loadFile(f)};
const mb=$('#mapbox');
mb.addEventListener('dragover',e=>{e.preventDefault();mb.classList.add('over')});
mb.addEventListener('dragleave',()=>mb.classList.remove('over'));
mb.addEventListener('drop',e=>{e.preventDefault();mb.classList.remove('over');const f=e.dataTransfer.files[0];if(f&&!RV)loadFile(f)});

/* ---------- carga del plano ---------- */
function loadScript(u){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=u;s.onload=ok;s.onerror=no;document.head.appendChild(s)})}
async function pdfToCanvas(f){
  const B='../node_modules/pdfjs-dist/build/';
  if(!window.pdfjsLib){await loadScript(B+'pdf.min.js');await loadScript(B+'pdf.worker.min.js')}
  pdfjsLib.GlobalWorkerOptions.workerSrc=B+'pdf.worker.min.js';
  const doc=await pdfjsLib.getDocument({data:new Uint8Array(await f.arrayBuffer())}).promise;
  const pg=await doc.getPage(1),v0=pg.getViewport({scale:1}),v=pg.getViewport({scale:Math.min(5,2600/Math.max(v0.width,v0.height))});
  const c=document.createElement('canvas');c.width=Math.round(v.width);c.height=Math.round(v.height);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
  await pg.render({canvasContext:x,viewport:v}).promise;return c;
}
async function loadFile(f){
  toast('Procesando el plano…');
  let c,png=/png/i.test(f.type);
  try{
    if(f.type==='application/pdf'||/\.pdf$/i.test(f.name)){c=await pdfToCanvas(f);png=true}
    else{const u=URL.createObjectURL(f),im=new Image();im.src=u;await im.decode();const s=Math.min(1,2600/Math.max(im.naturalWidth,im.naturalHeight));c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*s);c.height=Math.round(im.naturalHeight*s);const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u)}
  }catch(e){toast('No pude abrir ese archivo. Prueba con una imagen JPG o PNG del plano.');return}
  const type=png?'image/png':'image/jpeg';
  let blob=await new Promise(r=>c.toBlob(r,type,.92));
  if(png&&blob&&blob.size>6e6){blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.92))}
  if(!blob){toast('No se pudo preparar la imagen.');return}
  const path='plano-'+Date.now()+(blob.type==='image/png'?'.png':'.jpg');
  toast('Subiendo el plano…');
  const up=await sb.storage.from('planos').upload(path,blob,{contentType:blob.type,upsert:false});
  if(up.error){toast('No se pudo subir el plano: '+up.error.message);return}
  if(IMGCACHE.url)URL.revokeObjectURL(IMGCACHE.url);
  const src=URL.createObjectURL(blob);IMGCACHE={path,url:src};
  const keep=!S.sample&&(S.lots.some(hasPts)||S.free.length);
  commit(()=>{if(S.sample){S.lots=[];S.free=[];S.sample=false;S.name='Mi proyecto';S.seq=0;S.fseq=0}S.img={src,w:c.width,h:c.height,path}});
  if(S.sample===false&&hist.length&&!keep)hist=[];
  DET=null;sel=null;fit();setMode('view');
  toast(keep?'Plano reemplazado. Los polígonos se conservaron en la misma posición relativa; revísalos.':'Plano listo. Pulsa “Detectar lotes” o dibuja los polígonos a mano.');
}

/* ---------- detección ---------- */
async function loadDet(){
  const im=new Image();im.src=S.img.src;await im.decode();
  const k=Math.min(1,1600/Math.max(im.naturalWidth,im.naturalHeight)),w=Math.max(1,Math.round(im.naturalWidth*k)),h=Math.max(1,Math.round(im.naturalHeight*k));
  const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(im,0,0,w,h);
  return {src:S.img.src,w,h,data:x.getImageData(0,0,w,h).data};
}
async function runDetect(){
  if(!S.img){pick();return}
  toast('Buscando lotes en el plano…');await new Promise(r=>setTimeout(r,40));
  try{if(!DET||DET.src!==S.img.src)DET=await loadDet()}catch(e){toast('No pude leer la imagen del plano para analizarla.');return}
  const o={gap:DO.gap,minFrac:DO.min*0.00004};
  if(DO.useRef&&DO.ref){o.ref=DO.ref;o.refTol=DO.tol}
  if(DO.view){const k=DET.w/IW();o.roi=[vb.x*k,vb.y*k,(vb.x+vb.w)*k,(vb.y+vb.h)*k]}
  let res;try{res=detectLots(DET.data,DET.w,DET.h,o)}catch(e){toast('La detección falló con este plano.');return}
  const old=[...S.lots.filter(hasPts),...S.free.filter(hasPts)].map(x=>px(x.pts));
  cseq=0;CAND=res.map(r=>{cseq++;const c={id:'C'+cseq,pts:r.pts.map(p=>[r6(p[0]/DET.w),r6(p[1]/DET.h)]),ok:r.ok,why:r.why.slice(),seen:false};
    const m=cen(px(c.pts));if(old.some(P=>pip(m,P))){c.ok=false;c.why.unshift('Ya hay un polígono guardado en esta posición')}return c});
  RV=true;sel=null;selVert=null;draft=[];cut=[];mode='edit';pickColor=false;tabTo('plano');renderAll();
  const A=CAND.filter(c=>c.ok).length;
  toast(CAND.length?`Encontré ${CAND.length} figuras cerradas; ${A} parecen lotes. Revísalas antes de incorporarlas.`:'No encontré figuras cerradas con ese color de línea. Prueba “Tomar color de una línea” en Ajustes.');
}
function setCand(id,v){const c=shape(id);if(!c)return;c.ok=v;c.seen=true;drawMap();renderPanel()}
function toggleCand(id){const c=shape(id);if(c)setCand(id,!c.ok)}
function nextFlag(){
  if(!CAND.length)return;const i0=Math.max(0,CAND.findIndex(c=>c.id===sel));
  for(let k=1;k<=CAND.length;k++){const c=CAND[(i0+k)%CAND.length];if(c.why.length&&!c.seen){select(c.id);zoomTo(c.pts);return}}
  toast('Ya revisaste todas las figuras con observaciones.');
}
function pickAt(p){
  pickColor=false;if(!DET){drawMap();return}
  const x=Math.round(p[0]*DET.w/IW()),y=Math.round(p[1]*DET.h/IH());let r=0,g=0,b=0,n=0,best=null,bs=-1;
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=DET.w||Y>=DET.h)continue;const j=(Y*DET.w+X)*4,R=DET.data[j],G=DET.data[j+1],B=DET.data[j+2],s=Math.max(R,G,B)-Math.min(R,G,B)+(255-Math.max(R,G,B))*.5;if(s>bs){bs=s;best=[R,G,B]}}
  if(!best){drawMap();return}
  DO.ref=best;DO.useRef=true;drawMap();renderPanel();toast('Color tomado. Pulsa “Volver a detectar”.');
}
function endReview(){RV=false;CAND=[];sel=null;selVert=null;draft=[];cut=[];pickColor=false;mode='view';renderAll();saveUI()}

/* ---------- panel ---------- */
const panel=$('#panel');
function select(id){
  if(dirty&&sel&&byId(sel)&&$('#lf')&&can('lots'))saveForm(true);
  sel=id&&shape(id)?id:null;selVert=null;dirty=false;cut=[];drawMap();renderPanel();renderTools();saveUI();
  if(sel&&!RV&&mode==='view'&&innerWidth<900)panel.scrollIntoView({block:'start'});
}
const F=(lab,name,val,type,ex)=>`<label>${lab}<input name="${name}" type="${type||'text'}" value="${esc(val??'')}" ${ex||''}></label>`;
function renderPanel(){
  if(RV)return renderReview();
  const s=sel&&shape(sel);
  if(!s)return renderHome();
  if(sel[0]==='F')return renderFree(s);
  return renderRecord(s);
}
function renderHome(){
  const due=S.lots.filter(x=>x.st==='cuo').map(x=>({x,r:calc(x)})).filter(o=>o.r.next).sort((a,b)=>(b.r.atr-a.r.atr)||(a.r.next<b.r.next?-1:1)).slice(0,8);
  const nf=S.free.length,np=S.lots.filter(l=>!hasPts(l)).length;
  panel.innerHTML=`<h2>Cómo usarlo</h2><ol class="steps"><li><b>Sube el plano</b> del proyecto (imagen o PDF).</li><li><b>Detecta los lotes</b> y revisa cada figura, o dibújalos a mano.</li><li><b>Vincula cada polígono</b> con su número de lote y bloque.</li><li><b>Haz clic en un lote</b> para ver su estado, cliente y pagos.</li></ol>
  ${nf?`<div class="cnt"><span><b>${nf}</b> polígono${nf>1?'s':''} sin vincular</span>${can('plan')?'<button id="nxf">Vincular siguiente</button>':''}</div>`:''}
  ${np?`<div class="cnt"><span><b>${np}</b> registro${np>1?'s':''} sin polígono</span><button id="nxp">Ver en la lista</button></div>`:''}
  <h3 style="margin-top:18px">Próximos cobros</h3>${due.length?`<ul class="due">${due.map(o=>`<li data-id="${esc(o.x.id)}"><span><b>${esc(o.x.num)}</b> · ${esc(o.x.cli||'Sin cliente')}</span><span style="color:${o.r.late?LATE:'inherit'};white-space:nowrap">${o.r.late?o.r.atr+' atrasada'+(o.r.atr>1?'s':''):fd(o.r.next)}</span></li>`).join('')}</ul>`:'<p class="small">Aún no hay lotes en cuotas.</p>'}`;
  panel.querySelectorAll('.due li').forEach(li=>li.onclick=()=>{select(li.dataset.id);zoomTo((byId(li.dataset.id)||{}).pts,true)});
  const a=$('#nxf');if(a)a.onclick=()=>{const f=S.free[0];select(f.id);zoomTo(f.pts)};
  const b=$('#nxp');if(b)b.onclick=()=>{flt='nopoly';renderStats();renderList();tabTo('lista')};
}
function shapeTools(s,isRec){
  if(!hasPts(s))return '';
  const ed=mode==='edit';
  return `<div class="row">${ed?`<button id="svx" ${selVert==null?'disabled':''}>Quitar vértice</button>`:`<button id="sed">Editar forma</button>`}<button id="ssp">Dividir</button>${isRec?`<button id="sun">Desvincular polígono</button>`:''}<button id="sdl" class="dang">Eliminar polígono</button></div>
  ${ed?`<p class="small">${s.pts.length} vértices. Arrastra los círculos para moverlos, toca un cuadrito azul para agregar un vértice o arrastra la figura para moverla.</p>`:''}`;
}
function bindShapeTools(s,isRec){
  const q1=$('#svx');if(q1)q1.onclick=removeVert;
  const q2=$('#sed');if(q2)q2.onclick=()=>setMode('edit');
  const q3=$('#ssp');if(q3)q3.onclick=()=>{setMode('split');toast('Marca dos puntos de una línea que cruce la figura.')};
  const q4=$('#sun');if(q4)q4.onclick=()=>{let fid;const id=s.id;commit(()=>{fid=newFid();S.free.push({id:fid,pts:byId(id).pts});byId(id).pts=null});sel=fid;renderAll();toast('El polígono quedó sin vincular; el registro del lote se conserva.')};
  const q5=$('#sdl');if(q5)q5.onclick=()=>{if(!q5.dataset.c){q5.dataset.c=1;q5.textContent='¿Seguro? Toca otra vez';setTimeout(()=>{if(q5.isConnected){q5.textContent='Eliminar polígono';delete q5.dataset.c}},3500);return}
    const id=s.id;if(isRec){commit(()=>{byId(id).pts=null});toast('Polígono eliminado. El registro del lote se conserva.')}else{sel=null;commit(()=>{S.free=S.free.filter(f=>f.id!==id)});toast('Polígono eliminado.')}};
}
const norm=s=>String(s??'').trim().toLowerCase().replace(/\s+/g,' ');
const normMz=s=>norm(s).replace(/^(manzana|mz\.?|bloque|bl\.?|pol[ií]gono|pol\.?)\s*/,'');
function findRec(num,mz){const n=norm(num),m=normMz(mz);let r=S.lots.filter(l=>norm(l.num)===n);if(m)r=r.filter(l=>normMz(l.mz)===m);return r}
function renderFree(f){
  if(!can('plan')){panel.innerHTML=`<div class="ph"><div><h2>Polígono sin vincular</h2><p class="small" style="margin:6px 0 0">Esta figura aún no está asignada a ningún lote. Un administrador debe vincularla.</p></div><button id="pclose" aria-label="Cerrar">✕</button></div>`;$('#pclose').onclick=()=>select(null);return}
  const opts=S.lots.filter(l=>!hasPts(l)).sort((a,b)=>String(a.num).localeCompare(String(b.num),'es',{numeric:true}));
  const mzs=[...new Set(S.lots.map(l=>l.mz).filter(Boolean))];
  panel.innerHTML=`<div class="ph"><div><h2>Polígono sin vincular</h2><p class="small" style="margin:6px 0 0">Escribe el número de lote y el bloque tal como están en tus registros. No se asigna ningún número automáticamente.</p></div><button id="pclose" aria-label="Cerrar">✕</button></div>
  <form id="lk" autocomplete="off"><div class="g2">${F('Número de lote','num','','text','list="dlnum" required')}${F('Bloque / polígono','mz','','text','list="dlmz"')}</div>
  <datalist id="dlnum">${opts.map(l=>`<option value="${esc(l.num)}">${esc(l.mz||'')}</option>`).join('')}</datalist><datalist id="dlmz">${mzs.map(m=>`<option value="${esc(m)}">`).join('')}</datalist>
  <button class="pri" type="submit">Vincular</button></form><div id="lkmsg"></div>
  ${opts.length?`<label style="margin-top:12px">O elige un registro que aún no tiene polígono<select id="lksel"><option value="">— ${opts.length} registro${opts.length>1?'s':''} sin polígono —</option>${opts.map(l=>`<option value="${esc(l.id)}">${esc(l.num)}${l.mz?' · '+esc(l.mz):''}</option>`).join('')}</select></label>`:''}
  <div class="sect"><h3>Forma</h3>${shapeTools(f,false)}</div>`;
  $('#pclose').onclick=()=>select(null);
  bindShapeTools(f,false);
  const fid=f.id;
  const link=rid=>{sel=rid;commit(()=>{const ff=S.free.find(x=>x.id===fid),r=byId(rid);r.pts=ff.pts;S.free=S.free.filter(x=>x.id!==fid)});toast('Polígono vinculado al lote '+(byId(rid)||{}).num+'.');
    const nx=S.free[0];if(nx&&mode==='view'){} };
  const ls=$('#lksel');if(ls)ls.onchange=()=>{if(ls.value)link(ls.value)};
  $('#lk').onsubmit=e=>{e.preventDefault();const E=e.target.elements,num=E.num.value.trim(),mz=E.mz.value.trim(),msg=$('#lkmsg');
    if(!num){return}
    const m=findRec(num,mz);
    if(m.length>1){msg.innerHTML=`<div class="flag warn">Hay ${m.length} lotes con el número ${esc(num)}. Indica también el bloque o polígono.</div>`;return}
    if(m.length===1){const r=m[0];if(hasPts(r)){msg.innerHTML=`<div class="flag warn">El lote ${esc(r.num)} ya tiene un polígono en el plano.</div><div class="row"><button id="lkre">Reemplazar su forma por esta</button><button id="lkgo">Ver ese lote</button></div>`;
        $('#lkgo').onclick=()=>{select(r.id);zoomTo(r.pts,true)};
        $('#lkre').onclick=()=>{sel=r.id;commit(()=>{const ff=S.free.find(x=>x.id===fid),rr=byId(r.id);S.free=S.free.filter(x=>x.id!==fid);S.free.push({id:newFid(),pts:rr.pts});rr.pts=ff.pts});toast('Forma reemplazada; la anterior quedó como polígono sin vincular.')};return}
      link(r.id);return}
    msg.innerHTML=`<div class="flag warn">No existe un registro con el lote ${esc(num)}${mz?' del bloque '+esc(mz):''}.</div><p class="small">Puedes crearlo ahora solo con el número y el bloque; el resto de datos (área, precio, cliente) se completa después. Su estado inicial será “Disponible”: cámbialo si no corresponde.</p><div class="row"><button class="pri" id="lknew">Crear registro y vincular</button></div>`;
    $('#lknew').onclick=()=>{const n=newLid(),id='L'+n;sel=id;commit(()=>{const ff=S.free.find(x=>x.id===fid);S.seq=Math.max(S.seq||0,n);S.lots.push({id,num,mz,area:'',price:'',st:'disp',cli:'',dui:'',tel:'',notes:'',pays:[],pts:ff.pts});S.free=S.free.filter(x=>x.id!==fid)});toast('Registro creado y vinculado.')};
  };
}
function renderRecord(l){
  const r=calc(l),c=color(l),cl=cliById(l.client_id);
  const hasRealPays=(l.pays||[]).length&&!l.demo;
  panel.innerHTML=`<div class="ph"><div><h2>Lote ${esc(l.num)}</h2><div class="st"><span class="dot" style="background:${c}"></span>${stText(l)}${l.mz?` · <span class="small">${esc(l.mz)}</span>`:''}${l.demo?' <span class="badge no">Ejemplo</span>':''}</div></div><button id="pclose" aria-label="Cerrar">✕</button></div>
  <form id="lf" autocomplete="off"><fieldset ${can('lots')?'':'disabled'} style="border:0;padding:0;margin:0;min-width:0;display:grid;gap:10px">
    <div class="g2">${F('Número de lote','num',l.num,'text','required')}${F('Bloque / polígono','mz',l.mz)}</div>
    <div class="g2">${F('Área (m²)','area',l.area,'number','step="any" min="0" inputmode="decimal"')}${F('Precio total ($)','price',l.price,'number','step="any" min="0" inputmode="decimal"')}</div>
    <p class="small" id="v2"></p>
    <label>Estado<select name="st">${Object.entries(ST).map(([k,v])=>`<option value="${k}"${l.st===k?' selected':''}>${v.t}</option>`).join('')}</select></label>
    <div data-for="res cont cuo"><input type="hidden" name="client_id" value="${esc(l.client_id||'')}">
      <label>Cliente<input name="cpick" list="dlcli" value="${esc(cl?cliLabel(cl):(l.cli||''))}" placeholder="Busca por nombre o DUI"></label>
      <datalist id="dlcli">${(S.clients||[]).map(x=>`<option value="${esc(cliLabel(x))}">`).join('')}</datalist>
      <div id="cbox" class="small" style="margin-top:6px"></div></div>
    <div data-for="res" class="g2">${F('Reserva acordada ($)','reserva',l.reserva,'number','step="any" min="0"')}${F('Fecha de reserva','rdate',l.rdate,'date')}</div>
    <div data-for="cont">${F('Fecha de venta','sdate',l.sdate,'date')}</div>
    <div data-for="cuo"><div class="g2">${F('Prima acordada ($)','prima',l.prima,'number','step="any" min="0"')}${F('Plazo (meses)','n',l.n,'number','step="1" min="1"')}</div>
      <div class="g2" style="margin-top:10px">${F('Interés anual (%)','rate',l.rate||0,'number','step="any" min="0"')}${F('Fecha 1.ª cuota','start',l.start,'date')}</div>
      <div class="calc" id="cprev"></div></div>
    <label>Notas<textarea name="notes" rows="2">${esc(l.notes)}</textarea></label>
    ${can('lots')?'<div class="row"><button class="pri" type="submit">Guardar cambios</button><span class="small" id="dflag"></span></div>':''}
  </fieldset></form>
  ${l.st!=='disp'?paySection(l,r):''}
  <section class="sect"><h3>Documentos del lote</h3><div id="attL"></div></section>
  <section class="sect"><h3>Polígono en el plano</h3>${!can('plan')?`<p class="small">${hasPts(l)?'Ubicado en el plano.':'Este registro aún no tiene polígono en el plano.'}</p>`:hasPts(l)?shapeTools(l,true):`<p class="small">Este registro aún no tiene polígono.${S.free.length?' Puedes tocar un polígono sin vincular (punteado) y asignarle este número, o dibujarlo:':''}</p><div class="row"><button id="sdraw">Dibujar su polígono</button></div>`}</section>
  <div class="row sect"><button id="ver" ${hasPts(l)?'':'disabled'}>Centrar en plano</button>${can('del')&&!hasRealPays?'<button id="del" class="dang">Eliminar lote</button>':''}</div>
  ${can('del')&&hasRealPays?'<p class="small">Este lote tiene pagos registrados, por eso no se puede borrar.</p>':''}`;
  const f=$('#lf');
  const cbox=()=>{const id=f.elements.client_id.value,x=cliById(id),b=$('#cbox');const typed=f.elements.cpick.value.trim();
    if(x){b.innerHTML=`${x.dui?'DUI '+esc(x.dui)+' · ':''}${x.nit?'NIT '+esc(x.nit)+' · ':''}${x.tel?'Tel. '+esc(x.tel)+' · ':''}<a href="#" id="cgo">Ver ficha del cliente</a>`;$('#cgo').onclick=e=>{e.preventDefault();openClient(x.id)}}
    else if(typed&&can('lots')){b.innerHTML=`No existe ese cliente. <a href="#" id="cnew">Crear «${esc(typed)}»</a>`;$('#cnew').onclick=e=>{e.preventDefault();editClient(null,typed,nc=>{f.elements.client_id.value=nc.id;f.elements.cpick.value=cliLabel(nc);dirty=true;cbox()})}}
    else b.textContent=''};
  f.elements.cpick.addEventListener('input',()=>{const v=f.elements.cpick.value.trim(),x=(S.clients||[]).find(c=>cliLabel(c)===v)||(S.clients||[]).find(c=>norm(c.name)===norm(v));f.elements.client_id.value=x?x.id:'';cbox()});
  cbox();
  const sync=()=>{const v=f.elements.st.value;panel.querySelectorAll('[data-for]').forEach(d=>d.hidden=!d.dataset.for.split(' ').includes(v));
    const a=+f.elements.area.value;$('#v2').textContent=a?`${a.toLocaleString('en-US')} m² = ${(a*V2).toLocaleString('en-US',{maximumFractionDigits:2})} v²`+(+f.elements.price.value?` · ${money(+f.elements.price.value/a,1)} por m²`:''):'';
    if(v==='cuo'){const t=calc({...readForm(f),pays:[]});$('#cprev').innerHTML=t.n?`Cuota mensual: <b>${money(t.cuota,1)}</b> × ${t.n} meses · total a pagar ${money(t.plan,1)}`:'Indica el plazo en meses para calcular la cuota.'}};
  sync();
  f.addEventListener('input',()=>{dirty=true;const df=$('#dflag');if(df)df.textContent='Cambios sin guardar';sync()});
  f.addEventListener('change',sync);
  f.onsubmit=e=>{e.preventDefault();saveForm()};
  $('#pclose').onclick=()=>select(null);
  $('#ver').onclick=()=>{tabTo('plano');zoomTo(l.pts,true)};
  bindShapeTools(l,true);
  renderAtts($('#attL'),{lot_id:l.id});
  const sd=$('#sdraw');if(sd)sd.onclick=()=>{if(!S.img){pick();return}tabTo('plano');setMode('draw');redrawId=l.id;renderTools();saveUI()};
  const del=$('#del');if(del)del.onclick=()=>{if(del.dataset.c){const id=l.id;sel=null;dirty=false;commit(()=>{S.lots=S.lots.filter(x=>x.id!==id)});toast('Lote eliminado. Puedes deshacerlo.');return}del.dataset.c=1;del.textContent='¿Borrar registro y polígono? Toca otra vez';setTimeout(()=>{if(del.isConnected){del.textContent='Eliminar lote';delete del.dataset.c}},3500)};
  bindPaySection(l,r);
}
/* ---------- pagos del lote ---------- */
const METH={efectivo:'Efectivo',transferencia:'Transferencia',deposito:'Depósito',cheque:'Cheque',tarjeta:'Tarjeta',otro:'Otro'};
function payTypes(l,r){
  if(l.st==='res')return [['reserva','Reserva']];
  if(l.st==='cont')return [['contado','Pago del precio'],['reserva','Reserva']];
  const o=[];if(r.primaDue>0)o.push(['prima','Prima']);o.push(['cuota','Cuota']);
  if(S.cfg.lateType!=='none'||r.recPend)o.push(['recargo','Recargo por mora']);
  if(can('del')&&r.recPend)o.push(['exo','Exoneración de recargo']);
  if(r.primaDue<=0&&(+l.prima||0)>0)o.push(['prima','Prima (adicional)']);
  return o;
}
function defAmount(l,r,t){
  if(t==='prima')return r.primaDue||'';if(t==='cuota')return r.cuota||'';if(t==='recargo'||t==='exo')return r.recPend||'';
  if(t==='reserva')return Math.max(0,r2((+l.reserva||0)-sumT(l,'reserva')))||(+l.reserva||'');if(t==='contado')return r.due||'';return '';
}
function paySection(l,r){
  const cl=cliById(l.client_id),tel=(cl&&cl.tel)||l.tel;
  const k=l.st==='cuo'?`<div class="kp"><div>Cuota mensual<b>${money(r.cuota,1)}</b></div><div>Cuotas pagadas<b>${r.pc} de ${r.n}</b></div><div>Cobrado<b>${money(r.paid,1)}</b></div><div>Saldo pendiente<b>${money(r.due,1)}</b></div>${r.primaDue>0?`<div>Prima pendiente<b style="color:${LATE}">${money(r.primaDue,1)}</b></div>`:''}${S.cfg.lateType!=='none'||r.recPaid||r.recExo?`<div>Recargos pendientes<b style="color:${r.recPend?LATE:'inherit'}">${money(r.recPend,1)}</b></div><div>Recargos cobrados<b>${money(r.recPaid,1)}</b></div>`:''}</div>
    <div class="flag ${r.late?'bad':'ok'}">${r.late?`En mora: ${r.atr} cuota${r.atr>1?'s':''} atrasada${r.atr>1?'s':''} (${money(r.atr*r.cuota,1)})`:(r.pc>=r.n&&r.n?'Pagado por completo':`Al día · próximo pago ${fd(r.next)}`)}</div>
    <div class="prog"><i style="width:${r.plan?Math.min(100,r.paid/r.plan*100):0}%"></i></div>`
   :l.st==='cont'?`<div class="kp"><div>Precio<b>${money(r.plan,1)}</b></div><div>Pagado<b>${money(r.paid,1)}</b></div><div>Saldo<b style="color:${r.due?LATE:'inherit'}">${money(r.due,1)}</b></div></div>`
   :`<div class="kp"><div>Reserva acordada<b>${money(r.plan,1)}</b></div><div>Pagado<b>${money(r.paid,1)}</b></div></div>`;
  const types=payTypes(l,r);
  const form=can('pay')?`<form id="pf" class="g2" autocomplete="off"><label>Tipo<select name="t">${types.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>
    <label>Fecha<input type="date" name="d" value="${TODAY}" required></label>
    <label>Monto ($)<input type="number" name="a" step="any" min="0" value="${defAmount(l,r,types[0][0])}" required></label>
    <label>Forma de pago<select name="method">${Object.entries(METH).map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>
    <label data-bk>Banco<input name="bank"></label><label data-bk>N.º de referencia<input name="ref"></label>
    <label style="grid-column:1/-1">Nota<input name="note"></label>
    <button class="pri" style="grid-column:1/-1">Registrar pago y emitir recibo</button></form>`:'';
  const pays=(l.pays||[]).slice().sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:(b.rn||0)-(a.rn||0));
  const list=`<ul class="plist">${pays.map(p=>`<li style="${p.void?'opacity:.6':''}"><b style="${p.void?'text-decoration:line-through':''}">${money(p.a,1)}</b><span>${fd(p.d)} · ${TL[p.t]||'Cuota'}${p.rn?' · N.º '+rnum(p.rn):''} · ${METH[p.method]||'Efectivo'}${p.void?' · <b style="color:var(--late)">ANULADO</b>':(p.t!=='exo'?(p.dte_code||p.dte_num?' · DTE ✓':' · <span title="Sin factura electrónica registrada">sin DTE</span>'):'')}${p.note?' · '+esc(p.note):''}</span>${p.t!=='exo'?`<button data-r="${esc(p.id)}">Recibo</button>`:''}${can('del')&&!p.void?`<button data-v="${esc(p.id)}" class="dang">Anular</button>`:''}</li>`).join('')||'<li class="small">Sin pagos registrados.</li>'}</ul>`;
  return `<section class="sect"><h3>Pagos</h3>${k}${form}${list}
    <div class="row">${l.st==='cuo'?'<button id="ecta">Estado de cuenta</button>':''}${tel?`<a class="btn" id="wa" href="${esc(waLink(l,r))}" target="_blank" rel="noopener">WhatsApp</a>`:''}</div>
    ${l.st==='cuo'&&(sumT(l,'reserva')>0)?'<p class="small">La reserva pagada se abona a la prima.</p>':''}</section>`;
}
function bindPaySection(l,r){
  const on=(id,fn)=>{const b=$('#'+id);if(b)b.onclick=fn};
  on('ecta',()=>{ECL=l.id;tabTo('cobros');const e=$('#ecsec');if(e)e.scrollIntoView({block:'start'})});
  panel.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>openReceipt({lid:l.id,pid:b.dataset.r}));
  panel.querySelectorAll('[data-v]').forEach(b=>b.onclick=()=>openVoid(l.id,b.dataset.v));
  const pf=$('#pf');if(!pf)return;
  const bk=()=>pf.querySelectorAll('[data-bk]').forEach(x=>x.hidden=pf.elements.method.value==='efectivo');bk();
  pf.elements.method.onchange=bk;
  pf.elements.t.onchange=()=>{pf.elements.a.value=defAmount(l,r,pf.elements.t.value)};
  pf.onsubmit=e=>{e.preventDefault();if(dirty)saveForm(true);
    const E=pf.elements,t=E.t.value,d=E.d.value,a=r2(+E.a.value),note=E.note.value.trim(),method=E.method.value,bank=method==='efectivo'?'':E.bank.value.trim(),ref=method==='efectivo'?'':E.ref.value.trim();
    if(!d||!(a>0)){toast('Indica fecha y monto.');return}
    if(t==='exo'&&a>r.recPend+0.001){toast('La exoneración no puede ser mayor que el recargo pendiente.');return}
    if(d>TODAY){toast('La fecha del pago no puede ser futura.');return}
    const pid='p'+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));
    pf.querySelector('button').disabled=true;
    commit(()=>{const x=byId(l.id);x.pays=x.pays||[];x.pays.push({id:pid,d,a,note,t,method,bank,ref,by:ME||null,void:false,void_reason:'',dte_code:'',dte_num:'',dte_date:''})});
    syncNow().then(()=>{const x=byId(l.id),p=x&&(x.pays||[]).find(q=>q.id===pid);if(!p)return;
      if(t==='exo')toast('Exoneración registrada.');else if(p.rn)openReceipt({lid:l.id,pid});else toast('Pago registrado; el recibo se numerará al recuperar la conexión.')})};
}
function openVoid(lid,pid){
  const l=byId(lid),p=l&&(l.pays||[]).find(q=>q.id===pid);if(!p||p.void)return;
  $('#mbody').innerHTML=`<h2 style="font-size:24px">Anular ${p.t==='exo'?'exoneración':'recibo N.º '+rnum(p.rn)}</h2>
    <p>${money(p.a,1)} · ${TL[p.t]} · ${fd(p.d)} · Lote ${esc(l.num)}</p>
    <p class="small">El recibo conserva su número y queda marcado como ANULADO. No se puede deshacer. Si el pago era correcto pero con un dato equivocado, anúlalo y regístralo de nuevo.</p>
    <form id="vf"><label>Motivo de la anulación<textarea name="why" rows="3" required></textarea></label>
    <div class="row"><button class="pri dang" style="background:var(--late);border-color:var(--late);color:#fff">Anular definitivamente</button><button type="button" id="vx">Cancelar</button></div></form>`;
  $('#modal').hidden=false;$('#vx').onclick=closeModal;setTimeout(()=>$('#vf').elements.why.focus(),30);
  $('#vf').onsubmit=e=>{e.preventDefault();const why=e.target.elements.why.value.trim();if(!why)return;closeModal();
    commit(()=>{const q=byId(lid).pays.find(x=>x.id===pid);q.void=true;q.void_reason=why});
    syncNow().then(()=>toast('Recibo anulado.'))};
}
/* ---------- WhatsApp ---------- */
function waPhone(t){let d=String(t||'').replace(/\D/g,'');if(d.length===8)d='503'+d;return d.length>=10?d:''}
function waText(l,r){
  r=r||calc(l);const cl=cliById(l.client_id),C=S.cfg;
  const late=l.st==='cuo'&&r.late;
  const tpl=late?C.waMora:C.waRem;
  const monto=late?r2(r.atr*r.cuota+r.recPend):(l.st==='cuo'?r.cuota:r.due);
  const fecha=late?r.oldest:(r.next||'');
  return String(tpl||'').replace(/\{cliente\}/g,(cl&&cl.name)||l.cli||'cliente').replace(/\{lote\}/g,l.num+(l.mz?' ('+l.mz+')':'')).replace(/\{monto\}/g,m2(monto)).replace(/\{fecha\}/g,fdr(fecha)).replace(/\{atrasadas\}/g,String(r.atr||0)).replace(/\{empresa\}/g,C.empresa||S.name);
}
function waLink(l,r){const cl=cliById(l.client_id),ph=waPhone((cl&&cl.tel)||l.tel);return ph?'https://wa.me/'+ph+'?text='+encodeURIComponent(waText(l,r)):'#'}
function renderReview(){
  const T=CAND.length,A=CAND.filter(c=>c.ok).length,Fl=CAND.filter(c=>c.why.length).length,pend=CAND.filter(c=>c.why.length&&!c.seen).length;
  const c=isCand(sel)&&shape(sel),idx=c?CAND.indexOf(c):-1;
  panel.innerHTML=`<h2>Revisión de la detección</h2>
  <p class="small" style="margin:8px 0">${T} figuras · <b>${A} aceptadas</b> · ${T-A} rechazadas · ${Fl} con observaciones${pend?` (${pend} sin revisar)`:''}. Nada se guarda hasta que pulses “Incorporar”.</p>
  ${c?`<div class="calc"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><b>Figura ${idx+1} de ${T}</b><span class="badge ${c.ok?'ok':'no'}">${c.ok?'Aceptada':'Rechazada'}</span></div>
    <ul class="why">${c.why.length?c.why.map(w=>`<li>${esc(w)}</li>`).join(''):'<li>Sin observaciones: parece un lote.</li>'}</ul>
    <div class="row"><button id="cacc" class="${c.ok?'':'pri'}">Aceptar (A)</button><button id="crej">Rechazar (R)</button><button id="csp">Dividir</button><button id="cvx" ${selVert==null?'disabled':''}>Quitar vértice</button><button id="cdel" class="dang">Borrar figura</button></div></div>`
   :`<p class="calc">Toca una figura para revisarla. Verde = aceptada, gris punteado = rechazada, punto naranja = tiene observaciones sin revisar. Las figuras recortadas por el borde de la imagen no se proponen.</p>`}
  <div class="row"><button id="rvnext">Siguiente con observaciones (N)</button><button id="rvall">Aceptar recomendadas</button><button id="rvnone">Rechazar todas</button><button id="rvdraw">Dibujar uno que falta</button></div>
  <details class="opts sect"><summary>Ajustes de detección</summary>
    <label>Color de las líneas de los lotes<select id="oc"><option value="auto">Anaranjado (automático)</option><option value="ref" ${DO.ref?'':'disabled'}>Color tomado del plano</option></select></label>
    <div class="row" style="margin-top:6px"><button id="opick">Tomar color de una línea</button>${DO.ref?`<span class="sw" style="background:rgb(${DO.ref.map(Number).join(',')})"></span>`:''}</div>
    <label>Tolerancia del color tomado: <b id="otolv">${DO.tol}</b><input type="range" id="otol" min="20" max="160" value="${DO.tol}"></label>
    <label>Cerrar cortes en las líneas: <b id="ogapv">${DO.gap} px</b><input type="range" id="ogap" min="0" max="3" step="1" value="${DO.gap}"></label>
    <label>Ignorar figuras pequeñas: <b id="ominv">${DO.min}</b><input type="range" id="omin" min="1" max="15" step="1" value="${DO.min}"></label>
    <label class="chk"><input type="checkbox" id="oview" ${DO.view?'checked':''}> Detectar solo en la zona que se ve ahora</label>
    <button id="orun">Volver a detectar</button>
    <p class="small">Volver a detectar reemplaza la revisión actual.</p>
  </details>
  <div class="row sect"><button class="pri" id="rvok" ${A?'':'disabled'}>Incorporar ${A} figura${A===1?'':'s'}</button><button id="rvcancel">Cancelar detección</button></div>
  <p class="small">Las figuras incorporadas quedan como polígonos sin vincular. Después se les asigna su número de lote y bloque uno por uno.</p>`;
  const on=(id,fn)=>{const b=$('#'+id);if(b)b.onclick=fn};
  if(c){on('cacc',()=>setCand(c.id,true));on('crej',()=>setCand(c.id,false));on('cvx',removeVert);on('csp',()=>{setMode('split');toast('Marca dos puntos de una línea que cruce la figura.')});
    on('cdel',()=>{CAND=CAND.filter(x=>x.id!==c.id);sel=null;drawMap();renderPanel()})}
  on('rvnext',nextFlag);
  on('rvall',()=>{CAND.forEach(x=>{x.ok=!x.why.length||x.why.every(w=>/a mano/.test(w))});drawMap();renderPanel()});
  on('rvnone',()=>{CAND.forEach(x=>x.ok=false);drawMap();renderPanel()});
  on('rvdraw',()=>setMode('draw'));
  $('#oc').value=DO.useRef&&DO.ref?'ref':'auto';$('#oc').onchange=e=>{DO.useRef=e.target.value==='ref'};
  on('opick',()=>{pickColor=true;drawMap();toast('Toca una línea de lote en el plano (acerca el zoom para atinarle).')});
  const rng=(id,key,suf)=>{$('#'+id).oninput=e=>{DO[key]=+e.target.value;$('#'+id+'v').textContent=DO[key]+(suf||'')}};
  rng('otol','tol');rng('ogap','gap',' px');rng('omin','min');
  $('#oview').onchange=e=>{DO.view=e.target.checked};
  on('orun',runDetect);
  const ok=$('#rvok');ok.onclick=()=>{const acc=CAND.filter(x=>x.ok);if(!acc.length)return;RV=false;CAND=[];sel=null;selVert=null;mode='view';
    commit(()=>{for(const x of acc)S.free.push({id:newFid(),pts:x.pts})});saveUI();
    toast(`${acc.length} polígonos agregados sin vincular. Toca cada uno (punteado) para asignarle su lote.`)};
  const cc=$('#rvcancel');cc.onclick=()=>{if(A&&!cc.dataset.c){cc.dataset.c=1;cc.textContent='¿Descartar la revisión? Toca otra vez';setTimeout(()=>{if(cc.isConnected){cc.textContent='Cancelar detección';delete cc.dataset.c}},3500);return}endReview()};
}
function readForm(f){
  const o={},E=f.elements;
  for(const k of ['num','mz','st','rdate','sdate','start','notes','client_id'])o[k]=(E[k]?E[k].value:'').trim();
  for(const k of ['area','price','reserva','prima','n','rate']){const v=E[k]?E[k].value:'';o[k]=v===''?'':+v}
  return o;
}
function saveForm(quiet){
  const f=$('#lf'),l=sel&&byId(sel);if(!f||!l)return;const o=readForm(f);
  if(!o.num){toast('El número de lote no puede quedar vacío.');return}
  const typed=f.elements.cpick?f.elements.cpick.value.trim():'';
  if(o.st!=='disp'&&typed&&!o.client_id){toast('Elige un cliente de la lista o créalo con el enlace «Crear».');return}
  if(o.st==='disp'){o.client_id=''}
  const c=cliById(o.client_id);o.cli=c?c.name:'';o.dui=c?c.dui:'';o.tel=c?c.tel:'';
  dirty=false;const id=l.id;commit(()=>Object.assign(byId(id),o));if(!quiet)toast('Cambios guardados.');
}
/* ---------- clientes ---------- */
const cliById=id=>id?(S.clients||[]).find(c=>c.id===id)||null:null;
const cliLabel=c=>c.name+(c.dui?' · '+c.dui:'');
const newCid=()=>'K'+(crypto.randomUUID?crypto.randomUUID().replace(/-/g,'').slice(0,16):Date.now().toString(36)+Math.random().toString(36).slice(2,8));
function syncClientLots(cid){const c=cliById(cid);if(!c)return;for(const l of S.lots)if(l.client_id===cid){l.cli=c.name;l.dui=c.dui;l.tel=c.tel}}
function editClient(cid,presetName,done){
  const c=cliById(cid)||{id:null,name:presetName||'',dui:'',nit:'',tel:'',email:'',address:'',beneficiary:'',notes:''};
  const ro=!can('lots');
  $('#mbody').innerHTML=`<h2 style="font-size:24px">${c.id?'Cliente':'Nuevo cliente'}</h2>
    <form id="cf2" autocomplete="off"><fieldset ${ro?'disabled':''} style="border:0;padding:0;margin:0;min-width:0;display:grid;gap:10px">
    ${F('Nombre completo','name',c.name,'text','required')}
    <div class="g2">${F('DUI','dui',c.dui)}${F('NIT','nit',c.nit)}</div>
    <div class="g2">${F('Teléfono','tel',c.tel,'tel')}${F('Correo','email',c.email,'email')}</div>
    ${F('Dirección','address',c.address)}
    ${F('Beneficiario','beneficiary',c.beneficiary)}
    <label>Notas<textarea name="notes" rows="2">${esc(c.notes)}</textarea></label>
    <div class="row">${ro?'':'<button class="pri">Guardar cliente</button>'}<button type="button" id="cfx">Cerrar</button></div></fieldset></form>`;
  $('#modal').hidden=false;$('#cfx').onclick=closeModal;
  $('#cf2').onsubmit=e=>{e.preventDefault();const E=e.target.elements,o={};for(const k of CLIF)o[k]=(E[k]?E[k].value:'').trim();
    if(!o.name){toast('Escribe el nombre del cliente.');return}
    const dup=o.dui&&(S.clients||[]).find(x=>x.id!==c.id&&x.dui===o.dui);if(dup){toast('Ya existe un cliente con ese DUI: '+dup.name+'.');return}
    let id=c.id;closeModal();
    commit(()=>{if(id){Object.assign(cliById(id),o);syncClientLots(id)}else{id=newCid();S.clients.push({id,...o})}});
    toast('Cliente guardado.');if(done)done(cliById(id));if(tab==='clientes')renderClientes()};
}
function openClient(cid){CSEL=cid;tabTo('clientes')}
/* ---------- resumen y lista ---------- */
function renderStats(){
  const n={disp:0,res:0,cont:0,cuo:0};let late=0,vend=0,cob=0,por=0,np=0;
  for(const l of S.lots){n[l.st]=(n[l.st]||0)+1;const r=calc(l);if(r.late)late++;if(!hasPts(l))np++;if(l.st==='cont'||l.st==='cuo')vend+=+l.price||0;cob+=r.paid;por+=r.due}
  const T=S.lots.length||1;$('#nTot').textContent=S.lots.length;
  $('#sbar').innerHTML=Object.keys(ST).map(k=>`<i style="width:${n[k]/T*100}%;background:${ST[k].c}" title="${ST[k].p}"></i>`).join('');
  const ch=[['all','Todos',S.lots.length,null],...Object.keys(ST).map(k=>[k,ST[k].p,n[k],ST[k].c]),['late','En mora',late,LATE]];
  if(np)ch.push(['nopoly','Sin polígono',np,'#fff']);
  $('#chips').innerHTML=ch.map(([k,t,c,col])=>`<button data-f="${k}" aria-pressed="${flt===k}">${col?`<span class="dot" style="background:${col};border:1px solid rgba(0,0,0,.3)"></span>`:''}${t} <b>${c}</b></button>`).join('');
  $('#chips').querySelectorAll('button').forEach(b=>b.onclick=()=>{flt=flt===b.dataset.f?'all':b.dataset.f;renderStats();drawMap();renderList()});
  $('#money').innerHTML=`<div><small>Valor vendido</small><span class="num">${money(vend)}</span></div><div><small>Cobrado</small><span class="num">${money(cob)}</span></div><div><small>Por cobrar</small><span class="num">${money(por)}</span></div>`;
}
function renderList(){
  const rows=S.lots.filter(match).sort((a,b)=>String(a.mz||'').localeCompare(String(b.mz||''),'es',{numeric:true})||String(a.num).localeCompare(String(b.num),'es',{numeric:true}));
  $('#lt').textContent=`${rows.length} lote${rows.length===1?'':'s'}${flt!=='all'?' · '+(flt==='late'?'En mora':flt==='nopoly'?'Sin polígono':ST[flt].p):''}`;
  $('#ltab').innerHTML=rows.length?`<table class="stack"><thead><tr><th>Lote</th><th>Bloque</th><th>Estado</th><th>Cliente</th><th class="r">Precio</th><th class="r">Cobrado</th><th class="r">Saldo</th><th>Próximo pago</th><th>Plano</th></tr></thead><tbody>${rows.map(l=>{const r=calc(l);
    return `<tr data-id="${esc(l.id)}"><td><b>${esc(l.num)}</b></td><td>${esc(l.mz)}</td><td><span class="dot" style="background:${color(l)}"></span> ${r.late?`En mora (${r.atr})`:(ST[l.st]||ST.disp).t}</td><td>${esc(l.cli)}</td><td class="r">${l.price!==''&&l.price!=null?money(l.price):''}</td><td class="r">${r.paid?money(r.paid):''}</td><td class="r">${r.due?money(r.due):''}</td><td>${r.next?fd(r.next):''}</td><td>${hasPts(l)?'Sí':'Sin polígono'}</td></tr>`}).join('')}</tbody></table>`:'<p class="small">No hay lotes que coincidan.</p>';
  $('#ltab').querySelectorAll('tr[data-id]').forEach(tr=>tr.onclick=()=>{if(RV)return;tabTo('plano');select(tr.dataset.id);const l=byId(tr.dataset.id);if(hasPts(l))zoomTo(l.pts,true)});
}
function tabTo(t){tab=t;$('#plano').hidden=t!=='plano';$('#lista').hidden=t!=='lista';$('#cobros').hidden=t!=='cobros';$('#clientes').hidden=t!=='clientes';if(t==='cobros')renderCobros();if(t==='clientes')renderClientes();document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===t)));if(t==='plano'&&vb)setVB();saveUI()}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>tabTo(b.dataset.tab));
$('#q').addEventListener('input',e=>{q=e.target.value.trim().toLowerCase();drawMap();renderList()});
$('#pname').addEventListener('change',e=>{const v=e.target.value.trim()||'Mi proyecto';commit(()=>{S.name=v})});

/* ---------- importar registros ---------- */
function splitRow(s,d){const o=[];let cur='',qq=false;for(let i=0;i<s.length;i++){const ch=s[i];if(qq){if(ch==='"'){if(s[i+1]==='"'){cur+='"';i++}else qq=false}else cur+=ch}else if(ch==='"')qq=true;else if(ch===d){o.push(cur);cur=''}else cur+=ch}o.push(cur);return o.map(x=>x.trim())}
const COLS=[['num',/^(n[uú]m(ero)?\.?\s*(de\s*)?lote|lote|n[uú]mero|n°|no\.?)$/],['mz',/^(manzana|mz\.?|bloque|pol[ií]gono|pol\.?|sector)/],['area',/^([aá]rea|superficie)/],['price',/^(precio|valor)/],['st',/^estado/],['cli',/^(cliente|comprador|propietario)/],['dui',/^(dui|documento)/],['tel',/^(tel[eé]fono|tel\.?|celular)/],['prima',/^prima/],['n',/^(plazo|meses|n[uú]mero de cuotas)/],['rate',/^(inter[eé]s|tasa)/],['start',/^(fecha.*(primera|1).*cuota|inicio)/],['reserva',/^(reserva|monto de reserva)/],['notes',/^(notas?|observaci)/]];
const num$=v=>{const t=String(v).replace(/[^0-9.\-]/g,'');return t===''?'':+t};
function date$(v){v=String(v).trim();let m=v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return m[1]+'-'+pad(+m[2])+'-'+pad(+m[3]);m=v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);if(m)return m[3]+'-'+pad(+m[2])+'-'+pad(+m[1]);return ''}
function st$(v){v=norm(v);if(!v)return '';if(/dispon|libre/.test(v))return 'disp';if(/reserv/.test(v))return 'res';if(/contado|vendid|cancelad|pagad/.test(v))return 'cont';if(/cuota|financ|plazo|cr[eé]dito|mora/.test(v))return 'cuo';return null}
$('#doin').onclick=()=>{if(!can('cfg'))return;
  const t=$('#tin').value;const lines=t.split(/\r?\n/).filter(x=>x.trim());if(lines.length<2){toast('Pega la tabla con su fila de encabezados y al menos una fila de datos.');return}
  const d=lines[0].includes('\t')?'\t':(lines[0].split(';').length>lines[0].split(',').length?';':',');
  const hd=splitRow(lines[0],d).map(h=>{const n=norm(h);const c=COLS.find(([,re])=>re.test(n));return c?c[0]:null});
  if(!hd.includes('num')){toast('No encontré una columna “Lote” o “Número de lote” en los encabezados.');return}
  let cr=0,up=0,skip=0,bad=0;
  commit(()=>{for(const ln of lines.slice(1)){const cells=splitRow(ln,d),o={};hd.forEach((k,i)=>{if(k&&cells[i]!=null&&cells[i]!=='')o[k]=cells[i]});
    if(!o.num){skip++;continue}
    for(const k of ['area','price','prima','n','rate','reserva'])if(k in o)o[k]=num$(o[k]);
    if('start' in o)o.start=date$(o.start);
    if('st' in o){const s=st$(o.st);if(s)o.st=s;else{delete o.st;bad++}}
    if(o.cli){const nm=String(o.cli).trim(),du=String(o.dui||'').trim();
      let c=(S.clients||[]).find(x=>du?x.dui===du:norm(x.name)===norm(nm));
      if(!c){c={id:newCid(),name:nm,dui:du,nit:'',tel:o.tel||'',email:'',address:'',beneficiary:'',notes:''};S.clients.push(c)}
      o.client_id=c.id;o.cli=c.name;o.dui=c.dui;o.tel=c.tel||o.tel||''}
    const m=findRec(o.num,o.mz||'');
    if(m.length===1){Object.assign(m[0],o);up++}
    else{const n=newLid();S.seq=Math.max(S.seq||0,n);S.lots.push(Object.assign({id:'L'+n,num:'',mz:'',area:'',price:'',st:'disp',cli:'',dui:'',tel:'',notes:'',pays:[],pts:null},o));cr++}}
    if(S.sample&&cr+up){S.sample=false}});
  $('#tin').value='';toast(`${cr} registros creados, ${up} actualizados${skip?`, ${skip} filas sin número ignoradas`:''}${bad?`, ${bad} estados no reconocidos (se dejaron sin cambiar)`:''}.`);
};

/* ---------- respaldo ---------- */
async function copy(t,msg){try{await navigator.clipboard.writeText(t);toast(msg)}catch(e){$('#imp').value=t;$('#imp').select();toast('Selecciona el texto del cuadro y cópialo.')}}
$('#cpj').onclick=()=>copy(JSON.stringify(S),'Respaldo copiado. Pégalo en un documento o correo para guardarlo.');
$('#cpt').onclick=()=>{const H=['Lote','Bloque','Área m²','Precio','Estado','Cliente','DUI','Teléfono','Prima','Plazo','Cuota','Cobrado','Saldo','Cuotas atrasadas','Recargos pendientes','Próximo pago','En plano'];
  const R=S.lots.map(l=>{const r=calc(l);return [l.num,l.mz,l.area,l.price,stText(l),l.cli,l.dui,l.tel,l.st==='cuo'?l.prima:'',l.st==='cuo'?l.n:'',r.cuota||'',r.paid,r.due,r.atr||'',r.recPend||'',r.next||'',hasPts(l)?'Sí':'No']});
  copy([H,...R].map(x=>x.map(v=>String(v??'').replace(/[\t\n]/g,' ')).join('\t')).join('\n'),'Tabla copiada. Pégala en Excel o Google Sheets.')};
$('#doimp').onclick=()=>{let o;try{o=migrate(JSON.parse($('#imp').value))}catch(e){o=null}if(!o){toast('El texto no es un respaldo válido.');return}if(!can('cfg'))return;const img=S.img;for(const l of o.lots)for(const p of l.pays||[])if(p.id&&!/^[\w-]+$/.test(p.id))p.id='p'+Math.random().toString(36).slice(2);
  commit(()=>{S=o;S.sample=false;S.img=img});sel=null;DET=null;fit();$('#imp').value='';toast('Restaurando respaldo… puede tardar unos segundos.');
  syncNow().then(()=>sb.rpc('sync_receipt_seq')).then(()=>toast('Respaldo restaurado.'+(img?'':' Sube la imagen del plano: no viene dentro del respaldo.')))};
const wipe=$('#wipe');wipe.onclick=()=>{if(wipe.dataset.c){commit(()=>{S=Object.assign(blank(),{cfg:S.cfg,name:S.name})});sel=null;DET=null;mode='view';renderAll();toast('Todo borrado. Sube tu plano para empezar.');wipe.textContent='Borrar todo y empezar de cero';delete wipe.dataset.c;return}wipe.dataset.c=1;wipe.textContent='¿Borrar todos los lotes, polígonos y el plano? Toca otra vez';setTimeout(()=>{wipe.textContent='Borrar todo y empezar de cero';delete wipe.dataset.c},4000)};

/* ---------- usuarios y permisos (cuentas de la base de datos) ---------- */
const ROLES={admin:'Administrador',cobro:'Cobros y ventas',consulta:'Consulta'};
const PERM={admin:['plan','lots','pay','del','cfg'],cobro:['lots','pay'],consulta:[]};
let ROLE='consulta',ME=null,USER_READY=false;
function can(a){return (PERM[ROLE]||[]).includes(a)}
function computeRole(){ROLE=(ME_PROFILE&&ME_PROFILE.active&&PERM[ME_PROFILE.role])?ME_PROFILE.role:'consulta'}
function renderWho(){
  const w=$('#who');if(!w)return;
  if(!ME_PROFILE){w.textContent='';return}
  w.innerHTML=`${esc(ME_PROFILE.name||ME_PROFILE.email)} · Rol: <b>${esc(ROLES[ROLE])}</b> · <a href="#" id="chpw">Cambiar contraseña</a> · <a href="#" id="logout">Cerrar sesión</a>${APPV?` · versión ${esc(APPV)}`:''}`;
  $('#logout').onclick=e=>{e.preventDefault();logout()};$('#chpw').onclick=e=>{e.preventDefault();changeMyPassword()};
}
async function names(ids){const out={};for(const id of new Set(ids.filter(Boolean))){const p=PROFILES[id];out[id]={name:p?(p.name||p.email||''):''}}return out}
async function fillNames(root){
  const els=[...root.querySelectorAll('[data-by]')];if(!els.length)return;
  const N=await names(els.map(e=>e.dataset.by));
  for(const e of els){const p=N[e.dataset.by];e.textContent=(p&&p.name)||'Usuario'}
}
/* ---------- pantalla de entrada ---------- */
const gate=$('#gate');
function showGate(html){gate.innerHTML=`<div class="gbox"><div class="brand" style="margin-bottom:18px"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><rect x="1" y="1" width="32" height="32" rx="7" fill="#b8f5d0" stroke="#0b0b0b" stroke-width="2"/><path d="M1 17h32M13 1v32M23 17v16" stroke="#0b0b0b" stroke-width="2"/><rect x="14" y="18" width="8" height="14" fill="#0b0b0b"/></svg><h1 style="font-size:28px">Control de lotes</h1></div>${html}</div>`;gate.hidden=false}
function connScreen(msg){
  const c=connConfig()||{};
  showGate(`<h2>Conectar con la base de datos</h2><p class="small">Pega los datos de tu proyecto de Supabase (Project Settings › API). Solo se piden una vez en esta computadora.</p>
  ${msg?`<p class="flag bad">${esc(msg)}</p>`:''}
  <form id="cn" autocomplete="off"><label>URL del proyecto<input name="url" value="${esc(c.url||'')}" placeholder="https://xxxx.supabase.co" required></label><label style="margin-top:10px">Clave pública (anon / publishable)<input name="key" value="${esc(c.key||'')}" required></label><div class="row"><button class="pri">Conectar</button></div></form>`);
  $('#cn').onsubmit=e=>{e.preventDefault();const url=e.target.elements.url.value.trim().replace(/\/+$/,''),key=e.target.elements.key.value.trim();
    if(!/^https:\/\/[^\s]+$/.test(url)){connScreen('La URL debe empezar con https://');return}
    try{localStorage.setItem(CONN_KEY,JSON.stringify({url,key}))}catch(_){}start()};
}
function loginScreen(msg,signup){
  showGate(`<h2>${signup?'Crear cuenta':'Iniciar sesión'}</h2>
  ${msg?`<p class="flag ${/revisa|creada|enviamos/i.test(msg)?'ok':'bad'}">${esc(msg)}</p>`:''}
  <form id="lg">${signup?'<label>Nombre<input name="name" required></label>':''}<label style="margin-top:10px">Correo<input name="email" type="email" autocomplete="username" required></label><label style="margin-top:10px">Contraseña<input name="pw" type="password" minlength="8" autocomplete="${signup?'new-password':'current-password'}" required></label>
  <div class="row"><button class="pri">${signup?'Crear cuenta':'Entrar'}</button><button type="button" id="sw">${signup?'Ya tengo cuenta':'Crear una cuenta nueva'}</button></div>${signup?'':'<p class="small" style="margin-top:12px"><a href="#" id="fgp">Olvidé mi contraseña</a></p>'}</form>
  ${signup?'<p class="small">La primera cuenta del sistema queda como administrador. Las demás esperan a que un administrador las active y les asigne un rol.</p>':''}
  ${connConfig()&&!connConfig().fixed?'<p class="small" style="margin-top:18px"><a href="#" id="chg">Cambiar la base de datos</a></p>':''}`);
  $('#sw').onclick=()=>loginScreen('',!signup);
  const fg=$('#fgp');if(fg)fg.onclick=e=>{e.preventDefault();forgotScreen('',$('#lg').elements.email.value.trim())};
  const ch=$('#chg');if(ch)ch.onclick=e=>{e.preventDefault();connScreen()};
  $('#lg').onsubmit=async e=>{e.preventDefault();const E=e.target.elements,b=e.target.querySelector('.pri');b.disabled=true;
    try{
      if(signup){const {data,error}=await sb.auth.signUp({email:E.email.value.trim(),password:E.pw.value,options:{data:{name:E.name.value.trim()}}});if(error)throw error;
        if(!data.session){loginScreen('Cuenta creada. Revisa tu correo para confirmarla y luego entra.');return}}
      else{const {error}=await sb.auth.signInWithPassword({email:E.email.value.trim(),password:E.pw.value});if(error)throw error}
      await afterLogin();
    }catch(err){loginScreen(/Invalid login/i.test(err.message||'')?'Correo o contraseña incorrectos.':/fetch|network/i.test(err.message||'')?'No hay conexión con la base de datos. Revisa el internet o los datos de conexión.':(err.message||'No se pudo entrar.'),signup)}
  };
}
function pendingScreen(){
  showGate(`<h2>Cuenta pendiente de activación</h2><p>Tu cuenta (${esc(SESSION.user.email)}) ya está creada. Un administrador debe activarla y asignarte un rol en <b>Configuración › Usuarios</b>.</p><div class="row"><button class="pri" id="rt">Ya me activaron</button><button id="lo">Cerrar sesión</button></div>`);
  $('#rt').onclick=()=>afterLogin();$('#lo').onclick=logout;
}
async function logout(){try{await sb.auth.signOut()}catch(e){}SESSION=null;ME_PROFILE=null;LOADED=false;if(CHAN){sb.removeChannel(CHAN);CHAN=null}loginScreen()}
async function afterLogin(){
  const {data}=await sb.auth.getSession();SESSION=data.session;if(!SESSION){loginScreen();return}
  const {data:me,error}=await sb.from('profiles').select('*').eq('id',SESSION.user.id).maybeSingle();
  if(error){loginScreen('No se pudo leer tu perfil: '+error.message+'. ¿Ya se ejecutó el archivo schema.sql en Supabase?');return}
  if(!me||!me.active){ME_PROFILE=me;pendingScreen();return}
  ME_PROFILE=me;ME=me.id;
  showGate('<p>Cargando datos…</p>');
  try{await applyServer(await fetchAll())}catch(e){
    if(e&&e.message===DB_OLD){showGate(`<h2>Falta actualizar la base de datos</h2><p>Esta versión del programa necesita la actualización 1.1 de la base de datos.</p><p class="small">${ROLE_HINT()}</p><div class="row"><button class="pri" id="rt">Ya la actualizamos</button><button id="lo">Cerrar sesión</button></div>`);$('#rt').onclick=afterLogin;$('#lo').onclick=logout;return}
    showGate(`<p class="flag bad">No se pudieron cargar los datos: ${esc(e.message||e)}</p><div class="row"><button class="pri" id="rt">Reintentar</button></div>`);$('#rt').onclick=afterLogin;return}
  LOADED=true;USER_READY=true;gate.hidden=true;
  if(!vb||!(vb.w>0)||vb.w>IW()*3)vb={x:0,y:0,w:IW(),h:IH()};
  renderAll();setVB();tabTo(tab);subscribe();setSave('Guardado');
}
let APPV='';
const ROLE_HINT=()=>ME_PROFILE&&ME_PROFILE.role==='admin'?'Como administrador: abre Supabase › SQL Editor › New query, pega el archivo supabase/migracion-1.1.sql del programa y pulsa Run. Luego pulsa el botón de abajo.':'Avísale a un administrador: debe ejecutar el archivo supabase/migracion-1.1.sql en Supabase.';
async function start(){
  const c=connConfig();if(!c){connScreen();return}
  if(!window.supabase){showGate('<p class="flag bad">Falta la librería de conexión. Reinstala el programa.</p>');return}
  sb=window.supabase.createClient(c.url,c.key,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'lotes-auth'}});
  sb.auth.onAuthStateChange((ev)=>{if(ev==='SIGNED_OUT'&&LOADED){LOADED=false;loginScreen('Tu sesión terminó. Vuelve a entrar.')}});
  try{if(window.desk)APPV=await window.desk.version()}catch(e){}
  const {data}=await sb.auth.getSession();
  if(data.session)afterLogin();else loginScreen();
}
/* ---------- archivos y actualizaciones ---------- */
async function saveFile(filename,data,label,openAfter){
  try{
    let bytes=data;
    if(data instanceof Blob)bytes=new Uint8Array(await data.arrayBuffer());
    else if(typeof data==='string')bytes=new TextEncoder().encode(data);
    if(window.desk){const ext=filename.split('.').pop().toLowerCase();
      const r=await window.desk.saveFile({filename,data:bytes,filters:[{name:ext.toUpperCase(),extensions:[ext]}]});
      if(r.status!=='saved')return false;if(openAfter)window.desk.openPath(r.path);return true}
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bytes]));a.download=filename;document.body.append(a);a.click();a.remove();return true;
  }catch(e){toast('No se pudo guardar '+(label||'el archivo')+'.');return false}
}
if(window.desk){
  const ub=$('#upd');
  window.desk.onUpdate(u=>{
    if(u.state==='available'){ub.hidden=false;ub.querySelector('span').textContent=`Hay una versión nueva (${u.version}). Descargando…`;ub.querySelector('button').hidden=true}
    else if(u.state==='progress'){ub.hidden=false;ub.querySelector('span').textContent=`Descargando la versión nueva… ${Math.round(u.percent||0)}%`}
    else if(u.state==='ready'){ub.hidden=false;ub.querySelector('span').textContent=`La versión ${u.version} está lista. Se instalará al cerrar el programa, o ahora mismo:`;const b=ub.querySelector('button');b.hidden=false;b.onclick=()=>{flushThen(()=>window.desk.installUpdate())}}
    else if(u.state==='error'){console.warn('update',u.message)}
  });
}
async function flushThen(fn){if(PENDING||SYNCING){toast('Guardando cambios antes de reiniciar…');try{await syncNow()}catch(e){}}fn()}
window.addEventListener('beforeunload',e=>{if(PENDING||SYNCING){e.preventDefault();e.returnValue='';syncNow()}});

/* ---------- recibos ---------- */
const TL={cuota:'Cuota',recargo:'Recargo',exo:'Exoneración',prima:'Prima',reserva:'Reserva',contado:'Contado'};
const rnum=n=>n?String(n).padStart(6,'0'):'';
const fdr=s=>{if(!s)return '';const p=String(s).split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:String(s)};
const m2=n=>'$'+(+n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function letras(n){
  const U=['','UNO','DOS','TRES','CUATRO','CINCO','SEIS','SIETE','OCHO','NUEVE','DIEZ','ONCE','DOCE','TRECE','CATORCE','QUINCE','DIECISÉIS','DIECISIETE','DIECIOCHO','DIECINUEVE','VEINTE','VEINTIUNO','VEINTIDÓS','VEINTITRÉS','VEINTICUATRO','VEINTICINCO','VEINTISÉIS','VEINTISIETE','VEINTIOCHO','VEINTINUEVE'];
  const D=['','','','TREINTA','CUARENTA','CINCUENTA','SESENTA','SETENTA','OCHENTA','NOVENTA'];
  const C=['','CIENTO','DOSCIENTOS','TRESCIENTOS','CUATROCIENTOS','QUINIENTOS','SEISCIENTOS','SETECIENTOS','OCHOCIENTOS','NOVECIENTOS'];
  const h=x=>{if(x===100)return 'CIEN';const c=Math.floor(x/100),r=x%100;let s=C[c];if(r)s+=(s?' ':'')+(r<30?U[r]:D[Math.floor(r/10)]+(r%10?' Y '+U[r%10]:''));return s};
  const ap=t=>t.replace(/VEINTIUNO$/,'VEINTIÚN').replace(/UNO$/,'UN');
  const w=x=>{if(x===0)return 'CERO';let s='';const m=Math.floor(x/1e6),k=Math.floor((x%1e6)/1000),r=x%1000;
    if(m)s+=m===1?'UN MILLÓN':ap(w(m))+' MILLONES';
    if(k)s+=(s?' ':'')+(k===1?'MIL':ap(h(k))+' MIL');
    if(r)s+=(s?' ':'')+h(r);return s};
  const v=Math.round((+n||0)*100),ent=Math.floor(v/100),c=v%100;
  return w(ent)+' '+pad(c)+'/100 DÓLARES';
}
function cuotaConcept(l,p,r){
  const c=r.cuota;if(!c)return {t:'Abono al plan de pagos'};
  const ps=l.pays.map((x,i)=>({x,i})).filter(o=>isCuotaPay(o.x)).sort((a,b)=>a.x.d<b.x.d?-1:a.x.d>b.x.d?1:a.i-b.i);
  let before=0;for(const o of ps){if(o.x===p)break;before+=+o.x.a||0}
  const a1=before+(+p.a||0),k0=Math.floor(before/c+1e-6)+1,k1=Math.min(r.n,Math.floor(a1/c+1e-6));
  let t;
  if(k0>r.n)t='Abono adicional al plan de pagos';
  else if(k1>=k0){t=k1===k0?`Pago de la cuota ${k0} de ${r.n}`:`Pago de las cuotas ${k0} a ${k1} de ${r.n}`;if(k1<r.n&&a1/c-k1>0.005)t+=` y abono a la cuota ${k1+1}`}
  else t=`Abono a la cuota ${k0} de ${r.n}`;
  return {t};
}
/* saldo del lote inmediatamente después de un pago (pagos vigentes en orden de fecha) */
function saldoAfter(l,p,r){
  const types=l.st==='cuo'?['prima','reserva','cuota']:l.st==='cont'?['contado','reserva','prima']:null;if(!types)return null;
  const ps=(l.pays||[]).map((x,i)=>({x,i})).filter(o=>live(o.x)&&types.includes(ptype(o.x))).sort((a,b)=>a.x.d<b.x.d?-1:a.x.d>b.x.d?1:a.i-b.i);
  let s=0;for(const o of ps){s+=+o.x.a||0;if(o.x===p)break}
  return Math.max(0,r2(r.plan-s));
}
function rcData(ref){
  const l=byId(ref.lid);if(!l)return null;const r=calc(l);
  let p=ref.pid?(l.pays||[]).find(x=>x.id===ref.pid):null;
  if(!p&&ref.kind){const t={prima:'prima',res:'reserva',cont:'contado'}[ref.kind];p=(l.pays||[]).find(x=>x.t===t&&live(x))}
  if(!p)return null;
  const cl=cliById(l.client_id);
  const tail=`lote ${l.num}${l.mz?', bloque '+l.mz:''}, ${S.name}`;
  const o={l,p,lote:l.num,mz:l.mz,cli:(cl&&cl.name)||l.cli,dui:(cl&&cl.dui)||l.dui,nit:cl?cl.nit:'',rn:p.rn,d:p.d,a:+p.a,note:p.note,by:p.by,method:p.method||'efectivo',bank:p.bank,ref:p.ref,void:!!p.void,void_reason:p.void_reason,saldo:null};
  const t=ptype(p);
  if(t==='cuota')o.concepto=cuotaConcept(l,p,r).t+' del '+tail;
  else if(t==='prima')o.concepto='Prima del '+tail;
  else if(t==='reserva')o.concepto='Reserva del '+tail+(l.st==='cuo'?' (abonada a la prima)':'');
  else if(t==='contado')o.concepto='Pago del precio del '+tail;
  else if(t==='recargo')o.concepto='Recargo por mora del '+tail;
  else o.concepto='Exoneración de recargo del '+tail;
  if(['cuota','prima','contado'].includes(t)||(t==='reserva'&&l.st!=='res'))o.saldo=saldoAfter(l,p,r);
  return o;
}
const payMethodText=o=>(METH[o.method]||'Efectivo')+(o.bank?' · '+o.bank:'')+(o.ref?' · Ref. '+o.ref:'');
function easyfactText(o){
  const C=S.cfg;
  return ['DATOS PARA EMITIR EL DTE','Cliente: '+(o.cli||''),o.dui?'DUI: '+o.dui:'',o.nit?'NIT: '+o.nit:'',
    'Concepto: '+o.concepto,'Monto: '+m2(o.a),'Fecha del pago: '+fdr(o.d),'Forma de pago: '+payMethodText(o),'Recibo interno N.º '+rnum(o.rn),'Emisor: '+(C.empresa||S.name)].filter(Boolean).join('\n');
}
let RREF=null;
async function openReceipt(ref,silent){
  const o=rcData(ref);if(!o){if(!silent)toast('No se encontró el pago.');return}RREF={lid:ref.lid,pid:o.p.id};
  const C=S.cfg,p=o.p,canDte=can('pay')&&!o.void&&p.t!=='exo';
  $('#mbody').innerHTML=`<div class="rcpt" id="rcpt" style="position:relative;overflow:hidden">
    ${o.void?'<div style="position:absolute;inset:0;display:grid;place-items:center;pointer-events:none"><span style="font:700 84px Space Grotesk,sans-serif;color:rgba(229,72,77,.28);transform:rotate(-18deg);letter-spacing:6px">ANULADO</span></div>':''}
    <div class="rh"><div><h2>${esc(C.empresa||S.name)}</h2><div style="font-size:13px;color:#555">${esc([C.dir,C.tel].filter(Boolean).join(' · '))}</div></div><div class="rn">Recibo de pago<b>N.º ${o.rn?rnum(o.rn):'sin número'}</b>Fecha: ${o.d?fd(o.d):'sin fecha'}</div></div>
    <div style="color:#555">Recibí de</div><div style="font-weight:600;font-size:18px">${esc(o.cli||'Cliente sin nombre')}</div>${o.dui||o.nit?`<div style="font-size:14px">${o.dui?'DUI '+esc(o.dui):''}${o.dui&&o.nit?' · ':''}${o.nit?'NIT '+esc(o.nit):''}</div>`:''}
    <div class="amt">${m2(o.a)}</div><div style="font-size:13px;color:#555">${letras(o.a)}</div>
    <dl><dt>En concepto de</dt><dd>${esc(o.concepto)}</dd><dt>Forma de pago</dt><dd>${esc(payMethodText(o))}</dd>${o.saldo!=null?`<dt>Saldo pendiente</dt><dd>${m2(o.saldo)}</dd>`:''}${o.note?`<dt>Nota</dt><dd>${esc(o.note)}</dd>`:''}${p.dte_code||p.dte_num?`<dt>Factura electrónica</dt><dd>${esc([p.dte_num,p.dte_code].filter(Boolean).join(' · '))}</dd>`:''}${o.by?`<dt>Registrado por</dt><dd data-by="${esc(o.by)}">…</dd>`:''}${o.void?`<dt style="color:#c00">Anulado</dt><dd style="color:#c00">${esc(o.void_reason)}${p.void_at?' · '+fd(String(p.void_at).slice(0,10)):''}</dd>`:''}</dl>
    <div class="sig"><div>Recibido por</div><div>Firma del cliente</div></div>
    <p class="fine">Comprobante interno de pago. No sustituye la factura ni el documento tributario electrónico.</p>
  </div>
  <div class="row"><button class="pri" id="rpdf">Descargar PDF</button><button id="rcopy">Copiar texto</button>${!o.void&&p.t!=='exo'?'<button id="rez">Copiar datos para Easyfact</button>':''}<button id="rclose">Cerrar</button></div>
  ${canDte?`<form id="dtef" class="sect" autocomplete="off"><h3>Factura electrónica (DTE)</h3><p class="small">Emite el documento en Easyfact con los datos copiados y anota aquí su número de control y código de generación.</p>
    <div class="g2">${F('Número de control','dte_num',p.dte_num)}${F('Fecha de emisión','dte_date',p.dte_date||TODAY,'date')}</div>
    <div style="margin-top:10px">${F('Código de generación','dte_code',p.dte_code,'text','placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX"')}</div>
    <div class="row"><button class="pri">Guardar datos del DTE</button></div></form>`:''}`;
  $('#modal').hidden=false;fillNames($('#mbody'));
  $('#rclose').onclick=closeModal;
  $('#rcopy').onclick=async()=>{const t=[C.empresa||S.name,(o.void?'ANULADO · ':'')+'RECIBO DE PAGO N.º '+(o.rn?rnum(o.rn):'sin número'),'Fecha: '+fdr(o.d),'Recibí de: '+(o.cli||'')+(o.dui?' (DUI '+o.dui+')':''),'Cantidad: '+m2(o.a)+' ('+letras(o.a)+')','Concepto: '+o.concepto,'Forma de pago: '+payMethodText(o),o.saldo!=null?'Saldo pendiente: '+m2(o.saldo):'',o.note?'Nota: '+o.note:''].filter(Boolean).join('\n');
    try{await navigator.clipboard.writeText(t);toast('Texto del recibo copiado.')}catch(e){toast('No se pudo copiar.')}};
  const ez=$('#rez');if(ez)ez.onclick=async()=>{try{await navigator.clipboard.writeText(easyfactText(o));toast('Datos copiados: pégalos en Easyfact.')}catch(e){toast('No se pudo copiar.')}};
  const df=$('#dtef');if(df)df.onsubmit=e=>{e.preventDefault();const E=df.elements,v={dte_num:E.dte_num.value.trim(),dte_code:E.dte_code.value.trim(),dte_date:E.dte_date.value};
    if(!v.dte_num&&!v.dte_code){toast('Escribe al menos el número de control o el código de generación.');return}
    commit(()=>{const q=byId(o.l.id).pays.find(x=>x.id===p.id);Object.assign(q,v)});syncNow().then(()=>{toast('Datos del DTE guardados.');openReceipt(RREF,true)})};
  $('#rpdf').onclick=()=>pdfReceipt(o);
  setTimeout(()=>{const b=$('#rpdf');if(b)b.focus()},30);
}
function closeModal(){$('#modal').hidden=true;$('#mbody').innerHTML='';RREF=null}
$('#modal').addEventListener('click',e=>{if(e.target.id==='modal')closeModal()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#modal').hidden){e.stopImmediatePropagation();closeModal()}},true);
async function jsPDFc(){if(!window.jspdf){await loadScript('../node_modules/jspdf/dist/jspdf.umd.min.js')}return window.jspdf.jsPDF}
const fname=s=>String(s||'').replace(/[^\p{L}\p{N} ._-]+/gu,' ').replace(/\s+/g,' ').trim();
async function pdfReceipt(o){
  let J;try{J=await jsPDFc()}catch(e){toast('No se pudo cargar el generador de PDF.');return}
  const N=o.by?await names([o.by]):{},byName=o.by?((N[o.by]&&N[o.by].name)||'Usuario'):'';
  const p=o.p,doc=new J({unit:'pt',format:[396,612],orientation:'landscape'}),W=612,M=36,C=S.cfg;let y=M+10;
  if(o.void){doc.setTextColor(235,160,160);doc.setFont('helvetica','bold');doc.setFontSize(90);doc.text('ANULADO',W/2,250,{align:'center',angle:18});doc.setTextColor(0)}
  doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text(doc.splitTextToSize(C.empresa||S.name,330)[0],M,y);
  doc.setFontSize(13);doc.text('RECIBO DE PAGO',W-M,y,{align:'right'});y+=16;
  doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(doc.splitTextToSize([C.dir,C.tel].filter(Boolean).join(' · '),330)[0]||'',M,y);
  doc.setFont('helvetica','bold');doc.setFontSize(12);doc.text('N.º '+(o.rn?rnum(o.rn):'sin número'),W-M,y,{align:'right'});y+=14;
  doc.setFont('helvetica','normal');doc.setFontSize(10);doc.text('Fecha: '+(fdr(o.d)||'sin fecha'),W-M,y,{align:'right'});y+=8;
  doc.setLineWidth(1.2);doc.line(M,y,W-M,y);y+=22;
  const row=(lab,val,opt)=>{doc.setFont('helvetica','normal');doc.setFontSize(9.5);doc.setTextColor(90);doc.text(lab,M,y);doc.setTextColor(opt&&opt.red?200:0,0,0);
    doc.setFont('helvetica',opt&&opt.b?'bold':'normal');doc.setFontSize(opt&&opt.s||10.5);const L=doc.splitTextToSize(String(val),W-2*M-110);doc.text(L,M+110,y);doc.setTextColor(0);y+=L.length*((opt&&opt.s||10.5)+3)+5};
  row('Recibí de',(o.cli||'Cliente sin nombre')+(o.dui?'   ·   DUI '+o.dui:'')+(o.nit?'   ·   NIT '+o.nit:''),{b:true});
  row('La cantidad de',m2(o.a),{b:true,s:16});
  row('En letras',letras(o.a),{s:9});
  row('En concepto de',o.concepto);
  row('Forma de pago',payMethodText(o));
  if(o.saldo!=null)row('Saldo pendiente',m2(o.saldo));
  if(o.note)row('Nota',o.note);
  if(p.dte_code||p.dte_num)row('Factura electrónica',[p.dte_num,p.dte_code].filter(Boolean).join(' · '),{s:9});
  if(byName)row('Registrado por',byName);
  if(o.void)row('ANULADO',o.void_reason||'',{red:true,b:true});
  const sy=Math.max(y+24,330);doc.setLineWidth(.8);doc.line(M,sy,M+220,sy);doc.line(W-M-220,sy,W-M,sy);
  doc.setFontSize(9);doc.setTextColor(90);doc.text('Recibido por',M,sy+12);doc.text('Firma del cliente',W-M-220,sy+12);
  doc.setFontSize(7.5);doc.text('Comprobante interno de pago. No sustituye la factura ni el documento tributario electrónico.',M,386);
  const ok=await saveFile(fname(`Recibo ${rnum(o.rn)||'sin numero'}${o.void?' ANULADO':''} Lote ${o.lote}`)+'.pdf',new Blob([doc.output('arraybuffer')]),'el recibo',true);
  if(ok)toast('Recibo descargado.');
}

/* ---------- cobros ---------- */
let RM=TODAY.slice(0,7),ECL=null,CDAY=TODAY,CUSER='',RY=TODAY.slice(0,4);
function movements(){
  const out=[];
  for(const l of S.lots){const cl=cliById(l.client_id);
    for(const p of l.pays||[])out.push({d:p.d,rn:p.rn,l,p,cli:(cl&&cl.name)||l.cli,t:ptype(p),a:+p.a||0,by:p.by,void:!!p.void,method:p.method||'efectivo',ref:{lid:l.id,pid:p.id}});
  }
  return out.sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:(a.rn||0)-(b.rn||0));
}
const counts=m=>!m.void&&m.t!=='exo';
const mname=ym=>{const [y,m]=ym.split('-').map(Number);const t=new Date(y,m-1,1).toLocaleDateString('es',{month:'long',year:'numeric'});return t.charAt(0).toUpperCase()+t.slice(1)};
/* parte no pagada de cada cuota y su vencimiento */
function unpaidInst(l,r){
  r=r||calc(l);const out=[];if(l.st!=='cuo'||!r.cuota)return out;let sp=r.sp;
  for(const x of r.sch){const cov=Math.min(x.amt,Math.max(0,sp));sp-=x.amt;const left=r2(x.amt-cov);if(left>0.004)out.push({due:x.due,left})}
  return out;
}
function agingRows(){
  const by={};
  for(const l of S.lots){if(l.st!=='cuo')continue;const r=calc(l);const key=l.client_id||('lot:'+l.id);
    const o=by[key]||(by[key]={name:(cliById(l.client_id)||{}).name||l.cli||'Sin cliente',lots:[],cur:0,b1:0,b2:0,b3:0,b4:0,total:0});
    o.lots.push(l.num);o.total+=r.due;
    for(const u of unpaidInst(l,r)){const days=dayN(TODAY)-dayN(u.due);
      if(days<=0)o.cur+=u.left;else if(days<=30)o.b1+=u.left;else if(days<=60)o.b2+=u.left;else if(days<=90)o.b3+=u.left;else o.b4+=u.left}
    if(r.primaDue>0)o.b1+=0;
  }
  return Object.values(by).map(o=>({...o,venc:r2(o.b1+o.b2+o.b3+o.b4)})).filter(o=>o.total>0.004).sort((a,b)=>b.venc-a.venc||b.total-a.total);
}
function projection(){
  const months=[];const start=TODAY.slice(0,7)+'-01';
  for(let k=0;k<12;k++)months.push({ym:addM(start,k).slice(0,7),v:0});
  let overdue=0;
  for(const l of S.lots){if(l.st!=='cuo')continue;const r=calc(l);
    for(const u of unpaidInst(l,r)){if(u.due<TODAY){overdue+=u.left;continue}const m=months.find(x=>x.ym===u.due.slice(0,7));if(m)m.v+=u.left}}
  return {months:months.map(m=>({...m,v:r2(m.v)})),overdue:r2(overdue)};
}
function contactList(){
  const lim=addD(TODAY,+(S.cfg.waDays??5)),out=[];
  for(const l of S.lots){if(l.st!=='cuo')continue;const r=calc(l);
    if(r.late)out.push({l,r,late:true});else if(r.next&&r.next>=TODAY&&r.next<=lim)out.push({l,r,late:false})}
  return out.sort((a,b)=>(b.late-a.late)||(b.r.atr-a.r.atr)||((a.r.next||'')<(b.r.next||'')?-1:1));
}
function renderCobros(){
  const box=$('#cobody');if(!box||tab!=='cobros')return;
  const all=movements(),mv=all.filter(m=>m.d&&m.d.slice(0,7)===RM);
  const cob=r2(mv.filter(counts).reduce((a,m)=>a+m.a,0)),recC=r2(mv.filter(m=>counts(m)&&m.t==='recargo').reduce((a,m)=>a+m.a,0));
  let exp=0,expN=0,cov=0,por=0,recP=0,moraN=0,atrTot=0;
  const fin=S.lots.filter(l=>l.st==='cuo');
  for(const l of S.lots){const r=calc(l);if(l.st==='cuo'||l.st==='cont')por+=r.due;recP+=r.recPend||0;
    if(l.st==='cuo'){for(const x of r.sch||[])if(x.due.slice(0,7)===RM){exp+=x.amt;expN++;if(x.paid)cov++}if(r.late){moraN++;atrTot+=r.atr*r.cuota}}}
  const pol=S.cfg.lateType!=='none';
  if(ECL&&!byId(ECL))ECL=null;if(!ECL&&fin.length)ECL=fin[0].id;
  const ecl=ECL&&byId(ECL),er=ecl&&calc(ecl),ecc=ecl&&cliById(ecl.client_id);
  const ct=contactList(),ag=agingRows(),pj=projection(),pjMax=Math.max(1,pj.overdue,...pj.months.map(m=>m.v));
  const agT=ag.reduce((t,o)=>{for(const k of ['cur','b1','b2','b3','b4','venc','total'])t[k]=(t[k]||0)+o[k];return t},{});
  const dayMv=all.filter(m=>m.d===CDAY&&(!CUSER||m.by===CUSER));
  const byM={};for(const m of dayMv)if(counts(m))byM[m.method]=r2((byM[m.method]||0)+m.a);
  const dtePend=mv.filter(m=>counts(m)&&!(m.p.dte_code||m.p.dte_num));
  const cashiers=[...new Set(all.map(m=>m.by).filter(Boolean))];
  box.innerHTML=`<div class="cohead"><h2>Cobros de ${esc(mname(RM))}</h2><div class="row"><label>Mes<input type="month" id="rmon" value="${RM}"></label></div></div>
  <nav class="secnav"><a href="#" data-s="s-contactar">Para contactar (${ct.length})</a><a href="#" data-s="s-antig">Antigüedad de saldos</a><a href="#" data-s="s-proy">Proyección</a><a href="#" data-s="s-mov">Movimientos</a><a href="#" data-s="s-corte">Corte de caja</a><a href="#" data-s="s-dte">DTE (${dtePend.length} pendientes)</a><a href="#" data-s="s-cont">Reporte contable</a><a href="#" data-s="ecsec">Estado de cuenta</a></nav>
  <div class="kpis">
    <div><small>Cobrado en el mes</small><span class="num">${money(cob,1)}</span><small>${mv.filter(counts).length} recibos vigentes${mv.some(m=>m.void)?' · '+mv.filter(m=>m.void).length+' anulados':''}</small></div>
    <div><small>Cuotas que vencen en el mes</small><span class="num">${money(exp,1)}</span><small>${cov} de ${expN} ya cubiertas</small></div>
    ${pol||recC?`<div><small>Recargos cobrados en el mes</small><span class="num">${money(recC,1)}</span></div>`:''}
    <div class="${moraN?'bad':''}"><small>Lotes en mora hoy</small><span class="num">${moraN}</span><small>${money(atrTot,1)} en cuotas atrasadas</small></div>
    <div><small>Saldo total por cobrar</small><span class="num">${money(por,1)}</span></div>
    ${pol?`<div class="${recP?'bad':''}"><small>Recargos pendientes</small><span class="num">${money(recP,1)}</span></div>`:''}
  </div>
  ${!pol?`<p class="calc">No hay una regla de recargos por mora configurada. ${can('cfg')?'Defínela en “Configuración”, abajo.':'Un administrador puede definirla en “Configuración”.'}</p>`:''}

  <h3 id="s-contactar">Para contactar hoy</h3><p class="small">Clientes en mora y cuotas que vencen en los próximos ${+(S.cfg.waDays??5)} días.</p>
  ${ct.length?`<div class="scroll"><table class="stack"><thead><tr><th>Lote</th><th>Cliente</th><th>Teléfono</th><th>Situación</th><th class="r">Monto</th><th></th></tr></thead><tbody>${ct.map(o=>{const c=cliById(o.l.client_id),tel=(c&&c.tel)||o.l.tel;return `<tr data-ec="${esc(o.l.id)}"><td><b>${esc(o.l.num)}</b></td><td>${esc((c&&c.name)||o.l.cli)}</td><td>${esc(tel)}</td><td>${o.late?`<span style="color:${LATE}">${o.r.atr} cuota${o.r.atr>1?'s':''} atrasada${o.r.atr>1?'s':''} desde ${fd(o.r.oldest)}</span>`:'Vence el '+fd(o.r.next)}</td><td class="r">${money(o.late?o.r.atr*o.r.cuota+o.r.recPend:o.r.cuota,1)}</td><td>${waPhone(tel)?`<a class="btn" style="min-height:34px" href="${esc(waLink(o.l,o.r))}" target="_blank" rel="noopener">WhatsApp</a>`:'<span class="small">sin teléfono</span>'}</td></tr>`}).join('')}</tbody></table></div>`:'<p class="small">Nadie para contactar hoy.</p>'}

  <h3 id="s-antig">Antigüedad de saldos al ${fd(TODAY)}</h3><p class="small">Cuotas vencidas y no pagadas, por cliente, según los días transcurridos desde su vencimiento.</p>
  ${ag.length?`<div class="scroll"><table><thead><tr><th>Cliente</th><th>Lotes</th><th class="r">No vencido</th><th class="r">1–30 días</th><th class="r">31–60</th><th class="r">61–90</th><th class="r">Más de 90</th><th class="r">Total vencido</th><th class="r">Saldo total</th></tr></thead><tbody>${ag.map(o=>`<tr style="cursor:default"><td>${esc(o.name)}</td><td>${esc(o.lots.join(', '))}</td><td class="r">${money(o.cur)}</td><td class="r">${o.b1?money(o.b1):''}</td><td class="r">${o.b2?money(o.b2):''}</td><td class="r">${o.b3?money(o.b3):''}</td><td class="r" style="${o.b4?'color:'+LATE:''}">${o.b4?money(o.b4):''}</td><td class="r"><b>${o.venc?money(o.venc):''}</b></td><td class="r">${money(o.total)}</td></tr>`).join('')}
    <tr style="cursor:default;font-weight:700;border-top:2px solid var(--ink)"><td>Total</td><td></td><td class="r">${money(agT.cur)}</td><td class="r">${money(agT.b1)}</td><td class="r">${money(agT.b2)}</td><td class="r">${money(agT.b3)}</td><td class="r">${money(agT.b4)}</td><td class="r">${money(agT.venc)}</td><td class="r">${money(agT.total)}</td></tr></tbody></table></div>`:'<p class="small">No hay saldos pendientes de lotes en cuotas.</p>'}

  <h3 id="s-proy">Proyección de cobros · próximos 12 meses</h3><p class="small">Cuotas por cobrar según el calendario de cada lote (no incluye recargos).</p>
  <div class="bars">${pj.overdue?`<div><span>Vencido</span><i class="v" style="width:${pj.overdue/pjMax*100}%"></i><b>${money(pj.overdue)}</b></div>`:''}${pj.months.map(m=>`<div><span>${esc(mname(m.ym).replace(/ de /,' ').slice(0,3)+' '+m.ym.slice(2,4))}</span><i style="width:${m.v/pjMax*100}%"></i><b>${money(m.v)}</b></div>`).join('')}</div>
  <p class="small">Total próximos 12 meses: <b>${money(pj.months.reduce((a,m)=>a+m.v,0))}</b></p>

  <h3 id="s-mov">Movimientos de ${esc(mname(RM).toLowerCase())}</h3>
  ${mv.length?`<div class="scroll"><table class="stack"><thead><tr><th>Fecha</th><th>Recibo</th><th>Lote</th><th>Cliente</th><th>Tipo</th><th>Forma</th><th class="r">Monto</th><th>DTE</th><th>Registrado por</th><th></th></tr></thead><tbody>${mv.map((m,i)=>`<tr style="${m.void?'opacity:.55':''}"><td>${fd(m.d)}</td><td>${m.rn?rnum(m.rn):''}</td><td><b>${esc(m.l.num)}</b></td><td>${esc(m.cli)}</td><td>${TL[m.t]||m.t}${m.void?' · <b style="color:var(--late)">ANULADO</b>':''}</td><td>${METH[m.method]||''}</td><td class="r" style="${m.void?'text-decoration:line-through':''}">${money(m.a,1)}</td><td>${m.void||m.t==='exo'?'':(m.p.dte_num||m.p.dte_code?'✓':'pendiente')}</td><td>${m.by?`<span data-by="${esc(m.by)}">…</span>`:''}</td><td>${m.t!=='exo'?`<button data-mv="${i}">Recibo</button>`:''}</td></tr>`).join('')}</tbody></table></div>
  <div class="row"><button id="rcsv">Descargar movimientos (CSV)</button></div>`:'<p class="small">No hay movimientos registrados en este mes.</p>'}

  <h3 id="s-corte">Corte de caja</h3>
  <div class="row"><label>Día<input type="date" id="cday" value="${CDAY}"></label><label>Cajero<select id="cuser"><option value="">Todos</option>${cashiers.map(id=>`<option value="${esc(id)}"${id===CUSER?' selected':''} data-by-opt="${esc(id)}">${esc((PROFILES[id]&&(PROFILES[id].name||PROFILES[id].email))||'Usuario')}</option>`).join('')}</select></label><button id="cpdf" class="pri" style="align-self:end" ${dayMv.length?'':'disabled'}>Descargar corte (PDF)</button></div>
  ${dayMv.length?`<div class="kpis">${Object.entries(byM).map(([k,v])=>`<div><small>${METH[k]||k}</small><span class="num">${money(v,1)}</span></div>`).join('')}<div><small>Total recibido</small><span class="num">${money(r2(Object.values(byM).reduce((a,v)=>a+v,0)),1)}</span><small>${dayMv.filter(counts).length} recibos${dayMv.some(m=>m.void)?' · '+dayMv.filter(m=>m.void).length+' anulados':''}</small></div></div>`:'<p class="small">No hay pagos registrados ese día'+(CUSER?' por ese cajero':'')+'.</p>'}

  <h3 id="s-dte">Factura electrónica (DTE) de ${esc(mname(RM).toLowerCase())}</h3>
  <p class="small">${dtePend.length?`${dtePend.length} pago${dtePend.length>1?'s':''} del mes sin DTE registrado. Abre cada recibo para copiar los datos a Easyfact y anotar el número de control.`:'Todos los pagos del mes tienen su DTE registrado.'}</p>
  ${dtePend.length?`<ul class="plist">${dtePend.slice(0,30).map(m=>`<li><b>${money(m.a,1)}</b><span>${fd(m.d)} · N.º ${rnum(m.rn)} · ${esc(m.l.num)} · ${esc(m.cli)}</span><button data-dte="${esc(m.l.id)}|${esc(m.p.id)}">Registrar DTE</button></li>`).join('')}</ul>${dtePend.length>30?`<p class="small">…y ${dtePend.length-30} más (están todos en el Excel).</p>`:''}`:''}
  <div class="row"><button id="dtex">Exportar pagos del mes para DTE (Excel)</button></div>

  <h3 id="s-cont">Reporte contable</h3><p class="small">Libro de Excel con: resumen mensual del año (prima, reservas, contado, capital e intereses de las cuotas, recargos y total por forma de pago), detalle de cada recibo, antigüedad de saldos y saldos por cobrar al día de hoy. Los recibos anulados se listan aparte y no suman.</p>
  <div class="row"><label>Año<input type="number" id="ryear" value="${RY}" min="2000" max="2100" style="width:120px"></label><button id="rxls" class="pri" style="align-self:end">Descargar reporte contable (Excel)</button></div>

  <h3 id="ecsec">Estado de cuenta</h3>
  ${fin.length?`<div class="row" style="margin-bottom:12px"><label style="flex:1 1 240px">Lote en cuotas<select id="ecsel">${fin.slice().sort((a,b)=>String(a.num).localeCompare(String(b.num),'es',{numeric:true})).map(l=>`<option value="${esc(l.id)}"${l.id===ECL?' selected':''}>${esc(l.num)}${l.mz?' · '+esc(l.mz):''}${l.cli?' · '+esc(l.cli):''}</option>`).join('')}</select></label><button id="ecpdf" class="pri" style="align-self:end">Descargar estado de cuenta (PDF)</button></div>
  ${er?`<div class="kpis"><div><small>Cliente</small><span class="num" style="font-size:20px">${esc((ecc&&ecc.name)||ecl.cli||'Sin nombre')}</span></div><div><small>Pagado (incluye prima)</small><span class="num">${money(er.paid,1)}</span></div><div><small>Saldo</small><span class="num">${money(er.due,1)}</span></div><div class="${er.late?'bad':''}"><small>Cuotas</small><span class="num">${er.pc} / ${er.n}</span><small>${er.atr?er.atr+' atrasadas':'al día'}</small></div>${pol||er.recGen?`<div class="${er.recPend?'bad':''}"><small>Recargos pendientes</small><span class="num">${money(er.recPend,1)}</span></div>`:''}</div>
  ${er.sch.length?`<div class="scroll" style="max-height:420px;overflow:auto"><table><thead><tr><th>N.º</th><th>Vence</th><th class="r">Cuota</th><th class="r">Capital</th><th class="r">Interés</th><th>Cubierta el</th><th class="r">Días de atraso</th>${pol||er.recGen?'<th class="r">Recargo</th>':''}</tr></thead><tbody>${(()=>{const am=amort(ecl,er);return er.sch.map((x,i)=>`<tr style="cursor:default${!x.paid&&x.due<TODAY?';color:'+LATE:''}"><td>${x.k}</td><td>${fd(x.due)}</td><td class="r">${money(x.amt,1)}</td><td class="r">${am[i]?money(am[i].cap,1):''}</td><td class="r">${am[i]?money(am[i].int,1):''}</td><td>${x.paid?fd(x.paid):(x.due<TODAY?'Pendiente (vencida)':'Pendiente')}</td><td class="r">${x.late||''}</td>${pol||er.recGen?`<td class="r">${x.rec?money(x.rec,1):''}</td>`:''}</tr>`).join('')})()}</tbody></table></div>`:'<p class="small">Faltan el plazo, el precio o la fecha de la primera cuota para armar el calendario.</p>'}`:''}`:'<p class="small">No hay lotes vendidos en cuotas.</p>'}`;
  $('#rmon').onchange=e=>{if(e.target.value){RM=e.target.value;renderCobros()}};
  box.querySelectorAll('.secnav a').forEach(a=>a.onclick=e=>{e.preventDefault();const t=$('#'+a.dataset.s);if(t)t.scrollIntoView({block:'start'})});
  const rc=$('#rcsv');if(rc)rc.onclick=()=>{const H=['Fecha','Recibo','Lote','Bloque','Cliente','DUI','Tipo','Forma de pago','Banco','Referencia','Monto','Anulado','Motivo','DTE número','DTE código','Nota'];
    const R=mv.map(m=>{const c=cliById(m.l.client_id);return [m.d,m.rn?rnum(m.rn):'',m.l.num,m.l.mz,m.cli,(c&&c.dui)||m.l.dui,TL[m.t]||m.t,METH[m.method]||'',m.p.bank,m.p.ref,(+m.a).toFixed(2),m.void?'Sí':'',m.p.void_reason,m.p.dte_num,m.p.dte_code,m.p.note]});
    const csv='\ufeff'+[H,...R].map(r=>r.map(v=>{v=String(v??'');return /[",\n;]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n');
    saveFile(fname('Cobros '+RM+' '+S.name)+'.csv',csv,'el reporte').then(ok=>{if(ok)toast('Reporte descargado.')})};
  box.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>openReceipt(mv[+b.dataset.mv].ref));
  box.querySelectorAll('[data-dte]').forEach(b=>b.onclick=()=>{const [lid,pid]=b.dataset.dte.split('|');openReceipt({lid,pid})});
  box.querySelectorAll('tr[data-ec]').forEach(tr=>tr.onclick=e=>{if(e.target.closest('a'))return;ECL=tr.dataset.ec;renderCobros();$('#ecsec').scrollIntoView({block:'start'})});
  $('#cday').onchange=e=>{CDAY=e.target.value||TODAY;renderCobros();$('#s-corte').scrollIntoView({block:'start'})};
  $('#cuser').onchange=e=>{CUSER=e.target.value;renderCobros();$('#s-corte').scrollIntoView({block:'start'})};
  $('#cpdf').onclick=()=>pdfCashCut(dayMv);
  $('#dtex').onclick=()=>xlsDte(mv);
  $('#ryear').onchange=e=>{RY=String(e.target.value)};
  $('#rxls').onclick=()=>xlsAccounting(String($('#ryear').value||RY));
  const es=$('#ecsel');if(es)es.onchange=()=>{ECL=es.value;renderCobros();$('#ecsec').scrollIntoView({block:'start'})};
  const ep=$('#ecpdf');if(ep)ep.onclick=()=>{const l=byId(ECL);if(l)pdfStatement(l)};
  fillNames(box);
}
async function pdfCashCut(list){
  let J;try{J=await jsPDFc()}catch(e){toast('No se pudo cargar el generador de PDF.');return}
  const N=await names(list.map(m=>m.by)),C=S.cfg,who=CUSER?((N[CUSER]&&N[CUSER].name)||'Usuario'):'Todos los cajeros';
  const doc=new J({unit:'pt',format:'letter'}),W=612,H=792,M=40;let y=M+6;
  const head=()=>{doc.setFont('helvetica','bold');doc.setFontSize(14);doc.text(doc.splitTextToSize(C.empresa||S.name,330)[0],M,y);doc.setFontSize(12);doc.text('CORTE DE CAJA',W-M,y,{align:'right'});y+=15;
    doc.setFont('helvetica','normal');doc.setFontSize(9.5);doc.text('Día: '+fdr(CDAY)+'   ·   Cajero: '+who,M,y);doc.text('Impreso: '+new Date().toLocaleString('es'),W-M,y,{align:'right'});y+=8;doc.setLineWidth(1);doc.line(M,y,W-M,y);y+=18};
  head();
  const cols=[['Recibo',M,'l'],['Lote',M+55,'l'],['Cliente',M+105,'l'],['Tipo',M+255,'l'],['Forma',M+320,'l'],['Cajero',M+395,'l'],['Monto',W-M,'r']];
  const th=()=>{doc.setFont('helvetica','bold');doc.setFontSize(9);cols.forEach(c=>doc.text(c[0],c[1],y,{align:c[2]==='r'?'right':'left'}));y+=4;doc.line(M,y,W-M,y);y+=12;doc.setFont('helvetica','normal')};th();
  const tot={};let n=0;
  for(const m of list){if(y>H-90){doc.addPage();y=M+6;head();th()}
    if(m.void)doc.setTextColor(170);
    const v=[rnum(m.rn),m.l.num,doc.splitTextToSize(m.cli||'',145)[0]||'',(TL[m.t]||m.t)+(m.void?' (ANULADO)':''),METH[m.method]||'',doc.splitTextToSize((N[m.by]&&N[m.by].name)||'',90)[0]||'',m2(m.a)];
    cols.forEach((c,i)=>doc.text(String(v[i]),c[1],y,{align:c[2]==='r'?'right':'left'}));doc.setTextColor(0);y+=13;
    if(counts(m)){tot[m.method]=r2((tot[m.method]||0)+m.a);n++}}
  y+=8;doc.line(M,y,W-M,y);y+=16;doc.setFont('helvetica','bold');doc.setFontSize(10);doc.text('Totales por forma de pago',M,y);y+=15;doc.setFont('helvetica','normal');
  for(const [k,v] of Object.entries(tot)){doc.text(METH[k]||k,M,y);doc.text(m2(v),M+250,y,{align:'right'});y+=13}
  doc.setFont('helvetica','bold');doc.text('Total recibido ('+n+' recibos)',M,y);doc.text(m2(Object.values(tot).reduce((a,v)=>a+v,0)),M+250,y,{align:'right'});y+=13;
  const nv=list.filter(m=>m.void).length;if(nv){doc.setFont('helvetica','normal');doc.text(nv+' recibo(s) anulado(s), no suman al total.',M,y);y+=13}
  y=Math.max(y+50,H-110);doc.setLineWidth(.8);doc.line(M,y,M+220,y);doc.line(W-M-220,y,W-M,y);doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Entregado por (cajero)',M,y+12);doc.text('Recibido por',W-M-220,y+12);
  const ok=await saveFile(fname('Corte de caja '+CDAY+(CUSER?' '+who:''))+'.pdf',new Blob([doc.output('arraybuffer')]),'el corte',true);
  if(ok)toast('Corte de caja descargado.');
}
async function pdfStatement(l){
  let J;try{J=await jsPDFc()}catch(e){toast('No se pudo cargar el generador de PDF.');return}
  const r=calc(l),C=S.cfg,pol=C.lateType!=='none'||r.recGen>0,cl=cliById(l.client_id),am=amort(l,r);
  const doc=new J({unit:'pt',format:'letter'}),W=612,H=792,M=40;let y=M+6;
  const head=()=>{doc.setFont('helvetica','bold');doc.setFontSize(14);doc.text(doc.splitTextToSize(C.empresa||S.name,340)[0],M,y);doc.setFontSize(12);doc.text('ESTADO DE CUENTA',W-M,y,{align:'right'});y+=14;
    doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(doc.splitTextToSize([C.dir,C.tel].filter(Boolean).join(' · '),340)[0]||'',M,y);doc.text('Fecha de corte: '+fdr(TODAY),W-M,y,{align:'right'});y+=8;doc.setLineWidth(1);doc.line(M,y,W-M,y);y+=18};
  head();
  const kv=(pairs)=>{doc.setFontSize(9.5);const cw=(W-2*M)/2;pairs.forEach((p,i)=>{const x=M+(i%2)*cw;doc.setTextColor(90);doc.text(p[0],x,y);doc.setTextColor(0);doc.setFont('helvetica','bold');doc.text(doc.splitTextToSize(String(p[1]||'—'),cw-100)[0],x+95,y);doc.setFont('helvetica','normal');if(i%2)y+=15});if(pairs.length%2)y+=15;y+=6};
  kv([['Cliente',(cl&&cl.name)||l.cli],['DUI',(cl&&cl.dui)||l.dui],['Lote',l.num+(l.mz?' · '+l.mz:'')],['Teléfono',(cl&&cl.tel)||l.tel],['Proyecto',S.name],['Precio',m2(l.price)],['Prima acordada',m2(l.prima)],['Plazo',r.n+' meses'],['Interés anual',(+l.rate||0)+' %'],['Cuota mensual',m2(r.cuota)],['Primera cuota',fdr(l.start)],['Total del plan',m2(r.plan)]]);
  doc.setLineWidth(.5);doc.line(M,y-4,W-M,y-4);y+=10;
  kv([['Total pagado',m2(r.paid)],['Saldo',m2(r.due)],['Prima pagada',m2(r.primaPaid)],['Cuotas cubiertas',r.pc+' de '+r.n],['Cuotas atrasadas',String(r.atr)]].concat(pol?[['Recargos generados',m2(r.recGen)],['Recargos pendientes',m2(r.recPend)]]:[]));
  y+=6;
  const cols=[['N.º',M,'l'],['Vence',M+30,'l'],['Cuota',M+150,'r'],['Capital',M+215,'r'],['Interés',M+275,'r'],['Cubierta el',M+290,'l'],['Atraso',M+440,'r']].concat(pol?[['Recargo',W-M,'r']]:[]);
  const th=()=>{doc.setFont('helvetica','bold');doc.setFontSize(9);cols.forEach(c=>doc.text(c[0],c[1],y,{align:c[2]==='r'?'right':'left'}));y+=4;doc.line(M,y,W-M,y);y+=12;doc.setFont('helvetica','normal')};
  doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text('Calendario de cuotas',M,y);y+=16;th();
  r.sch.forEach((x,i)=>{if(y>H-50){doc.addPage();y=M+6;head();th()}
    const v=[String(x.k),fdr(x.due),m2(x.amt),am[i]?m2(am[i].cap):'',am[i]?m2(am[i].int):'',x.paid?fdr(x.paid):(x.due<TODAY?'Pendiente (vencida)':'Pendiente'),x.late?String(x.late)+' d':''].concat(pol?[x.rec?m2(x.rec):'']:[]);
    if(!x.paid&&x.due<TODAY)doc.setTextColor(200,40,40);cols.forEach((c,j)=>doc.text(v[j],c[1],y,{align:c[2]==='r'?'right':'left'}));doc.setTextColor(0);y+=13});
  y+=10;if(y>H-80){doc.addPage();y=M+6;head()}
  doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text('Pagos registrados',M,y);y+=16;
  const pc=[['Fecha',M,'l'],['Recibo',M+70,'l'],['Tipo',M+130,'l'],['Forma',M+215,'l'],['Monto',M+350,'r'],['Nota',M+365,'l']];
  const ph=()=>{doc.setFont('helvetica','bold');doc.setFontSize(9);pc.forEach(c=>doc.text(c[0],c[1],y,{align:c[2]==='r'?'right':'left'}));y+=4;doc.line(M,y,W-M,y);y+=12;doc.setFont('helvetica','normal')};ph();
  const ps=(l.pays||[]).slice().sort((a,b)=>a.d<b.d?-1:1);
  if(!ps.length){doc.text('Sin pagos registrados.',M,y);y+=13}
  for(const p of ps){if(y>H-50){doc.addPage();y=M+6;head();ph()}
    if(p.void)doc.setTextColor(170);
    [fdr(p.d),p.rn?rnum(p.rn):'',(TL[p.t]||'Cuota')+(p.void?' (ANULADO)':''),METH[p.method]||'',m2(p.a),doc.splitTextToSize(p.void?p.void_reason:(p.note||''),W-M-(M+365))[0]||''].forEach((v,i)=>doc.text(v,pc[i][1],y,{align:pc[i][2]==='r'?'right':'left'}));doc.setTextColor(0);y+=13}
  const np=doc.getNumberOfPages();for(let i=1;i<=np;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(120);doc.text(`Página ${i} de ${np}`,W-M,H-20,{align:'right'});doc.setTextColor(0)}
  const ok=await saveFile(fname(`Estado de cuenta Lote ${l.num} ${TODAY}`)+'.pdf',new Blob([doc.output('arraybuffer')]),'el estado de cuenta',true);
  if(ok)toast('Estado de cuenta descargado.');
}
/* ---------- Excel ---------- */
async function excelJS(){if(!window.ExcelJS){await loadScript('../node_modules/exceljs/dist/exceljs.min.js')}return window.ExcelJS}
function sheet(wb,name,headers,rows,money){
  const ws=wb.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});
  ws.addRow(headers);const h=ws.getRow(1);h.font={bold:true};h.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFB8F5D0'}};
  for(const r of rows)ws.addRow(r);
  headers.forEach((t,i)=>{const col=ws.getColumn(i+1);col.width=Math.min(42,Math.max(10,String(t).length+2,...rows.slice(0,200).map(r=>String(r[i]??'').length+2)));if(money&&money.includes(i))col.numFmt='"$"#,##0.00'});
  return ws;
}
async function saveWorkbook(wb,filename,label){const buf=await wb.xlsx.writeBuffer();const ok=await saveFile(filename,new Uint8Array(buf),label,true);if(ok)toast('Excel descargado.')}
const xdate=s=>{if(!s)return '';const [y,m,d]=String(s).slice(0,10).split('-').map(Number);return new Date(Date.UTC(y,m-1,d))};
async function xlsDte(mv){
  let X;try{X=await excelJS()}catch(e){toast('No se pudo cargar el generador de Excel.');return}
  const wb=new X.Workbook();wb.creator='Control de lotes';
  const rows=mv.filter(counts).map(m=>{const c=cliById(m.l.client_id)||{};const o=rcData(m.ref)||{};return [xdate(m.d),rnum(m.rn),c.name||m.cli,c.dui||m.l.dui,c.nit||'',c.address||'',c.email||'',c.tel||m.l.tel,o.concepto||'',r2(m.a),METH[m.method]||'',m.p.bank,m.p.ref,m.p.dte_num,m.p.dte_code,m.p.dte_date?xdate(m.p.dte_date):'',m.p.dte_num||m.p.dte_code?'Emitido':'Pendiente']});
  const ws=sheet(wb,'Pagos para DTE',['Fecha','Recibo','Cliente','DUI','NIT','Dirección','Correo','Teléfono','Concepto','Monto','Forma de pago','Banco','Referencia','DTE número de control','DTE código de generación','DTE fecha','Estado'],rows,[9]);
  ws.getColumn(1).numFmt='dd/mm/yyyy';ws.getColumn(16).numFmt='dd/mm/yyyy';
  await saveWorkbook(wb,fname('Pagos para DTE '+RM+' '+S.name)+'.xlsx','el Excel');
}
async function xlsAccounting(year){
  let X;try{X=await excelJS()}catch(e){toast('No se pudo cargar el generador de Excel.');return}
  toast('Preparando el reporte…');
  const wb=new X.Workbook();wb.creator='Control de lotes';
  const split={};for(const l of S.lots)Object.assign(split,paySplit(l));
  const all=movements().filter(m=>m.d&&m.d.slice(0,4)===year);
  const months=Array.from({length:12},(_,i)=>({k:year+'-'+pad(i+1),prima:0,reserva:0,contado:0,cap:0,int:0,rec:0,tot:0,meth:{}}));
  for(const m of all){if(!counts(m))continue;const o=months[+m.d.slice(5,7)-1];
    if(m.t==='cuota'){const s=split[m.p.id]||{cap:m.a,int:0};o.cap+=s.cap;o.int+=s.int}else if(m.t==='recargo')o.rec+=m.a;else o[m.t]+=m.a;
    o.tot+=m.a;o.meth[m.method]=(o.meth[m.method]||0)+m.a}
  const MK=Object.keys(METH);
  const res=months.map(o=>[mname(o.k),r2(o.prima),r2(o.reserva),r2(o.contado),r2(o.cap),r2(o.int),r2(o.rec),r2(o.tot),...MK.map(k=>r2(o.meth[k]||0))]);
  const sum=i=>r2(res.reduce((a,r)=>a+(+r[i]||0),0));
  res.push(['TOTAL '+year,...Array.from({length:7+MK.length},(_,i)=>sum(i+1))]);
  const w1=sheet(wb,'Resumen mensual',['Mes','Prima','Reservas','Contado','Cuotas · capital','Cuotas · interés','Recargos por mora','Total cobrado',...MK.map(k=>'Forma: '+METH[k])],res,Array.from({length:7+MK.length},(_,i)=>i+1));
  w1.getRow(res.length+1).font={bold:true};
  const det=all.map(m=>{const c=cliById(m.l.client_id)||{};const s=m.t==='cuota'?(split[m.p.id]||{cap:m.a,int:0}):{cap:'',int:''};
    return [xdate(m.d),rnum(m.rn),m.l.num,m.l.mz,c.name||m.cli,c.dui||m.l.dui,c.nit||'',TL[m.t]||m.t,METH[m.method]||'',m.p.bank,m.p.ref,m.void?0:r2(m.a),m.void?'':s.cap,m.void?'':s.int,m.void?'ANULADO':'',m.p.void_reason,m.p.dte_num,m.p.dte_code,(PROFILES[m.by]&&(PROFILES[m.by].name||PROFILES[m.by].email))||'']});
  const w2=sheet(wb,'Detalle de recibos',['Fecha','Recibo','Lote','Bloque','Cliente','DUI','NIT','Tipo','Forma de pago','Banco','Referencia','Monto','Capital','Interés','Estado','Motivo de anulación','DTE número','DTE código','Registrado por'],det,[11,12,13]);
  w2.getColumn(1).numFmt='dd/mm/yyyy';
  const ag=agingRows();
  sheet(wb,'Antigüedad de saldos',['Cliente','Lotes','No vencido','1-30 días','31-60 días','61-90 días','Más de 90 días','Total vencido','Saldo total'],ag.map(o=>[o.name,o.lots.join(', '),r2(o.cur),r2(o.b1),r2(o.b2),r2(o.b3),r2(o.b4),r2(o.venc),r2(o.total)]),[2,3,4,5,6,7,8]);
  const sal=S.lots.filter(l=>l.st!=='disp').map(l=>{const r=calc(l),c=cliById(l.client_id)||{};const am=amort(l,r);const capPaid=Object.entries(paySplit(l)).reduce((a,[,v])=>a+v.cap,0);const fin=Math.max(0,(+l.price||0)-(+l.prima||0));
    return [l.num,l.mz,c.name||l.cli,c.dui||l.dui,ST[l.st].t,r2(+l.price||0),r2(r.paid),r2(r.due),l.st==='cuo'?r2(fin-capPaid):'',r.late?r.atr:'',r2(r.recPend||0)]});
  sheet(wb,'Saldos por cobrar',['Lote','Bloque','Cliente','DUI','Estado','Precio','Pagado','Saldo del plan','Capital pendiente','Cuotas atrasadas','Recargos pendientes'],sal,[5,6,7,8,10]);
  await saveWorkbook(wb,fname('Reporte contable '+year+' '+S.name)+'.xlsx','el reporte');
}

/* ---------- pestaña Clientes ---------- */
let CSEL=null,CQ='';
function cliStats(cid){
  const ls=S.lots.filter(l=>l.client_id===cid);let due=0,paid=0,late=0,atr=0;
  for(const l of ls){const r=calc(l);due+=r.due;paid+=r.paid;if(r.late){late++;atr+=r.atr}}
  return {ls,due:r2(due),paid:r2(paid),late,atr};
}
function renderClientes(){
  const box=$('#clbody');if(!box||tab!=='clientes')return;
  const q=norm(CQ);
  const rows=(S.clients||[]).map(c=>({c,st:cliStats(c.id)})).filter(o=>!q||norm(o.c.name+' '+o.c.dui+' '+o.c.nit+' '+o.c.tel+' '+o.st.ls.map(l=>l.num).join(' ')).includes(q))
    .sort((a,b)=>String(a.c.name).localeCompare(String(b.c.name),'es'));
  if(CSEL&&!cliById(CSEL))CSEL=null;
  const c=cliById(CSEL),st=c&&cliStats(c.id);
  box.innerHTML=`<div class="cohead"><h2>Clientes</h2><div class="row"><input id="clq" type="search" placeholder="Buscar por nombre, DUI, NIT o lote" value="${esc(CQ)}" style="width:280px">${can('lots')?'<button class="pri" id="clnew">Nuevo cliente</button>':''}</div></div>
  <div class="cgrid" style="margin-top:12px"><div>${rows.length?`<div class="scroll"><table class="stack"><thead><tr><th>Cliente</th><th>DUI</th><th>Teléfono</th><th>Lotes</th><th class="r">Saldo</th><th>Situación</th></tr></thead><tbody>${rows.map(o=>`<tr data-c="${esc(o.c.id)}" class="${o.c.id===CSEL?'on':''}"><td><b>${esc(o.c.name)}</b></td><td>${esc(o.c.dui)}</td><td>${esc(o.c.tel)}</td><td>${o.st.ls.map(l=>esc(l.num)).join(', ')||'—'}</td><td class="r">${o.st.due?money(o.st.due):''}</td><td>${o.st.late?`<span style="color:${LATE}">En mora (${o.st.atr})</span>`:o.st.ls.length?'Al día':'Sin lotes'}</td></tr>`).join('')}</tbody></table></div>`:'<p class="small">No hay clientes que coincidan.</p>'}</div>
  <aside class="card" id="cficha">${c?`<div class="ph"><div><h2>${esc(c.name)}</h2><p class="small" style="margin:6px 0 0">${[c.dui&&'DUI '+esc(c.dui),c.nit&&'NIT '+esc(c.nit)].filter(Boolean).join(' · ')||'Sin documento registrado'}</p></div><button id="cfclose" aria-label="Cerrar">✕</button></div>
    <dl class="small" style="display:grid;grid-template-columns:7em 1fr;gap:4px 10px;margin:0 0 10px">${[['Teléfono',c.tel],['Correo',c.email],['Dirección',c.address],['Beneficiario',c.beneficiary],['Notas',c.notes]].filter(x=>x[1]).map(x=>`<dt>${x[0]}</dt><dd style="margin:0;color:var(--ink)">${esc(x[1])}</dd>`).join('')}</dl>
    <div class="row"><button id="cfedit">${can('lots')?'Editar datos':'Ver datos'}</button>${can('del')&&!st.ls.length?'<button id="cfdel" class="dang">Borrar cliente</button>':''}</div>
    <div class="kp" style="margin-top:12px"><div>Pagado<b>${money(st.paid,1)}</b></div><div>Saldo<b style="color:${st.late?LATE:'inherit'}">${money(st.due,1)}</b></div></div>
    <h3 style="margin-top:16px">Lotes</h3>${st.ls.length?`<ul class="plist">${st.ls.map(l=>{const r=calc(l);return `<li><b>${esc(l.num)}</b><span>${esc(stText(l))}${r.due?' · saldo '+money(r.due,1):''}${r.next?' · próx. '+fd(r.next):''}</span><button data-go="${esc(l.id)}">Ver</button>${(c.tel)?`<a class="btn" style="min-height:34px" href="${esc(waLink(l,r))}" target="_blank" rel="noopener">WhatsApp</a>`:''}</li>`}).join('')}</ul>`:'<p class="small">Este cliente no tiene lotes asignados.</p>'}
    <h3 style="margin-top:16px">Documentos del cliente</h3><div id="attC"></div>`
   :'<h2>Ficha del cliente</h2><p class="small">Elige un cliente de la lista para ver sus datos, sus lotes, su saldo y sus documentos.</p>'}</aside></div>`;
  const qi=$('#clq');qi.oninput=()=>{CQ=qi.value;const pos=qi.selectionStart;renderClientes();const n=$('#clq');n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}};
  const nb=$('#clnew');if(nb)nb.onclick=()=>editClient(null,'',x=>{CSEL=x.id;renderClientes()});
  box.querySelectorAll('tr[data-c]').forEach(tr=>tr.onclick=()=>{CSEL=tr.dataset.c;renderClientes()});
  if(c){$('#cfclose').onclick=()=>{CSEL=null;renderClientes()};$('#cfedit').onclick=()=>editClient(c.id);
    const d=$('#cfdel');if(d)d.onclick=()=>{if(!d.dataset.c){d.dataset.c=1;d.textContent='¿Seguro? Toca otra vez';return}const id=c.id;CSEL=null;commit(()=>{S.clients=S.clients.filter(x=>x.id!==id)});renderClientes()};
    box.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{tabTo('plano');select(b.dataset.go);const l=byId(b.dataset.go);if(hasPts(l))zoomTo(l.pts,true)});
    renderAtts($('#attC'),{client_id:c.id})}
}
/* ---------- documentos adjuntos ---------- */
const fsize=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
const safeKey=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9._-]+/g,'_').slice(-80);
function renderAtts(box,key){
  if(!box)return;
  const list=ATTS.filter(a=>key.lot_id?a.lot_id===key.lot_id:a.client_id===key.client_id).sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
  box.innerHTML=`${list.length?`<ul class="plist">${list.map(a=>`<li><b style="font-weight:600">${esc(a.name)}</b><span>${fsize(+a.size||0)} · ${fd(String(a.created_at||'').slice(0,10))}${a.by?` · <span data-by="${esc(a.by)}">…</span>`:''}</span><button data-ao="${esc(a.id)}">Abrir</button>${can('del')?`<button data-ad="${esc(a.id)}" class="dang">Borrar</button>`:''}</li>`).join('')}</ul>`:'<p class="small">Sin documentos.</p>'}
  ${can('pay')?'<div class="row"><label class="btn">Adjuntar archivo<input type="file" multiple hidden></label><span class="small">DUI escaneado, contrato firmado, comprobantes… (máx. 20 MB c/u)</span></div>':''}`;
  fillNames(box);
  const inp=box.querySelector('input[type=file]');if(inp)inp.onchange=async()=>{const files=[...inp.files];inp.value='';for(const f of files)await uploadAtt(f,key);renderAtts(box,key)};
  box.querySelectorAll('[data-ao]').forEach(b=>b.onclick=()=>openAtt(ATTS.find(a=>a.id===b.dataset.ao)));
  box.querySelectorAll('[data-ad]').forEach(b=>b.onclick=async()=>{if(!b.dataset.c){b.dataset.c=1;b.textContent='¿Seguro?';return}await delAtt(ATTS.find(a=>a.id===b.dataset.ad));renderAtts(box,key)});
}
async function uploadAtt(f,key){
  if(f.size>20*1048576){toast(f.name+' pesa más de 20 MB.');return}
  const id='A'+(crypto.randomUUID?crypto.randomUUID().replace(/-/g,''):Date.now().toString(36)+Math.random().toString(36).slice(2));
  const path=(key.lot_id?'lotes/'+safeKey(key.lot_id):'clientes/'+safeKey(key.client_id))+'/'+id+'-'+safeKey(f.name);
  toast('Subiendo '+f.name+'…');
  const up=await sb.storage.from('documentos').upload(path,f,{contentType:f.type||'application/octet-stream',upsert:false});
  if(up.error){toast('No se pudo subir '+f.name+': '+up.error.message);return}
  const row={id,lot_id:key.lot_id||null,client_id:key.client_id||null,name:f.name,path,size:f.size,mime:f.type||''};
  const {data,error}=await sb.from('attachments').insert(row).select('*').maybeSingle();
  if(error){toast('No se pudo registrar '+f.name+': '+error.message);await sb.storage.from('documentos').remove([path]);return}
  ATTS.push(data||{...row,created_at:new Date().toISOString(),by:ME});toast(f.name+' adjuntado.');
}
async function openAtt(a){
  if(!a)return;toast('Abriendo '+a.name+'…');
  const {data,error}=await sb.storage.from('documentos').download(a.path);
  if(error||!data){toast('No se pudo descargar el archivo.');return}
  const bytes=new Uint8Array(await data.arrayBuffer());
  if(window.desk&&window.desk.openTemp){const r=await window.desk.openTemp({filename:a.name,data:bytes});if(!r)toast('No se pudo abrir el archivo.')}
  else saveFile(a.name,bytes,'el archivo');
}
async function delAtt(a){
  if(!a)return;const {error}=await sb.from('attachments').delete().eq('id',a.id);
  if(error){toast('No se pudo borrar: '+error.message);return}
  await sb.storage.from('documentos').remove([a.path]);ATTS=ATTS.filter(x=>x.id!==a.id);toast('Documento borrado.');
}
/* ---------- contraseñas ---------- */
function pwModal(title,intro,onSave){
  $('#mbody').innerHTML=`<h2 style="font-size:24px">${title}</h2>${intro?`<p class="small">${intro}</p>`:''}
    <form id="pwf"><label>Contraseña nueva<input name="a" type="password" minlength="8" autocomplete="new-password" required></label>
    <label style="margin-top:10px">Repítela<input name="b" type="password" minlength="8" autocomplete="new-password" required></label>
    <div class="row"><button class="pri">Guardar contraseña</button><button type="button" id="pwx">Cancelar</button></div></form>`;
  $('#modal').hidden=false;$('#pwx').onclick=closeModal;setTimeout(()=>$('#pwf').elements.a.focus(),30);
  $('#pwf').onsubmit=async e=>{e.preventDefault();const E=e.target.elements;if(E.a.value!==E.b.value){toast('Las dos contraseñas no coinciden.');return}
    const b=e.target.querySelector('.pri');b.disabled=true;const err=await onSave(E.a.value);b.disabled=false;if(err){toast(err);return}closeModal()};
}
function changeMyPassword(){pwModal('Cambiar mi contraseña','Mínimo 8 caracteres.',async pw=>{const {error}=await sb.auth.updateUser({password:pw});if(error)return 'No se pudo cambiar: '+error.message;toast('Tu contraseña se cambió.')})}
function adminSetPassword(p){pwModal('Nueva contraseña para '+esc(p.name||p.email),'Comunícale la contraseña a la persona por un medio seguro y pídele que la cambie al entrar (en su nombre, arriba › Cambiar contraseña).',async pw=>{const {error}=await sb.rpc('admin_set_password',{target:p.id,new_password:pw});if(error)return 'No se pudo cambiar: '+error.message;toast('Contraseña cambiada.')})}
function forgotScreen(msg,email){
  showGate(`<h2>Recuperar la contraseña</h2>${msg?`<p class="flag bad">${esc(msg)}</p>`:''}<p class="small">Te enviaremos un código de 6 dígitos a tu correo.</p>
  <form id="fg"><label>Correo<input name="email" type="email" value="${esc(email||'')}" required></label><div class="row"><button class="pri">Enviar código</button><button type="button" id="fgb">Volver</button></div></form>
  <p class="small" style="margin-top:14px">¿No llega el correo? Pide a un administrador que te ponga una contraseña nueva desde Configuración › Usuarios.</p>`);
  $('#fgb').onclick=()=>loginScreen();
  $('#fg').onsubmit=async e=>{e.preventDefault();const em=e.target.elements.email.value.trim();e.target.querySelector('.pri').disabled=true;
    const {error}=await sb.auth.resetPasswordForEmail(em);
    if(error){forgotScreen(/rate|limit/i.test(error.message)?'Se enviaron demasiados correos en poco tiempo. Espera unos minutos o pide ayuda a un administrador.':error.message,em);return}
    codeScreen(em)};
}
function codeScreen(email,msg){
  showGate(`<h2>Escribe el código</h2>${msg?`<p class="flag bad">${esc(msg)}</p>`:''}<p class="small">Revisa el correo de ${esc(email)} (también la carpeta de spam).</p>
  <form id="cd"><label>Código de 6 dígitos<input name="code" inputmode="numeric" autocomplete="one-time-code" required></label>
  <label style="margin-top:10px">Contraseña nueva<input name="pw" type="password" minlength="8" autocomplete="new-password" required></label>
  <div class="row"><button class="pri">Cambiar contraseña y entrar</button><button type="button" id="cdb">Volver</button></div></form>`);
  $('#cdb').onclick=()=>loginScreen();
  $('#cd').onsubmit=async e=>{e.preventDefault();const E=e.target.elements;e.target.querySelector('.pri').disabled=true;
    const v=await sb.auth.verifyOtp({email,token:E.code.value.trim(),type:'recovery'});
    if(v.error){codeScreen(email,'El código no es válido o ya venció. Pide uno nuevo.');return}
    const u=await sb.auth.updateUser({password:E.pw.value});
    if(u.error){codeScreen(email,'No se pudo guardar la contraseña: '+u.error.message);return}
    afterLogin()};
}
/* ---------- bitácora ---------- */
const TBL={lots:'Lote',payments:'Pago',clients:'Cliente',settings:'Configuración',profiles:'Usuario',attachments:'Documento'};
const ACT={insert:'creó',update:'cambió',delete:'borró','contraseña':'cambió la contraseña de'};
const FLD={num:'número',mz:'bloque',st:'estado',price:'precio',area:'área',cli:'cliente',client_id:'cliente',prima:'prima',n:'plazo',rate:'interés',start:'1.ª cuota',reserva:'reserva',notes:'notas',void:'anulado',void_reason:'motivo',dte_code:'código DTE',dte_num:'número DTE',dte_date:'fecha DTE',method:'forma de pago',bank:'banco',ref:'referencia',note:'nota',name:'nombre',dui:'DUI',nit:'NIT',tel:'teléfono',role:'rol',active:'activa',cfg:'configuración',plan:'plano',a:'monto',d:'fecha',t:'tipo',rn:'recibo'};
function audWhat(a){
  const ch=a.changes||{};
  if(a.tbl==='payments'){const rn=ch.rn&&ch.rn.despues!==undefined?ch.rn.despues:ch.rn;const l=byId(ch.lot_id&&ch.lot_id.despues||ch.lot_id);let p=null;for(const x of S.lots){p=(x.pays||[]).find(q=>q.id===a.row_id);if(p){return `recibo ${rnum(p.rn)} del lote ${esc(x.num)}`}}return `pago ${rn?rnum(rn):''}`.trim()}
  if(a.tbl==='lots'){const l=byId(a.row_id);return 'lote '+esc(l?l.num:(ch.num&&(ch.num.despues||ch.num))||a.row_id)}
  if(a.tbl==='clients'){const c=cliById(a.row_id);return 'cliente '+esc(c?c.name:(ch.name&&(ch.name.despues||ch.name))||'')}
  if(a.tbl==='profiles'){const p=PROFILES[a.row_id];return esc(p?(p.name||p.email):'un usuario')}
  if(a.tbl==='attachments')return 'documento '+esc(ch.name||'');
  return (TBL[a.tbl]||a.tbl).toLowerCase();
}
const audVal=v=>v==null||v===''?'vacío':typeof v==='object'?'…':String(v).length>40?String(v).slice(0,40)+'…':String(v);
function audDetail(a){
  const ch=a.changes||{};if(a.action!=='update')return a.tbl==='payments'&&a.action==='insert'?`${m2(ch.a)} · ${TL[ch.t]||ch.t||''}`:'';
  return Object.entries(ch).slice(0,6).map(([k,v])=>`${FLD[k]||k}: ${esc(audVal(v&&v.antes))} → ${esc(audVal(v&&v.despues!==undefined?v.despues:v))}`).join(' · ');
}
async function openAudit(){
  $('#mbody').innerHTML=`<h2 style="font-size:24px">Bitácora de cambios</h2><div class="row"><label>Qué<select id="auT"><option value="">Todo</option>${Object.entries(TBL).map(([k,v])=>`<option value="${k}">${v}s</option>`).join('')}</select></label><label>Quién<select id="auU"><option value="">Todos</option>${Object.values(PROFILES).map(p=>`<option value="${esc(p.id)}">${esc(p.name||p.email)}</option>`).join('')}</select></label><label>Desde<input type="date" id="auD" value="${addD(TODAY,-30)}"></label><button id="aux" style="align-self:end">Cerrar</button></div><div class="aud" id="aul"><p>Cargando…</p></div>`;
  $('#modal').hidden=false;$('#aux').onclick=closeModal;
  const load=async()=>{let q=sb.from('audit_log').select('*').gte('at',$('#auD').value+'T00:00:00').order('at',{ascending:false}).limit(400);
    if($('#auT').value)q=q.eq('tbl',$('#auT').value);if($('#auU').value)q=q.eq('by',$('#auU').value);
    const {data,error}=await q;const box=$('#aul');if(!box)return;
    if(error){box.innerHTML=`<p class="flag bad">${esc(error.message)}</p>`;return}
    box.innerHTML=data.length?`<ul>${data.map(a=>{const p=PROFILES[a.by];const when=new Date(a.at);return `<li><small>${when.toLocaleDateString('es')} ${when.toLocaleTimeString('es',{hour:'2-digit',minute:'2-digit'})}</small> · <b>${esc(p?(p.name||p.email):'Sistema')}</b> ${ACT[a.action]||a.action} ${a.tbl==='payments'&&a.action==='update'&&a.changes&&a.changes.void?'(ANULÓ) ':''}${audWhat(a)}<br><small>${audDetail(a)}</small></li>`}).join('')}</ul>`:'<p class="small">Sin cambios en ese período.</p>'};
  ['auT','auU','auD'].forEach(id=>$('#'+id).onchange=load);load();
}

/* ---------- configuración ---------- */
const LT={none:'Sin recargo',fijo:'Monto fijo por cuota atrasada',pct:'Porcentaje de la cuota (una vez)',mes:'Porcentaje de la cuota por cada mes de atraso'};
function polText(){const C=S.cfg;if(C.lateType==='none')return 'Sin recargo por mora.';const g=+C.grace?` después de ${C.grace} día${+C.grace>1?'s':''} de gracia`:' desde el día siguiente al vencimiento';
  return C.lateType==='fijo'?`${m2(C.lateAmt)} por cada cuota pagada tarde${g}.`:C.lateType==='pct'?`${C.latePct}% de la cuota, una vez por cada cuota pagada tarde${g}.`:`${C.latePct}% de la cuota por cada mes (o fracción) de atraso${g}.`}
async function renderCfg(){
  const b=$('#cfgbody');if(!b)return;const C=S.cfg,adm=can('cfg');
  const ro=Object.entries(ROLES).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
  let h='';
  if(!adm){h=`<p class="small">Solo un administrador puede cambiar la configuración.</p><p><b>Recargo por mora:</b> ${esc(polText())}</p>`}
  else h=`<form id="cf" autocomplete="off"><h3>Datos que aparecen en los recibos</h3>
    <div class="g2">${F('Empresa o vendedor','empresa',C.empresa,'text','placeholder="'+esc(S.name)+'"')}${F('Teléfono','tel',C.tel,'tel')}</div>
    <div style="margin-top:10px">${F('Dirección','dir',C.dir)}</div>
    <h3>Recargo por mora</h3>
    <label>Regla<select name="lateType">${Object.entries(LT).map(([k,v])=>`<option value="${k}"${C.lateType===k?' selected':''}>${v}</option>`).join('')}</select></label>
    <div class="g2" style="margin-top:10px"><span data-lt="fijo">${F('Monto por cuota ($)','lateAmt',C.lateAmt||'','number','step="any" min="0"')}</span><span data-lt="pct mes">${F('Porcentaje (%)','latePct',C.latePct||'','number','step="any" min="0"')}</span>${F('Días de gracia','grace',C.grace||0,'number','step="1" min="0"')}</div>
    <p class="small">El recargo se calcula para cada cuota cubierta después de su vencimiento más los días de gracia, y para las vencidas que siguen pendientes. Si cambias la regla, se recalculan los recargos de todas las cuotas, también las anteriores; los recargos ya cobrados quedan registrados como pagos.</p>
    <h3>Mensajes de WhatsApp</h3>
    <label>Recordatorio de cuota<textarea name="waRem" rows="3">${esc(C.waRem)}</textarea></label>
    <label style="margin-top:10px">Aviso de mora<textarea name="waMora" rows="3">${esc(C.waMora)}</textarea></label>
    <div class="g2" style="margin-top:10px">${F('Recordar con cuántos días de anticipación','waDays',C.waDays??5,'number','step="1" min="0" max="31"')}</div>
    <p class="small">Puedes usar: {cliente} {lote} {monto} {fecha} {atrasadas} {empresa}. El programa abre WhatsApp con el mensaje escrito; tú decides si lo envías.</p>
    <div class="row"><button class="pri">Guardar configuración</button></div></form>`;
  h+=`<h3>Usuarios y permisos</h3><p class="small"><b>Administrador:</b> todo, incluido el plano, la configuración y borrar. <b>Cobros y ventas:</b> estado de los lotes, clientes, pagos y recibos. <b>Consulta:</b> solo ver, revisar reportes y descargar recibos. Cada persona crea su cuenta desde la pantalla de entrada; aquí la activas y le das un rol. La base de datos hace cumplir estos permisos.</p>`;
  if(adm){const ps=Object.values(PROFILES).sort((a,b)=>(a.active-b.active)||String(a.name||a.email).localeCompare(String(b.name||b.email)));
    h+=`<ul class="ulist" id="ul">${ps.map(p=>`<li data-u="${esc(p.id)}"><span><b>${esc(p.name||'Sin nombre')}</b><br><span class="small">${esc(p.email||'')}${p.active?'':' · <b style="color:var(--late)">pendiente de activar</b>'}</span></span><select data-ur ${p.id===ME?'disabled':''}>${ro}</select><label class="chk"><input type="checkbox" data-ua ${p.active?'checked':''} ${p.id===ME?'disabled':''}> Activa</label>${p.id===ME?'':'<button data-upw>Nueva contraseña</button>'}</li>`).join('')}</ul>
    <p class="small">Recomendación: ten al menos dos cuentas de administrador activas, por si alguien olvida su contraseña.</p>
    <h3>Bitácora</h3><p class="small">Quién registró, cambió o anuló cada pago, lote o cliente, y cuándo.</p><div class="row"><button id="aud">Ver bitácora de cambios</button></div>`}
  b.innerHTML=h;
  const cf=$('#cf');
  if(cf){const sync=()=>{const v=cf.elements.lateType.value;cf.querySelectorAll('[data-lt]').forEach(e=>e.hidden=!e.dataset.lt.split(' ').includes(v))};sync();cf.elements.lateType.onchange=sync;
    cf.onsubmit=e=>{e.preventDefault();const E=cf.elements;const o={empresa:E.empresa.value.trim(),tel:E.tel.value.trim(),dir:E.dir.value.trim(),lateType:E.lateType.value,lateAmt:+E.lateAmt.value||0,latePct:+E.latePct.value||0,grace:Math.max(0,Math.round(+E.grace.value||0)),waRem:E.waRem.value.trim(),waMora:E.waMora.value.trim(),waDays:Math.max(0,Math.round(+E.waDays.value||0))};
      if(o.lateType==='fijo'&&!o.lateAmt||((o.lateType==='pct'||o.lateType==='mes')&&!o.latePct)){toast('Indica el monto o el porcentaje del recargo.');return}
      commit(()=>{Object.assign(S.cfg,o)});toast('Configuración guardada.')}}
  b.querySelectorAll('#ul li[data-u]').forEach(li=>{const id=li.dataset.u,s=li.querySelector('select'),a=li.querySelector('[data-ua]');s.value=PROFILES[id].role;
    const save=async(patch)=>{const {error}=await sb.from('profiles').update(patch).eq('id',id);if(error){toast('No se pudo cambiar: '+error.message)}else{Object.assign(PROFILES[id],patch);toast('Usuario actualizado.');renderCfg()}};
    s.onchange=()=>save({role:s.value});a.onchange=()=>save({active:a.checked});
    const pw=li.querySelector('[data-upw]');if(pw)pw.onclick=()=>adminSetPassword(PROFILES[id])});
  const au=$('#aud');if(au)au.onclick=openAudit;
}

/* ---------- datos de ejemplo ---------- */
const dx=$('#demox');dx.onclick=()=>{
  if(!can('cfg'))return;
  if(!dx.dataset.c){dx.dataset.c=1;dx.textContent='¿Quitar todos los lotes de ejemplo? Toca otra vez';setTimeout(()=>{if(dx.isConnected){dx.textContent='Quitar datos de ejemplo';delete dx.dataset.c}},4000);return}
  delete dx.dataset.c;dx.textContent='Quitar datos de ejemplo';sel=null;
  commit(()=>{
    for(const l of S.lots)if(l.demo&&hasPts(l))S.free.push({id:(l.fid&&!S.free.some(f=>f.id===l.fid))?l.fid:newFid(),pts:l.pts});
    const demoCli=new Set(S.lots.filter(l=>l.demo&&l.client_id).map(l=>l.client_id));
    S.lots=S.lots.filter(l=>!l.demo);
    for(const l of S.lots)demoCli.delete(l.client_id);
    S.clients=(S.clients||[]).filter(c=>!demoCli.has(c.id)||ATTS.some(a=>a.client_id===c.id));
  });
  toast('Datos de ejemplo quitados. Los polígonos volvieron a quedar sin vincular.');
};

/* ---------- inicio ---------- */
function renderAll(){
  computeRole();
  if(USER_READY&&!can('plan')&&(mode!=='view'||RV)){RV=false;CAND=[];mode='view';draft=[];cut=[]}
  if(sel&&!shape(sel))sel=null;
  $('#pname').disabled=!can('cfg');$('#up2').hidden=!can('plan');
  for(const id of ['doin','doimp','wipe'])$('#'+id).disabled=!can('cfg');
  const nd=S.lots.filter(l=>l.demo).length;$('#demob').hidden=!nd;$('#demon').textContent=nd;$('#demox').hidden=!can('cfg');
  renderWho();renderCobros();renderCfg();renderClientes();
  $('#pname').value=S.name||'Mi proyecto';
  drawMap();renderPanel();renderStats();renderList();renderTools();drawDraft();
}
if(redrawId&&!byId(redrawId))redrawId=null;
start();
}
