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

function calc(l){
  const price=+l.price||0,n=Math.max(0,Math.round(+l.n||0));
  const r={paid:0,due:0,plan:0,cuota:0,pc:0,n,dc:0,atr:0,next:null,late:false,sp:0};
  if(l.st==='cont'){r.paid=price;r.plan=price}
  else if(l.st==='res'){r.paid=+l.reserva||0}
  else if(l.st==='cuo'){
    const prima=+l.prima||0,P=Math.max(0,price-prima),i=(+l.rate||0)/1200;
    r.cuota=n>0?Math.round((i>0?P*i/(1-Math.pow(1+i,-n)):P/n)*100)/100:0;
    r.sp=(l.pays||[]).reduce((a,p)=>a+(+p.a||0),0);
    r.paid=prima+r.sp;r.plan=prima+r.cuota*n;r.due=Math.max(0,r.plan-r.paid);
    r.pc=r.cuota>0?Math.min(n,Math.floor((r.sp+0.01)/r.cuota)):0;
    if(l.start&&n){for(let k=0;k<n;k++){if(addM(l.start,k)<=TODAY)r.dc++;else break}}
    r.atr=Math.max(0,r.dc-r.pc);r.late=r.atr>0;
    r.next=(l.start&&r.pc<n)?addM(l.start,r.pc):null;
    r.sch=sched(l,r);
    r.recGen=r.sch.reduce((a,x)=>a+x.rec,0);
    r.recPaid=(l.pays||[]).filter(p=>p.t==='recargo').reduce((a,p)=>a+(+p.a||0),0);
    r.recExo=(l.pays||[]).filter(p=>p.t==='exo').reduce((a,p)=>a+(+p.a||0),0);
    r.recPend=Math.max(0,Math.round((r.recGen-r.recPaid-r.recExo)*100)/100);
    const od=r.sch.find(x=>!x.paid&&x.due<TODAY);r.oldest=od?od.due:null;
  }
  return r;
}
const isCuotaPay=p=>!p.t||p.t==='cuota';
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

const blank=()=>migrate({v:2,ts:Date.now(),sample:false,name:'Mi proyecto',seq:0,fseq:0,img:null,lots:[],free:[]});
/* v1 guardaba vértices en píxeles; v2 los guarda normalizados (0–1) respecto de la imagen */
function migrate(o){
  if(!o||!Array.isArray(o.lots))return null;
  if(!Array.isArray(o.free))o.free=[];
  if((o.v||1)<2){const w=(o.img&&o.img.w)||1,h=(o.img&&o.img.h)||1;for(const l of o.lots)if(hasPts(l))l.pts=l.pts.map(p=>[r6(p[0]/w),r6(p[1]/h)]);o.v=2}
  if((o.v||1)<3){o.v=3}
  o.cfg=Object.assign({empresa:'',dir:'',tel:'',grace:0,lateType:'none',lateAmt:0,latePct:0,defRole:'consulta'},o.cfg||{});
  if(!o.roles||typeof o.roles!=='object')o.roles={};
  o.rseq=o.rseq||0;
  const all=[];for(const l of o.lots){l.pays=Array.isArray(l.pays)?l.pays:[];for(const p of l.pays){if(!p.t)p.t='cuota';if(!p.rn&&p.t!=='exo')all.push(p)}}
  all.sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:0).forEach(p=>{o.rseq++;p.rn=o.rseq});
  o.seq=o.seq||0;o.fseq=o.fseq||0;return o;
}

/* ---------- estado ---------- */
let S=blank();
let U={};try{U=JSON.parse(sessionStorage.getItem(UK)||'{}')||{}}catch(e){}
let sel=U.sel||null,vb=U.vb||null,tab=['lista','cobros'].includes(U.tab)?U.tab:'plano',mode=['edit','draw'].includes(U.mode)?U.mode:'view',redrawId=U.redraw||null,hist=[];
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
const LOT_COLS=['id','num','mz','area','price','st','cli','dui','tel','notes','prima','n','rate','start','pdate','reserva','rdate','sdate','prn','rrn','crn','pts','demo','fid'];
const NUMF=['area','price','prima','n','rate','reserva','prn','rrn','crn'],DATEF=['start','pdate','rdate','sdate'];
function rowToLot(r){const l={};for(const k of LOT_COLS){let v=r[k];if(v==null)v=(k==='pts'?null:k==='demo'?false:'');else if(NUMF.includes(k))v=+v;l[k]=v}if(!l.demo)delete l.demo;if(!l.fid)delete l.fid;l.pays=[];return l}
function lotToRow(l){const r={};for(const k of LOT_COLS){let v=l[k];if(k==='pts'){r.pts=hasPts(l)?l.pts:null;continue}if(k==='demo'){r.demo=!!v;continue}
  if(NUMF.includes(k)||DATEF.includes(k)||k==='fid')r[k]=(v===''||v==null||(NUMF.includes(k)&&!isFinite(+v)))?null:(NUMF.includes(k)?+v:v);else r[k]=v==null?'':String(v)}
  if(!r.num)r.num='?';if(!['disp','res','cont','cuo'].includes(r.st))r.st='disp';if(r.n!=null)r.n=Math.max(1,Math.round(r.n));return r}
const payToRow=(p,lid)=>({id:p.id,lot_id:lid,d:p.d,a:Math.round((+p.a||0)*100)/100,t:p.t||'cuota',note:p.note||'',rn:p.rn||null,by:p.by||null});
const rowToPay=r=>({id:r.id,d:r.d,a:+r.a,t:r.t,note:r.note||'',rn:r.rn,by:r.by});
const settingsRow=()=>({name:S.name||'Mi proyecto',cfg:S.cfg,plan:S.img&&S.img.path?{path:S.img.path,w:S.img.w,h:S.img.h}:null});
/* Fotografía de lo último guardado en el servidor, para enviar solo lo que cambió */
let BASE=null;
function takeBase(){
  const lots=new Map(),pays=new Map(),free=new Map();
  for(const l of S.lots){lots.set(l.id,JSON.stringify(lotToRow(l)));for(const p of l.pays||[])pays.set(p.id,JSON.stringify(payToRow(p,l.id)))}
  for(const f of S.free)free.set(f.id,JSON.stringify(f.pts));
  BASE={lots,pays,free,settings:JSON.stringify(settingsRow())};
}
async function fetchAll(){
  const page=async(t,cols)=>{let out=[],from=0;for(;;){const {data,error}=await sb.from(t).select(cols).order('id').range(from,from+999);if(error)throw error;out=out.concat(data);if(data.length<1000)break;from+=1000}return out};
  const [st,lots,pays,free,profs]=await Promise.all([sb.from('settings').select('*').eq('id',1).maybeSingle(),page('lots','*'),page('payments','*'),page('free_polygons','id,pts'),page('profiles','id,email,name,role,active,created_at')]);
  if(st.error)throw st.error;
  return {settings:st.data,lots,pays,free,profs};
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
  const o={v:3,ts:Date.now(),sample:false,name:s.name,seq:0,fseq:0,img,lots:L,free:D.free.map(f=>({id:f.id,pts:f.pts})),cfg:s.cfg||{},roles:{},rseq:0};
  migrate(o);
  for(const l of o.lots){const m=/^L(\d+)$/.exec(l.id);if(m)o.seq=Math.max(o.seq,+m[1])}
  for(const f of o.free){const m=/^F(\d+)$/.exec(f.id);if(m)o.fseq=Math.max(o.fseq,+m[1])}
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
  const cur={lots:new Map(),pays:new Map(),free:new Map()},lotRow={},payRow={};
  for(const l of S.lots){const r=lotToRow(l);lotRow[l.id]=r;cur.lots.set(l.id,JSON.stringify(r));for(const p of l.pays||[]){const pr=payToRow(p,l.id);payRow[p.id]=pr;cur.pays.set(p.id,JSON.stringify(pr))}}
  for(const f of S.free)cur.free.set(f.id,JSON.stringify(f.pts));
  const diff=(a,b)=>{const ins=[],upd=[],del=[];for(const [k,v] of b){if(!a.has(k))ins.push(k);else if(a.get(k)!==v)upd.push(k)}for(const k of a.keys())if(!b.has(k))del.push(k);return {ins,upd,del}};
  const dl=diff(BASE.lots,cur.lots),dp=diff(BASE.pays,cur.pays),dfr=diff(BASE.free,cur.free);
  const stg=JSON.stringify(settingsRow()),dS=stg!==BASE.settings;
  if(!dl.ins.length&&!dl.upd.length&&!dl.del.length&&!dp.ins.length&&!dp.upd.length&&!dp.del.length&&!dfr.ins.length&&!dfr.upd.length&&!dfr.del.length&&!dS){setSave('Guardado');return}
  const E=r=>{if(r.error)throw r.error;return r};
  try{
    if(dS)E(await sb.from('settings').update(settingsRow()).eq('id',1));
    for(const c of chunks(dl.ins))E(await sb.from('lots').insert(c.map(id=>lotRow[id])));
    if(ROLE==='admin'){for(const c of chunks(dl.upd))E(await sb.from('lots').upsert(c.map(id=>lotRow[id])))}
    else for(const id of dl.upd){const {id:_,...r}=lotRow[id];E(await sb.from('lots').update(r).eq('id',id))}
    for(const c of chunks(dp.del))E(await sb.from('payments').delete().in('id',c));
    for(const c of chunks(dp.ins)){const r=E(await sb.from('payments').insert(c.map(id=>{const x=payRow[id];if(x.rn==null)delete x.rn;return x})).select('id,rn'));
      for(const row of r.data||[]){for(const l of S.lots){const p=(l.pays||[]).find(q=>q.id===row.id);if(p){p.rn=row.rn;break}}}}
    for(const c of chunks(dp.upd))E(await sb.from('payments').upsert(c.map(id=>payRow[id])));
    for(const c of chunks(dl.del))E(await sb.from('lots').delete().in('id',c));
    for(const c of chunks(dfr.ins.concat(dfr.upd)))E(await sb.from('free_polygons').upsert(c.map(id=>({id,pts:S.free.find(f=>f.id===id).pts}))));
    for(const c of chunks(dfr.del))E(await sb.from('free_polygons').delete().in('id',c));
    takeBase();setSave(PENDING?'Guardando…':'Guardado');
    if(dp.ins.length)renderAll();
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
  for(const t of ['lots','payments','free_polygons','settings','profiles'])CHAN.on('postgres_changes',{event:'*',schema:'public',table:t},()=>scheduleRefresh());
  CHAN.subscribe();
}
let ptrDown=false;

const setSave=t=>{$('#save').textContent=t};
const toast=t=>{const e=$('#toast');e.textContent=t;e.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>e.hidden=true,4200)};
function saveUI(){try{sessionStorage.setItem(UK,JSON.stringify({sel:isCand(sel)?null:sel,vb,tab,mode:RV?'view':(mode==='split'?'edit':mode),redraw:redrawId}))}catch(e){}}
const snap=()=>JSON.stringify({...S,img:null});
function pushHist(){hist.push(snap());if(hist.length>15)hist.shift()}
function commit(fn){pushHist();fn();renderAll();queueSync();return SYNCING||Promise.resolve()}
function undo(){if(RV||!hist.length||ROLE==='consulta')return;const p=migrate(JSON.parse(hist.pop()));p.img=S.img;S=p;if(sel&&!shape(sel))sel=null;selVert=null;dirty=false;renderAll();queueSync()}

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
  const r=calc(l),c=color(l);
  panel.innerHTML=`<div class="ph"><div><h2>Lote ${esc(l.num)}</h2><div class="st"><span class="dot" style="background:${c}"></span>${stText(l)}${l.mz?` · <span class="small">${esc(l.mz)}</span>`:''}${l.demo?' <span class="badge no">Ejemplo</span>':''}</div></div><button id="pclose" aria-label="Cerrar">✕</button></div>
  <form id="lf" autocomplete="off"><fieldset ${can('lots')?'':'disabled'} style="border:0;padding:0;margin:0;min-width:0;display:grid;gap:10px">
    <div class="g2">${F('Número de lote','num',l.num,'text','required')}${F('Bloque / polígono','mz',l.mz)}</div>
    <div class="g2">${F('Área (m²)','area',l.area,'number','step="any" min="0" inputmode="decimal"')}${F('Precio total ($)','price',l.price,'number','step="any" min="0" inputmode="decimal"')}</div>
    <p class="small" id="v2"></p>
    <label>Estado<select name="st">${Object.entries(ST).map(([k,v])=>`<option value="${k}"${l.st===k?' selected':''}>${v.t}</option>`).join('')}</select></label>
    <div data-for="res cont cuo">${F('Cliente','cli',l.cli)}<div class="g2" style="margin-top:10px">${F('DUI','dui',l.dui)}${F('Teléfono','tel',l.tel,'tel')}</div></div>
    <div data-for="res" class="g2">${F('Monto de reserva ($)','reserva',l.reserva,'number','step="any" min="0"')}${F('Fecha de reserva','rdate',l.rdate,'date')}</div>
    <div data-for="cont">${F('Fecha de venta','sdate',l.sdate,'date')}</div>
    <div data-for="cuo"><div class="g2">${F('Prima ($)','prima',l.prima,'number','step="any" min="0"')}${F('Plazo (meses)','n',l.n,'number','step="1" min="1"')}</div>
      <div class="g2" style="margin-top:10px">${F('Interés anual (%)','rate',l.rate||0,'number','step="any" min="0"')}${F('Fecha 1.ª cuota','start',l.start,'date')}</div>
      <div class="g2" style="margin-top:10px">${F('Fecha de pago de prima','pdate',l.pdate,'date')}</div>
      <div class="calc" id="cprev"></div></div>
    <label>Notas<textarea name="notes" rows="2">${esc(l.notes)}</textarea></label>
    ${can('lots')?'<div class="row"><button class="pri" type="submit">Guardar cambios</button><span class="small" id="dflag"></span></div>':''}
  </fieldset></form>
  ${l.st==='cuo'?`<section class="sect"><h3>Plan de pagos</h3>
    <div class="kp"><div>Cuota mensual<b>${money(r.cuota,1)}</b></div><div>Cuotas pagadas<b>${r.pc} de ${r.n}</b></div><div>Cobrado<b>${money(r.paid,1)}</b></div><div>Saldo pendiente<b>${money(r.due,1)}</b></div>${S.cfg.lateType!=='none'||r.recPaid||r.recExo?`<div>Recargos pendientes<b style="color:${r.recPend?LATE:'inherit'}">${money(r.recPend,1)}</b></div><div>Recargos cobrados<b>${money(r.recPaid,1)}</b></div>`:''}</div>
    <div class="flag ${r.late?'bad':'ok'}">${r.late?`En mora: ${r.atr} cuota${r.atr>1?'s':''} atrasada${r.atr>1?'s':''} (${money(r.atr*r.cuota,1)})`:(r.pc>=r.n&&r.n?'Pagado por completo':`Al día · próximo pago ${fd(r.next)}`)}</div>
    <div class="prog"><i style="width:${r.plan?Math.min(100,r.paid/r.plan*100):0}%"></i></div>
    ${can('pay')?`<form id="pf" class="g2"><label>Tipo<select name="t"><option value="cuota">Cuota</option>${S.cfg.lateType!=='none'||r.recPend?'<option value="recargo">Recargo por mora</option>':''}${can('del')&&r.recPend?'<option value="exo">Exoneración de recargo</option>':''}</select></label><label>Fecha<input type="date" name="d" value="${TODAY}" required></label><label>Monto ($)<input type="number" name="a" step="any" min="0" value="${r.cuota||''}" required></label><label>Nota o referencia<input name="note"></label><button class="pri" style="grid-column:1/-1">Registrar pago y emitir recibo</button></form>`:''}
    <ul class="plist">${(l.pays||[]).slice().sort((a,b)=>a.d<b.d?1:-1).map(p=>`<li><b>${money(p.a,1)}</b><span>${fd(p.d)} · ${TL[p.t]||'Cuota'}${p.rn?' · N.º '+rnum(p.rn):''}${p.note?' · '+esc(p.note):''}</span>${p.t!=='exo'?`<button data-r="${esc(p.id)}">Recibo</button>`:''}${can('del')?`<button data-p="${esc(p.id)}" aria-label="Eliminar pago">✕</button>`:''}</li>`).join('')||'<li class="small">Sin pagos registrados.</li>'}</ul>
    <div class="row"><button id="ecta">Estado de cuenta</button>${(+l.prima)?'<button id="rprima">Recibo de prima</button>':''}</div>
  </section>`:''}
  ${l.st==='res'&&(+l.reserva)?`<div class="row sect"><button id="rres">Recibo de reserva</button></div>`:''}
  ${l.st==='cont'&&(+l.price)?`<div class="row sect"><button id="rcont">Recibo de pago al contado</button></div>`:''}
  <section class="sect"><h3>Polígono en el plano</h3>${!can('plan')?`<p class="small">${hasPts(l)?'Ubicado en el plano.':'Este registro aún no tiene polígono en el plano.'}</p>`:hasPts(l)?shapeTools(l,true):`<p class="small">Este registro aún no tiene polígono.${S.free.length?' Puedes tocar un polígono sin vincular (punteado) y asignarle este número, o dibujarlo:':''}</p><div class="row"><button id="sdraw">Dibujar su polígono</button></div>`}</section>
  <div class="row sect"><button id="ver" ${hasPts(l)?'':'disabled'}>Centrar en plano</button>${can('del')?'<button id="del" class="dang">Eliminar lote</button>':''}</div>`;
  const f=$('#lf');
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
  const sd=$('#sdraw');if(sd)sd.onclick=()=>{if(!S.img){pick();return}tabTo('plano');setMode('draw');redrawId=l.id;renderTools();saveUI()};
  const on=(id,fn)=>{const b=$('#'+id);if(b)b.onclick=fn};
  on('ecta',()=>{ECL=l.id;tabTo('cobros');const e=$('#ecsec');if(e)e.scrollIntoView({block:'start'})});
  on('rprima',()=>openReceipt({lid:l.id,kind:'prima'}));on('rres',()=>openReceipt({lid:l.id,kind:'res'}));on('rcont',()=>openReceipt({lid:l.id,kind:'cont'}));
  panel.querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>openReceipt({lid:l.id,kind:'pay',pid:b.dataset.r}));
  const del=$('#del');if(del)del.onclick=()=>{if(del.dataset.c){const id=l.id;sel=null;dirty=false;commit(()=>{S.lots=S.lots.filter(x=>x.id!==id)});toast('Lote eliminado. Puedes deshacerlo.');return}del.dataset.c=1;del.textContent='¿Borrar registro y polígono? Toca otra vez';setTimeout(()=>{if(del.isConnected){del.textContent='Eliminar lote';delete del.dataset.c}},3500)};
  const pf=$('#pf');
  if(pf){
    pf.elements.t.onchange=()=>{const t=pf.elements.t.value;pf.elements.a.value=t==='cuota'?(r.cuota||''):(r.recPend||'')};
    pf.onsubmit=e=>{e.preventDefault();if(dirty)saveForm(true);const t=pf.elements.t.value,d=pf.elements.d.value,a=Math.round(+pf.elements.a.value*100)/100,note=pf.elements.note.value.trim();if(!d||!(a>0)){toast('Indica fecha y monto.');return}
      if(t==='exo'&&a>r.recPend+0.001){toast('La exoneración no puede ser mayor que el recargo pendiente.');return}
      const pid='p'+(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));
      const b=pf.querySelector('button');b.disabled=true;
      commit(()=>{const x=byId(l.id);x.pays=x.pays||[];x.pays.push({id:pid,d,a,note,t,by:ME||null})});
      syncNow().then(()=>{const x=byId(l.id),p=x&&(x.pays||[]).find(q=>q.id===pid);
        if(!p){return}
        if(t==='exo')toast('Exoneración registrada.');else if(p.rn)openReceipt({lid:l.id,kind:'pay',pid});else toast('Pago registrado; el recibo se numerará al recuperar la conexión.')})};
    panel.querySelectorAll('[data-p]').forEach(b=>b.onclick=()=>commit(()=>{const x=byId(l.id);x.pays=x.pays.filter(p=>p.id!==b.dataset.p)}))}
}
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
  for(const k of ['num','mz','st','cli','dui','tel','rdate','sdate','start','pdate','notes'])o[k]=(E[k]?E[k].value:'').trim();
  for(const k of ['area','price','reserva','prima','n','rate']){const v=E[k]?E[k].value:'';o[k]=v===''?'':+v}
  return o;
}
function saveForm(quiet){const f=$('#lf'),l=sel&&byId(sel);if(!f||!l)return;const o=readForm(f);if(!o.num){toast('El número de lote no puede quedar vacío.');return}dirty=false;const id=l.id;commit(()=>Object.assign(byId(id),o));if(!quiet)toast('Cambios guardados.')}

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
function tabTo(t){tab=t;$('#plano').hidden=t!=='plano';$('#lista').hidden=t!=='lista';$('#cobros').hidden=t!=='cobros';if(t==='cobros')renderCobros();document.querySelectorAll('.tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===t)));if(t==='plano'&&vb)setVB();saveUI()}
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
  w.innerHTML=`${esc(ME_PROFILE.name||ME_PROFILE.email)} · Rol: <b>${esc(ROLES[ROLE])}</b> · <a href="#" id="logout">Cerrar sesión</a>${APPV?` · versión ${esc(APPV)}`:''}`;
  $('#logout').onclick=e=>{e.preventDefault();logout()};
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
  <div class="row"><button class="pri">${signup?'Crear cuenta':'Entrar'}</button><button type="button" id="sw">${signup?'Ya tengo cuenta':'Crear una cuenta nueva'}</button></div></form>
  ${signup?'<p class="small">La primera cuenta del sistema queda como administrador. Las demás esperan a que un administrador las active y les asigne un rol.</p>':''}
  ${connConfig()&&!connConfig().fixed?'<p class="small" style="margin-top:18px"><a href="#" id="chg">Cambiar la base de datos</a></p>':''}`);
  $('#sw').onclick=()=>loginScreen('',!signup);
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
  try{await applyServer(await fetchAll())}catch(e){showGate(`<p class="flag bad">No se pudieron cargar los datos: ${esc(e.message||e)}</p><div class="row"><button class="pri" id="rt">Reintentar</button></div>`);$('#rt').onclick=afterLogin;return}
  LOADED=true;USER_READY=true;gate.hidden=true;
  if(!vb||!(vb.w>0)||vb.w>IW()*3)vb={x:0,y:0,w:IW(),h:IH()};
  renderAll();setVB();tabTo(tab);subscribe();setSave('Guardado');
}
let APPV='';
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
  const c=r.cuota;if(!c)return 'Abono';
  const ps=l.pays.map((x,i)=>({x,i})).filter(o=>isCuotaPay(o.x)).sort((a,b)=>a.x.d<b.x.d?-1:a.x.d>b.x.d?1:a.i-b.i);
  let before=0;for(const o of ps){if(o.x===p)break;before+=+o.x.a||0}
  const a1=before+(+p.a||0),k0=Math.floor(before/c+1e-6)+1,k1=Math.min(r.n,Math.floor(a1/c+1e-6));
  let t;
  if(k0>r.n)t='Abono adicional al plan de pagos';
  else if(k1>=k0){t=k1===k0?`Pago de la cuota ${k0} de ${r.n}`:`Pago de las cuotas ${k0} a ${k1} de ${r.n}`;if(k1<r.n&&a1/c-k1>0.005)t+=` y abono a la cuota ${k1+1}`}
  else t=`Abono a la cuota ${k0} de ${r.n}`;
  return {t,after:a1};
}
function rcData(ref){
  const l=byId(ref.lid);if(!l)return null;const r=calc(l);
  const o={l,lote:l.num,mz:l.mz,cli:l.cli,dui:l.dui,rn:null,d:'',a:0,saldo:null,note:'',by:null};
  const tail=`lote ${l.num}${l.mz?', bloque '+l.mz:''}, ${S.name}`;
  if(ref.kind==='pay'){const p=(l.pays||[]).find(x=>x.id===ref.pid);if(!p)return null;
    Object.assign(o,{rn:p.rn,d:p.d,a:+p.a,note:p.note,by:p.by});
    if(p.t==='recargo')o.concepto='Recargo por mora del '+tail;
    else{const q=cuotaConcept(l,p,r);o.concepto=(q.t||q)+' del '+tail;if(q.after!=null)o.saldo=Math.max(0,r.plan-(+l.prima||0)-q.after)}
  }else if(ref.kind==='prima'){Object.assign(o,{rn:l.prn,d:l.pdate||'',a:+l.prima,concepto:'Prima del '+tail,saldo:Math.max(0,r.plan-(+l.prima||0))})}
  else if(ref.kind==='res'){Object.assign(o,{rn:l.rrn,d:l.rdate||'',a:+l.reserva,concepto:'Reserva del '+tail})}
  else{Object.assign(o,{rn:l.crn,d:l.sdate||'',a:+l.price,concepto:'Pago al contado del '+tail,saldo:0})}
  return o;
}
const RNKEY={prima:'prn',res:'rrn',cont:'crn'};
let RREF=null;
async function openReceipt(ref,silent){
  if(ref.kind!=='pay'&&!silent){const l=byId(ref.lid),k=RNKEY[ref.kind];if(l&&!l[k]&&can('pay')){
    const {data,error}=await sb.rpc('next_receipt');if(error){toast('No se pudo numerar el recibo: '+error.message)}else{commit(()=>{byId(ref.lid)[k]=data});await syncNow()}}}
  const o=rcData(ref);if(!o)return;RREF=ref;
  const C=S.cfg;
  $('#mbody').innerHTML=`<div class="rcpt" id="rcpt">
    <div class="rh"><div><h2>${esc(C.empresa||S.name)}</h2><div style="font-size:13px;color:#555">${esc([C.dir,C.tel].filter(Boolean).join(' · '))}</div></div><div class="rn">Recibo de pago<b>N.º ${o.rn?rnum(o.rn):'sin número'}</b>Fecha: ${o.d?fd(o.d):'sin fecha'}</div></div>
    <div style="color:#555">Recibí de</div><div style="font-weight:600;font-size:18px">${esc(o.cli||'Cliente sin nombre')}</div>${o.dui?`<div style="font-size:14px">DUI ${esc(o.dui)}</div>`:''}
    <div class="amt">${m2(o.a)}</div><div style="font-size:13px;color:#555">${letras(o.a)}</div>
    <dl><dt>En concepto de</dt><dd>${esc(o.concepto)}</dd>${o.saldo!=null?`<dt>Saldo pendiente</dt><dd>${m2(o.saldo)}</dd>`:''}${o.note?`<dt>Nota</dt><dd>${esc(o.note)}</dd>`:''}${o.by?`<dt>Registrado por</dt><dd data-by="${esc(o.by)}">…</dd>`:''}</dl>
    <div class="sig"><div>Recibido por</div><div>Firma del cliente</div></div>
    <p class="fine">Comprobante interno de pago. No sustituye la factura ni el documento tributario electrónico.</p>
  </div>
  ${!o.d?'<p class="flag warn">Este recibo no tiene fecha: complétala en el registro del lote.</p>':''}
  <div class="row"><button class="pri" id="rpdf">Descargar PDF</button><button id="rcopy">Copiar texto</button><button id="rclose">Cerrar</button></div>`;
  $('#modal').hidden=false;fillNames($('#mbody'));
  $('#rclose').onclick=closeModal;
  $('#rcopy').onclick=async()=>{const t=[C.empresa||S.name,'RECIBO DE PAGO N.º '+(o.rn?rnum(o.rn):'sin número'),'Fecha: '+fdr(o.d),'Recibí de: '+(o.cli||'')+(o.dui?' (DUI '+o.dui+')':''),'Cantidad: '+m2(o.a)+' ('+letras(o.a)+')','Concepto: '+o.concepto,o.saldo!=null?'Saldo pendiente: '+m2(o.saldo):'',o.note?'Nota: '+o.note:''].filter(Boolean).join('\n');
    try{await navigator.clipboard.writeText(t);toast('Texto del recibo copiado.')}catch(e){toast('No se pudo copiar.')}};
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
  const doc=new J({unit:'pt',format:[396,612],orientation:'landscape'}),W=612,M=36,C=S.cfg;let y=M+10;
  doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text(doc.splitTextToSize(C.empresa||S.name,330)[0],M,y);
  doc.setFontSize(13);doc.text('RECIBO DE PAGO',W-M,y,{align:'right'});y+=16;
  doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(doc.splitTextToSize([C.dir,C.tel].filter(Boolean).join(' · '),330)[0]||'',M,y);
  doc.setFont('helvetica','bold');doc.setFontSize(12);doc.text('N.º '+(o.rn?rnum(o.rn):'sin número'),W-M,y,{align:'right'});y+=14;
  doc.setFont('helvetica','normal');doc.setFontSize(10);doc.text('Fecha: '+(fdr(o.d)||'sin fecha'),W-M,y,{align:'right'});y+=8;
  doc.setLineWidth(1.2);doc.line(M,y,W-M,y);y+=24;
  const row=(lab,val,opt)=>{doc.setFont('helvetica','normal');doc.setFontSize(9.5);doc.setTextColor(90);doc.text(lab,M,y);doc.setTextColor(0);
    doc.setFont('helvetica',opt&&opt.b?'bold':'normal');doc.setFontSize(opt&&opt.s||11);const L=doc.splitTextToSize(String(val),W-2*M-110);doc.text(L,M+110,y);y+=L.length*((opt&&opt.s||11)+3)+6};
  row('Recibí de',(o.cli||'Cliente sin nombre')+(o.dui?'   ·   DUI '+o.dui:''),{b:true});
  row('La cantidad de',m2(o.a),{b:true,s:17});
  row('En letras',letras(o.a),{s:9.5});
  row('En concepto de',o.concepto);
  if(o.saldo!=null)row('Saldo pendiente',m2(o.saldo));
  if(o.note)row('Nota',o.note);
  if(byName)row('Registrado por',byName);
  const sy=Math.max(y+30,322);doc.setLineWidth(.8);doc.line(M,sy,M+220,sy);doc.line(W-M-220,sy,W-M,sy);
  doc.setFontSize(9);doc.setTextColor(90);doc.text('Recibido por',M,sy+12);doc.text('Firma del cliente',W-M-220,sy+12);
  doc.setFontSize(7.5);doc.text('Comprobante interno de pago. No sustituye la factura ni el documento tributario electrónico.',M,384);
  const ok=await saveFile(fname(`Recibo ${rnum(o.rn)||'sin numero'} Lote ${o.lote}`)+'.pdf',new Blob([doc.output('arraybuffer')]),'el recibo',true);
  if(ok)toast('Recibo descargado.');
}

/* ---------- cobros ---------- */
let RM=TODAY.slice(0,7),ECL=null;
function movements(){
  const out=[];
  for(const l of S.lots){
    for(const p of l.pays||[])out.push({d:p.d,rn:p.rn,l,t:p.t||'cuota',a:+p.a||0,by:p.by,note:p.note||'',ref:{lid:l.id,kind:'pay',pid:p.id}});
    if(l.st==='cuo'&&+l.prima&&l.pdate)out.push({d:l.pdate,rn:l.prn,l,t:'prima',a:+l.prima,ref:{lid:l.id,kind:'prima'}});
    if(l.st==='res'&&+l.reserva&&l.rdate)out.push({d:l.rdate,rn:l.rrn,l,t:'reserva',a:+l.reserva,ref:{lid:l.id,kind:'res'}});
    if(l.st==='cont'&&+l.price&&l.sdate)out.push({d:l.sdate,rn:l.crn,l,t:'contado',a:+l.price,ref:{lid:l.id,kind:'cont'}});
  }
  return out;
}
const mname=ym=>{const [y,m]=ym.split('-').map(Number);const t=new Date(y,m-1,1).toLocaleDateString('es',{month:'long',year:'numeric'});return t.charAt(0).toUpperCase()+t.slice(1)};
function renderCobros(){
  const box=$('#cobody');if(!box||tab!=='cobros')return;
  const mv=movements().filter(m=>m.d&&m.d.slice(0,7)===RM).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:(a.rn||0)-(b.rn||0));
  const cob=mv.filter(m=>m.t!=='exo').reduce((a,m)=>a+m.a,0),recC=mv.filter(m=>m.t==='recargo').reduce((a,m)=>a+m.a,0);
  let exp=0,expN=0,cov=0,por=0,recP=0;const mora=[];
  const fin=S.lots.filter(l=>l.st==='cuo');
  for(const l of fin){const r=calc(l);por+=r.due;recP+=r.recPend||0;
    for(const x of r.sch||[])if(x.due.slice(0,7)===RM){exp+=x.amt;expN++;if(x.paid)cov++}
    if(r.late||(r.recPend||0)>0)mora.push({l,r})}
  mora.sort((a,b)=>(b.r.atr-a.r.atr)||((a.r.oldest||'9')<(b.r.oldest||'9')?-1:1));
  const atrTot=mora.reduce((a,o)=>a+o.r.atr*o.r.cuota,0);
  const pol=S.cfg.lateType!=='none';
  if(ECL&&!byId(ECL))ECL=null;if(!ECL&&fin.length)ECL=(mora[0]||{l:fin[0]}).l.id;
  const ecl=ECL&&byId(ECL),er=ecl&&calc(ecl);
  box.innerHTML=`<div class="cohead"><h2>Cobros de ${esc(mname(RM))}</h2><div class="row"><label>Mes<input type="month" id="rmon" value="${RM}"></label><button id="rcsv">Descargar movimientos (CSV)</button></div></div>
  <div class="kpis">
    <div><small>Cobrado en el mes</small><span class="num">${money(cob,1)}</span><small>${mv.filter(m=>m.t!=='exo').length} movimientos</small></div>
    <div><small>Cuotas que vencen en el mes</small><span class="num">${money(exp,1)}</span><small>${cov} de ${expN} ya cubiertas</small></div>
    ${pol||recC?`<div><small>Recargos cobrados en el mes</small><span class="num">${money(recC,1)}</span></div>`:''}
    <div class="${mora.length?'bad':''}"><small>Clientes en mora hoy</small><span class="num">${mora.length}</span><small>${money(atrTot,1)} en cuotas atrasadas</small></div>
    <div><small>Saldo total por cobrar</small><span class="num">${money(por,1)}</span></div>
    ${pol?`<div class="${recP?'bad':''}"><small>Recargos pendientes</small><span class="num">${money(recP,1)}</span></div>`:''}
  </div>
  ${!pol?`<p class="calc">No hay una regla de recargos por mora configurada. ${can('cfg')?'Defínela en “Configuración”, abajo.':'Un administrador puede definirla en “Configuración”.'}</p>`:''}
  <h3>Clientes en mora</h3>
  ${mora.length?`<div class="scroll"><table class="stack"><thead><tr><th>Lote</th><th>Cliente</th><th>Teléfono</th><th class="r">Cuotas atrasadas</th><th class="r">Monto atrasado</th>${pol?'<th class="r">Recargo pendiente</th>':''}<th>Atrasado desde</th></tr></thead><tbody>${mora.map(o=>`<tr data-ec="${esc(o.l.id)}"><td><b>${esc(o.l.num)}</b>${o.l.mz?' · '+esc(o.l.mz):''}</td><td>${esc(o.l.cli)}</td><td>${esc(o.l.tel)}</td><td class="r">${o.r.atr}</td><td class="r">${money(o.r.atr*o.r.cuota,1)}</td>${pol?`<td class="r">${money(o.r.recPend,1)}</td>`:''}<td>${o.r.oldest?fd(o.r.oldest):''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="small">Nadie tiene cuotas atrasadas hoy.</p>'}
  <h3>Movimientos de ${esc(mname(RM).toLowerCase())}</h3>
  ${mv.length?`<div class="scroll"><table class="stack"><thead><tr><th>Fecha</th><th>Recibo</th><th>Lote</th><th>Cliente</th><th>Tipo</th><th class="r">Monto</th><th>Registrado por</th><th></th></tr></thead><tbody>${mv.map((m,i)=>`<tr><td>${fd(m.d)}</td><td>${m.rn?rnum(m.rn):''}</td><td><b>${esc(m.l.num)}</b></td><td>${esc(m.l.cli)}</td><td>${TL[m.t]||m.t}</td><td class="r">${money(m.a,1)}</td><td>${m.by?`<span data-by="${esc(m.by)}">…</span>`:''}</td><td>${m.t!=='exo'?`<button data-mv="${i}">Recibo</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="small">No hay movimientos registrados en este mes.</p>'}
  <h3 id="ecsec">Estado de cuenta</h3>
  ${fin.length?`<div class="row" style="margin-bottom:12px"><label style="flex:1 1 240px">Lote en cuotas<select id="ecsel">${fin.slice().sort((a,b)=>String(a.num).localeCompare(String(b.num),'es',{numeric:true})).map(l=>`<option value="${esc(l.id)}"${l.id===ECL?' selected':''}>${esc(l.num)}${l.mz?' · '+esc(l.mz):''}${l.cli?' · '+esc(l.cli):''}</option>`).join('')}</select></label><button id="ecpdf" class="pri" style="align-self:end">Descargar estado de cuenta (PDF)</button></div>
  ${er?`<div class="kpis"><div><small>Cliente</small><span class="num" style="font-size:20px">${esc(ecl.cli||'Sin nombre')}</span></div><div><small>Pagado (incluye prima)</small><span class="num">${money(er.paid,1)}</span></div><div><small>Saldo</small><span class="num">${money(er.due,1)}</span></div><div class="${er.late?'bad':''}"><small>Cuotas</small><span class="num">${er.pc} / ${er.n}</span><small>${er.atr?er.atr+' atrasadas':'al día'}</small></div>${pol||er.recGen?`<div class="${er.recPend?'bad':''}"><small>Recargos pendientes</small><span class="num">${money(er.recPend,1)}</span></div>`:''}</div>
  ${er.sch.length?`<div class="scroll" style="max-height:420px;overflow:auto"><table><thead><tr><th>N.º</th><th>Vence</th><th class="r">Cuota</th><th>Cubierta el</th><th class="r">Días de atraso</th>${pol||er.recGen?'<th class="r">Recargo</th>':''}</tr></thead><tbody>${er.sch.map(x=>`<tr style="cursor:default${!x.paid&&x.due<TODAY?';color:'+LATE:''}"><td>${x.k}</td><td>${fd(x.due)}</td><td class="r">${money(x.amt,1)}</td><td>${x.paid?fd(x.paid):(x.due<TODAY?'Pendiente (vencida)':'Pendiente')}</td><td class="r">${x.late||''}</td>${pol||er.recGen?`<td class="r">${x.rec?money(x.rec,1):''}</td>`:''}</tr>`).join('')}</tbody></table></div>`:'<p class="small">Faltan el plazo, el precio o la fecha de la primera cuota para armar el calendario.</p>'}`:''}`:'<p class="small">No hay lotes vendidos en cuotas.</p>'}`;
  $('#rmon').onchange=e=>{if(e.target.value){RM=e.target.value;renderCobros()}};
  $('#rcsv').onclick=()=>{const H=['Fecha','Recibo','Lote','Bloque','Cliente','DUI','Tipo','Monto','Nota'];
    const R=mv.map(m=>[m.d,m.rn?rnum(m.rn):'',m.l.num,m.l.mz,m.l.cli,m.l.dui,TL[m.t]||m.t,(+m.a).toFixed(2),m.note]);
    const csv='﻿'+[H,...R].map(r=>r.map(v=>{v=String(v??'');return /[",\n;]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}).join(',')).join('\r\n');
    saveFile(fname('Cobros '+RM+' '+S.name)+'.csv',csv,'el reporte').then(ok=>{if(ok)toast('Reporte descargado.')})};
  box.querySelectorAll('[data-mv]').forEach(b=>b.onclick=()=>openReceipt(mv[+b.dataset.mv].ref));
  box.querySelectorAll('tr[data-ec]').forEach(tr=>tr.onclick=()=>{ECL=tr.dataset.ec;renderCobros();$('#ecsec').scrollIntoView({block:'start'})});
  const es=$('#ecsel');if(es)es.onchange=()=>{ECL=es.value;renderCobros()};
  const ep=$('#ecpdf');if(ep)ep.onclick=()=>{const l=byId(ECL);if(l)pdfStatement(l)};
  fillNames(box);
}
async function pdfStatement(l){
  let J;try{J=await jsPDFc()}catch(e){toast('No se pudo cargar el generador de PDF.');return}
  const r=calc(l),C=S.cfg,pol=C.lateType!=='none'||r.recGen>0;
  const doc=new J({unit:'pt',format:'letter'}),W=612,H=792,M=40;let y=M+6;
  const head=()=>{doc.setFont('helvetica','bold');doc.setFontSize(14);doc.text(doc.splitTextToSize(C.empresa||S.name,340)[0],M,y);doc.setFontSize(12);doc.text('ESTADO DE CUENTA',W-M,y,{align:'right'});y+=14;
    doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(doc.splitTextToSize([C.dir,C.tel].filter(Boolean).join(' · '),340)[0]||'',M,y);doc.text('Fecha de corte: '+fdr(TODAY),W-M,y,{align:'right'});y+=8;doc.setLineWidth(1);doc.line(M,y,W-M,y);y+=18};
  head();
  const kv=(pairs)=>{doc.setFontSize(9.5);const cw=(W-2*M)/2;pairs.forEach((p,i)=>{const x=M+(i%2)*cw;doc.setTextColor(90);doc.text(p[0],x,y);doc.setTextColor(0);doc.setFont('helvetica','bold');doc.text(doc.splitTextToSize(String(p[1]||'—'),cw-100)[0],x+95,y);doc.setFont('helvetica','normal');if(i%2)y+=15});if(pairs.length%2)y+=15;y+=6};
  kv([['Cliente',l.cli],['DUI',l.dui],['Lote',l.num+(l.mz?' · '+l.mz:'')],['Teléfono',l.tel],['Proyecto',S.name],['Precio',m2(l.price)],['Prima',m2(l.prima)+(l.pdate?' ('+fdr(l.pdate)+')':'')],['Plazo',r.n+' meses'],['Interés anual',(+l.rate||0)+' %'],['Cuota mensual',m2(r.cuota)],['Primera cuota',fdr(l.start)],['Total del plan',m2(r.plan)]]);
  doc.setLineWidth(.5);doc.line(M,y-4,W-M,y-4);y+=10;
  kv([['Total pagado',m2(r.paid)],['Saldo',m2(r.due)],['Cuotas cubiertas',r.pc+' de '+r.n],['Cuotas atrasadas',String(r.atr)]].concat(pol?[['Recargos generados',m2(r.recGen)],['Recargos pendientes',m2(r.recPend)]]:[]));
  y+=6;
  const cols=pol?[['N.º',M,'l'],['Vence',M+40,'l'],['Cuota',M+170,'r'],['Cubierta el',M+200,'l'],['Días atraso',M+380,'r'],['Recargo',W-M,'r']]:[['N.º',M,'l'],['Vence',M+50,'l'],['Cuota',M+220,'r'],['Cubierta el',M+260,'l'],['Días atraso',W-M,'r']];
  const th=()=>{doc.setFont('helvetica','bold');doc.setFontSize(9);cols.forEach(c=>doc.text(c[0],c[1],y,{align:c[2]==='r'?'right':'left'}));y+=4;doc.line(M,y,W-M,y);y+=12;doc.setFont('helvetica','normal')};
  doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text('Calendario de cuotas',M,y);y+=16;th();
  for(const x of r.sch){if(y>H-50){doc.addPage();y=M+6;head();th()}
    const v=[String(x.k),fdr(x.due),m2(x.amt),x.paid?fdr(x.paid):(x.due<TODAY?'Pendiente (vencida)':'Pendiente'),x.late?String(x.late):''].concat(pol?[x.rec?m2(x.rec):'']:[]);
    if(!x.paid&&x.due<TODAY)doc.setTextColor(200,40,40);cols.forEach((c,i)=>doc.text(v[i],c[1],y,{align:c[2]==='r'?'right':'left'}));doc.setTextColor(0);y+=13}
  y+=10;if(y>H-80){doc.addPage();y=M+6;head()}
  doc.setFont('helvetica','bold');doc.setFontSize(11);doc.text('Pagos registrados',M,y);y+=16;
  const pc=[['Fecha',M,'l'],['Recibo',M+80,'l'],['Tipo',M+150,'l'],['Monto',M+300,'r'],['Nota',M+320,'l']];
  const ph=()=>{doc.setFont('helvetica','bold');doc.setFontSize(9);pc.forEach(c=>doc.text(c[0],c[1],y,{align:c[2]==='r'?'right':'left'}));y+=4;doc.line(M,y,W-M,y);y+=12;doc.setFont('helvetica','normal')};ph();
  const ps=(l.pays||[]).slice().sort((a,b)=>a.d<b.d?-1:1);
  if(+l.prima&&l.pdate)ps.unshift({d:l.pdate,rn:l.prn,t:'prima',a:+l.prima,note:''});
  if(!ps.length){doc.text('Sin pagos registrados.',M,y);y+=13}
  for(const p of ps){if(y>H-50){doc.addPage();y=M+6;head();ph()}
    [fdr(p.d),p.rn?rnum(p.rn):'',TL[p.t]||'Cuota',m2(p.a),doc.splitTextToSize(p.note||'',W-M-(M+320))[0]||''].forEach((v,i)=>doc.text(v,pc[i][1],y,{align:pc[i][2]==='r'?'right':'left'}));y+=13}
  const np=doc.getNumberOfPages();for(let i=1;i<=np;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(120);doc.text(`Página ${i} de ${np}`,W-M,H-20,{align:'right'});doc.setTextColor(0)}
  const ok=await saveFile(fname(`Estado de cuenta Lote ${l.num} ${TODAY}`)+'.pdf',new Blob([doc.output('arraybuffer')]),'el estado de cuenta',true);
  if(ok)toast('Estado de cuenta descargado.');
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
    <div class="row"><button class="pri">Guardar configuración</button></div></form>`;
  h+=`<h3>Usuarios y permisos</h3><p class="small"><b>Administrador:</b> todo, incluido el plano, la configuración y borrar. <b>Cobros y ventas:</b> estado de los lotes, clientes, pagos y recibos. <b>Consulta:</b> solo ver, revisar reportes y descargar recibos. Cada persona crea su cuenta desde la pantalla de entrada; aquí la activas y le das un rol. La base de datos hace cumplir estos permisos.</p>`;
  if(adm){const ps=Object.values(PROFILES).sort((a,b)=>(a.active-b.active)||String(a.name||a.email).localeCompare(String(b.name||b.email)));
    h+=`<ul class="ulist" id="ul">${ps.map(p=>`<li data-u="${esc(p.id)}"><span><b>${esc(p.name||'Sin nombre')}</b><br><span class="small">${esc(p.email||'')}${p.active?'':' · <b style="color:var(--late)">pendiente de activar</b>'}</span></span><select data-ur ${p.id===ME?'disabled':''}>${ro}</select><label class="chk"><input type="checkbox" data-ua ${p.active?'checked':''} ${p.id===ME?'disabled':''}> Activa</label></li>`).join('')}</ul>`}
  b.innerHTML=h;
  const cf=$('#cf');
  if(cf){const sync=()=>{const v=cf.elements.lateType.value;cf.querySelectorAll('[data-lt]').forEach(e=>e.hidden=!e.dataset.lt.split(' ').includes(v))};sync();cf.elements.lateType.onchange=sync;
    cf.onsubmit=e=>{e.preventDefault();const E=cf.elements;const o={empresa:E.empresa.value.trim(),tel:E.tel.value.trim(),dir:E.dir.value.trim(),lateType:E.lateType.value,lateAmt:+E.lateAmt.value||0,latePct:+E.latePct.value||0,grace:Math.max(0,Math.round(+E.grace.value||0))};
      if(o.lateType==='fijo'&&!o.lateAmt||((o.lateType==='pct'||o.lateType==='mes')&&!o.latePct)){toast('Indica el monto o el porcentaje del recargo.');return}
      commit(()=>{Object.assign(S.cfg,o)});toast('Configuración guardada.')}}
  b.querySelectorAll('#ul li[data-u]').forEach(li=>{const id=li.dataset.u,s=li.querySelector('select'),a=li.querySelector('[data-ua]');s.value=PROFILES[id].role;
    const save=async(patch)=>{const {error}=await sb.from('profiles').update(patch).eq('id',id);if(error){toast('No se pudo cambiar: '+error.message)}else{Object.assign(PROFILES[id],patch);toast('Usuario actualizado.');renderCfg()}};
    s.onchange=()=>save({role:s.value});a.onchange=()=>save({active:a.checked})});
}

/* ---------- datos de ejemplo ---------- */
const dx=$('#demox');dx.onclick=()=>{
  if(!can('cfg'))return;
  if(!dx.dataset.c){dx.dataset.c=1;dx.textContent='¿Quitar todos los lotes de ejemplo? Toca otra vez';setTimeout(()=>{if(dx.isConnected){dx.textContent='Quitar datos de ejemplo';delete dx.dataset.c}},4000);return}
  delete dx.dataset.c;dx.textContent='Quitar datos de ejemplo';sel=null;
  commit(()=>{
    for(const l of S.lots)if(l.demo&&hasPts(l))S.free.push({id:(l.fid&&!S.free.some(f=>f.id===l.fid))?l.fid:newFid(),pts:l.pts});
    S.lots=S.lots.filter(l=>!l.demo);
    let mx=0;for(const l of S.lots){for(const p of l.pays||[])mx=Math.max(mx,+p.rn||0);mx=Math.max(mx,+l.prn||0,+l.rrn||0,+l.crn||0)}S.rseq=mx;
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
  renderWho();renderCobros();renderCfg();
  $('#pname').value=S.name||'Mi proyecto';
  drawMap();renderPanel();renderStats();renderList();renderTools();drawDraft();
}
if(redrawId&&!byId(redrawId))redrawId=null;
start();
}
