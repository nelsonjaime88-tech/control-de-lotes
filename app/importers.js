/* Lectura de planos vectoriales: SVG, PDF vectorial y DXF.
   Cada lector devuelve segmentos [x1,y1,x2,y2,capa] en un sistema con "y" hacia abajo,
   más la lista de capas y el rectángulo que ocupa el dibujo. No usa dependencias externas
   (el PDF se lee con pdf.js, que el programa ya incluía). */
(function(G){
const CURVE_STEPS=32,ARC_STEP_DEG=2; /* curvas finas: así las líneas que terminan sobre un arco lo tocan */

/* ---------- matrices 2D [a,b,c,d,e,f] ---------- */
const I=[1,0,0,1,0,0];
const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1],m[1]*n[0]+m[3]*n[1],m[0]*n[2]+m[2]*n[3],m[1]*n[2]+m[3]*n[3],m[0]*n[4]+m[2]*n[5]+m[4],m[1]*n[4]+m[3]*n[5]+m[5]];
const ap=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];

/* ---------- curvas a puntos ---------- */
function cubic(p0,p1,p2,p3,n){const o=[];for(let i=1;i<=n;i++){const t=i/n,u=1-t;o.push([u*u*u*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t*t*t*p3[0],u*u*u*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t*t*t*p3[1]])}return o}
function quad(p0,p1,p2,n){const o=[];for(let i=1;i<=n;i++){const t=i/n,u=1-t;o.push([u*u*p0[0]+2*u*t*p1[0]+t*t*p2[0],u*u*p0[1]+2*u*t*p1[1]+t*t*p2[1]])}return o}
function svgArc(p0,rx,ry,phi,fa,fs,p1){
  /* conversión de arco elíptico SVG (extremos) a puntos */
  if(!rx||!ry)return [p1];rx=Math.abs(rx);ry=Math.abs(ry);const f=phi*Math.PI/180,c=Math.cos(f),s=Math.sin(f);
  const dx=(p0[0]-p1[0])/2,dy=(p0[1]-p1[1])/2,x1=c*dx+s*dy,y1=-s*dx+c*dy;
  let L=x1*x1/(rx*rx)+y1*y1/(ry*ry);if(L>1){rx*=Math.sqrt(L);ry*=Math.sqrt(L)}
  const num=rx*rx*ry*ry-rx*rx*y1*y1-ry*ry*x1*x1,den=rx*rx*y1*y1+ry*ry*x1*x1;let k=Math.sqrt(Math.max(0,num/den));if(fa===fs)k=-k;
  const cx1=k*rx*y1/ry,cy1=-k*ry*x1/rx,cx=c*cx1-s*cy1+(p0[0]+p1[0])/2,cy=s*cx1+c*cy1+(p0[1]+p1[1])/2;
  const ang=(ux,uy,vx,vy)=>{const a=Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy);return a};
  const t1=ang(1,0,(x1-cx1)/rx,(y1-cy1)/ry);let dt=ang((x1-cx1)/rx,(y1-cy1)/ry,(-x1-cx1)/rx,(-y1-cy1)/ry);
  if(!fs&&dt>0)dt-=2*Math.PI;if(fs&&dt<0)dt+=2*Math.PI;
  const n=Math.max(4,Math.ceil(Math.abs(dt)/(ARC_STEP_DEG*Math.PI/180))),o=[];
  for(let i=1;i<=n;i++){const t=t1+dt*i/n;o.push([cx+rx*Math.cos(t)*c-ry*Math.sin(t)*s,cy+rx*Math.cos(t)*s+ry*Math.sin(t)*c])}
  o[o.length-1]=p1.slice();return o;
}
function arcPts(cx,cy,r,a0,a1,ccw){
  /* arco circular (ángulos en grados, sentido antihorario si ccw) */
  let d=a1-a0;if(ccw){while(d<=0)d+=360}else{while(d>=0)d-=360}
  const n=Math.max(4,Math.ceil(Math.abs(d)/ARC_STEP_DEG)),o=[];
  for(let i=0;i<=n;i++){const t=(a0+d*i/n)*Math.PI/180;o.push([cx+r*Math.cos(t),cy+r*Math.sin(t)])}return o;
}

/* ---------- SVG ---------- */
function parseTransform(t){
  let m=I.slice();if(!t)return m;
  const re=/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;let r;
  while((r=re.exec(t))){const a=r[2].split(/[\s,]+/).filter(Boolean).map(Number);let n=I;
    if(r[1]==='matrix')n=a.slice(0,6);
    else if(r[1]==='translate')n=[1,0,0,1,a[0]||0,a[1]||0];
    else if(r[1]==='scale')n=[a[0],0,0,a.length>1?a[1]:a[0],0,0];
    else if(r[1]==='rotate'){const f=(a[0]||0)*Math.PI/180,c=Math.cos(f),s=Math.sin(f);n=[c,s,-s,c,0,0];if(a.length>2)n=mul(mul([1,0,0,1,a[1],a[2]],n),[1,0,0,1,-a[1],-a[2]])}
    else if(r[1]==='skewX')n=[1,0,Math.tan(a[0]*Math.PI/180),1,0,0];
    else if(r[1]==='skewY')n=[1,Math.tan(a[0]*Math.PI/180),0,1,0,0];
    m=mul(m,n)}
  return m;
}
function pathPolys(d){
  /* devuelve una lista de polilíneas [[x,y],...] en coordenadas locales */
  const tok=d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g)||[];
  const out=[];let cur=null,i=0,cmd='',x=0,y=0,sx=0,sy=0,lc=null,lq=null;
  const num=()=>parseFloat(tok[i++]);const isNum=()=>i<tok.length&&!/^[A-Za-z]$/.test(tok[i]);
  const push=p=>{cur.push(p);x=p[0];y=p[1]};
  while(i<tok.length){
    if(/^[A-Za-z]$/.test(tok[i]))cmd=tok[i++];else if(!cmd)break;
    const rel=cmd===cmd.toLowerCase(),C=cmd.toUpperCase();
    if(C==='Z'){if(cur&&cur.length){cur.push([sx,sy]);x=sx;y=sy}cur=null;lc=lq=null;continue}
    if(C==='M'){const p=[num()+(rel?x:0),num()+(rel?y:0)];cur=[p];out.push(cur);x=sx=p[0];y=sy=p[1];cmd=rel?'l':'L';lc=lq=null;continue}
    if(!cur){cur=[[x,y]];out.push(cur)}
    if(C==='L'){push([num()+(rel?x:0),num()+(rel?y:0)]);lc=lq=null}
    else if(C==='H'){push([num()+(rel?x:0),y]);lc=lq=null}
    else if(C==='V'){push([x,num()+(rel?y:0)]);lc=lq=null}
    else if(C==='C'){const p0=[x,y],p1=[num()+(rel?x:0),num()+(rel?y:0)],p2=[num()+(rel?x:0),num()+(rel?y:0)],p3=[num()+(rel?x:0),num()+(rel?y:0)];cubic(p0,p1,p2,p3,CURVE_STEPS).forEach(push);lc=p2;lq=null}
    else if(C==='S'){const p0=[x,y],p1=lc?[2*x-lc[0],2*y-lc[1]]:[x,y],p2=[num()+(rel?x:0),num()+(rel?y:0)],p3=[num()+(rel?x:0),num()+(rel?y:0)];cubic(p0,p1,p2,p3,CURVE_STEPS).forEach(push);lc=p2;lq=null}
    else if(C==='Q'){const p0=[x,y],p1=[num()+(rel?x:0),num()+(rel?y:0)],p2=[num()+(rel?x:0),num()+(rel?y:0)];quad(p0,p1,p2,CURVE_STEPS).forEach(push);lq=p1;lc=null}
    else if(C==='T'){const p0=[x,y],p1=lq?[2*x-lq[0],2*y-lq[1]]:[x,y],p2=[num()+(rel?x:0),num()+(rel?y:0)];quad(p0,p1,p2,CURVE_STEPS).forEach(push);lq=p1;lc=null}
    else if(C==='A'){const rx=num(),ry=num(),ph=num(),fa=num(),fs=num(),p=[num()+(rel?x:0),num()+(rel?y:0)];svgArc([x,y],rx,ry,ph,!!fa,!!fs,p).forEach(push);lc=lq=null}
    else{i++}
    if(isNaN(x)||isNaN(y))break;
  }
  return out.filter(p=>p.length>1);
}
const SKIP={text:1,tspan:1,textPath:1,defs:1,clipPath:1,mask:1,symbol:1,marker:1,pattern:1,linearGradient:1,radialGradient:1,style:1,script:1,title:1,desc:1,metadata:1,image:1,foreignObject:1};
function svgSegments(text,DP){
  const P=DP||G.DOMParser;const doc=new P().parseFromString(text,'image/svg+xml');const root=doc.documentElement;
  if(!root||(root.localName||root.nodeName)!=='svg')throw new Error('El archivo no es un SVG válido.');
  const vb=(root.getAttribute('viewBox')||'').split(/[\s,]+/).map(Number);
  const W=parseFloat(root.getAttribute('width'))||vb[2]||1000,H=parseFloat(root.getAttribute('height'))||vb[3]||1000;
  const view=vb.length===4&&vb[2]>0?vb:[0,0,W,H];
  const segs=[],layers=[],lmap=new Map();let closedShapes=0,images=0;
  const lay=k=>{if(!lmap.has(k)){lmap.set(k,layers.length);layers.push({name:k,count:0})}const i=lmap.get(k);layers[i].count++;return i};
  const styleOf=(el,name)=>{const st=el.getAttribute&&el.getAttribute('style');if(st){const m=new RegExp('(?:^|;)\\s*'+name+'\\s*:\\s*([^;]+)').exec(st);if(m)return m[1].trim()}return el.getAttribute&&el.getAttribute(name)};
  function walk(el,m,stroke,group){
    const tag=el.localName||el.nodeName;if(!tag||el.nodeType!==1)return;
    if(SKIP[tag]){if(tag==='image')images++;return}
    if(styleOf(el,'display')==='none'||styleOf(el,'visibility')==='hidden')return;
    const t=el.getAttribute('transform');if(t)m=mul(m,parseTransform(t));
    const s=styleOf(el,'stroke');if(s&&s!=='inherit')stroke=s;
    if(tag==='g'){const lb=el.getAttribute('inkscape:label')||el.getAttribute('data-name')||(el.parentNode===root?el.getAttribute('id'):null);if(lb)group=lb}
    const name=group||(stroke&&stroke!=='none'?'Color '+stroke:'Sin color de línea');
    let polys=null;const n=a=>parseFloat(el.getAttribute(a))||0;
    if(tag==='line')polys=[[[n('x1'),n('y1')],[n('x2'),n('y2')]]];
    else if(tag==='polyline'||tag==='polygon'){const v=(el.getAttribute('points')||'').trim().split(/[\s,]+/).map(Number);const p=[];for(let i=0;i+1<v.length;i+=2)p.push([v[i],v[i+1]]);if(tag==='polygon'&&p.length){p.push(p[0]);closedShapes++}polys=[p]}
    else if(tag==='rect'){const x=n('x'),y=n('y'),w=n('width'),h=n('height');if(w>0&&h>0){polys=[[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]];closedShapes++}}
    else if(tag==='circle'||tag==='ellipse'){const cx=n('cx'),cy=n('cy'),rx=tag==='circle'?n('r'):n('rx'),ry=tag==='circle'?n('r'):n('ry');if(rx>0&&ry>0){const p=[];for(let i=0;i<=180;i++){const a=i*Math.PI/90;p.push([cx+rx*Math.cos(a),cy+ry*Math.sin(a)])}polys=[p];closedShapes++}}
    else if(tag==='path'){polys=pathPolys(el.getAttribute('d')||'');if(/[zZ]/.test(el.getAttribute('d')||''))closedShapes++}
    if(polys){const L=lay(name);for(const p of polys)for(let i=0;i+1<p.length;i++){const a=ap(m,p[i][0],p[i][1]),b=ap(m,p[i+1][0],p[i+1][1]);if(a[0]!==b[0]||a[1]!==b[1])segs.push([a[0],a[1],b[0],b[1],L])}}
    for(const c of Array.from(el.childNodes||[]))walk(c,m,stroke,group);
  }
  for(const c of Array.from(root.childNodes))walk(c,I,null,null);
  return {kind:'svg',segs,layers,view,w:view[2],h:view[3],closedShapes,images};
}

/* ---------- DXF (texto ASCII) ---------- */
const UNITS={1:['pulgadas',0.0254],2:['pies',0.3048],4:['milímetros',0.001],5:['centímetros',0.01],6:['metros',1],7:['kilómetros',1000],10:['yardas',0.9144]};
function dxfPairs(text){const L=text.split(/\r?\n/),o=[];for(let i=0;i+1<L.length;i+=2)o.push([parseInt(L[i].trim(),10),L[i+1].trim()]);return o}
function dxfSegments(text){
  if(/^AutoCAD Binary DXF/.test(text.slice(0,22)))throw new Error('Este DXF está guardado en formato binario. Guárdalo como DXF ASCII (texto) desde tu programa de dibujo.');
  const pr=dxfPairs(text);let i=0,units=0;const blocks={},ents=[];
  /* agrupa entidades: cada una empieza en código 0 */
  function readEntities(stop){const list=[];while(i<pr.length){const [c,v]=pr[i];if(c===0&&stop(v))break;if(c===0){const e={type:v,g:[]};i++;while(i<pr.length&&pr[i][0]!==0){e.g.push(pr[i]);i++}list.push(e)}else i++}return list}
  while(i<pr.length){
    const [c,v]=pr[i];
    if(c===0&&v==='SECTION'){const name=pr[i+1]&&pr[i+1][1];i+=2;
      if(name==='HEADER'){while(i<pr.length&&!(pr[i][0]===0&&pr[i][1]==='ENDSEC')){if(pr[i][0]===9&&pr[i][1]==='$INSUNITS'){units=parseInt(pr[i+1][1],10)||0}i++}}
      else if(name==='BLOCKS'){const all=readEntities(v=>v==='ENDSEC');let cur=null;for(const e of all){if(e.type==='BLOCK'){cur={name:gv(e,2),bx:+gv(e,10)||0,by:+gv(e,20)||0,ents:[]};blocks[cur.name]=cur}else if(e.type==='ENDBLK')cur=null;else if(cur)cur.ents.push(e)}}
      else if(name==='ENTITIES'){ents.push(...readEntities(v=>v==='ENDSEC'))}
      else{while(i<pr.length&&!(pr[i][0]===0&&pr[i][1]==='ENDSEC'))i++}
    }else i++;
  }
  function gv(e,code){const p=e.g.find(p=>p[0]===code);return p?p[1]:undefined}
  function gall(e,code){return e.g.filter(p=>p[0]===code).map(p=>+p[1])}
  const segs=[],layers=[],lmap=new Map(),skipped={};
  const lay=k=>{k=k||'0';if(!lmap.has(k)){lmap.set(k,layers.length);layers.push({name:k,count:0})}const j=lmap.get(k);layers[j].count++;return j};
  function addPoly(p,m,L){for(let k=0;k+1<p.length;k++){const a=ap(m,p[k][0],p[k][1]),b=ap(m,p[k+1][0],p[k+1][1]);if(a[0]!==b[0]||a[1]!==b[1])segs.push([a[0],-a[1],b[0],-b[1],L])}}
  function bulgePts(a,b,bu){if(!bu)return [b];const th=4*Math.atan(bu),d=Math.hypot(b[0]-a[0],b[1]-a[1]),r=d/(2*Math.sin(th/2));const mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,h=Math.sqrt(Math.max(0,r*r-d*d/4))*Math.sign(bu)*(Math.abs(th)>Math.PI?-1:1);
    const ux=(b[0]-a[0])/d,uy=(b[1]-a[1])/d,cx=mx-uy*h,cy=my+ux*h;const a0=Math.atan2(a[1]-cy,a[0]-cx)*180/Math.PI,a1=Math.atan2(b[1]-cy,b[0]-cx)*180/Math.PI;const p=arcPts(cx,cy,Math.abs(r),a0,a1,bu>0);p.shift();p[p.length-1]=b;return p}
  function vertsWithBulge(vs,closed){const p=[vs[0].slice(0,2)];const n=vs.length;for(let k=0;k<(closed?n:n-1);k++){const a=vs[k],b=vs[(k+1)%n];p.push(...bulgePts(a,b,a[2]||0))}return p}
  function emit(list,m,depth,parentLayer){
    for(let k=0;k<list.length;k++){const e=list[k];let ly=gv(e,8);if(ly==='0'&&parentLayer)ly=parentLayer;const L=()=>lay(ly);
      switch(e.type){
        case 'LINE':addPoly([[+gv(e,10),+gv(e,20)],[+gv(e,11),+gv(e,21)]],m,L());break;
        case 'LWPOLYLINE':{const xs=gall(e,10),ys=gall(e,20);const vs=[];let vi=-1;for(const [c,v] of e.g){if(c===10){vi++;vs[vi]=[+v,0,0]}else if(c===20&&vi>=0)vs[vi][1]=+v;else if(c===42&&vi>=0)vs[vi][2]=+v}
          if(vs.length>1)addPoly(vertsWithBulge(vs,(+gv(e,70)||0)&1),m,L());break}
        case 'POLYLINE':{const closed=(+gv(e,70)||0)&1;const vs=[];let j=k+1;while(j<list.length&&list[j].type==='VERTEX'){const v=list[j];vs.push([+gv(v,10),+gv(v,20),+gv(v,42)||0]);j++}if(j<list.length&&list[j].type==='SEQEND')j++;k=j-1;if(vs.length>1)addPoly(vertsWithBulge(vs,closed),m,L());break}
        case 'ARC':addPoly(arcPts(+gv(e,10),+gv(e,20),+gv(e,40),+gv(e,50),+gv(e,51),true),m,L());break;
        case 'CIRCLE':addPoly(arcPts(+gv(e,10),+gv(e,20),+gv(e,40),0,360,true),m,L());break;
        case 'ELLIPSE':{const cx=+gv(e,10),cy=+gv(e,20),mx=+gv(e,11),my=+gv(e,21),ra=+gv(e,40),t0=+(gv(e,41)||0),t1=+(gv(e,42)||2*Math.PI);let d=t1-t0;if(d<=0)d+=2*Math.PI;const n=Math.max(8,Math.ceil(d/(ARC_STEP_DEG*Math.PI/180))),p=[];
          for(let s=0;s<=n;s++){const t=t0+d*s/n,c=Math.cos(t),si=Math.sin(t);p.push([cx+mx*c-my*ra*si,cy+my*c+mx*ra*si])}addPoly(p,m,L());break}
        case 'SPLINE':{const fx=gall(e,11),fy=gall(e,21);let p;
          if(fx.length>1)p=fx.map((x,j)=>[x,fy[j]]);
          else{const cx=gall(e,10),cy=gall(e,20),kn=gall(e,40),deg=+gv(e,71)||3,cp=cx.map((x,j)=>[x,cy[j]]);p=bspline(cp,kn,deg)}
          if(p&&p.length>1)addPoly(p,m,L());break}
        case 'INSERT':{const b=blocks[gv(e,2)];if(!b||depth>8){skipped.INSERT=(skipped.INSERT||0)+1;break}
          const sx=+(gv(e,41)||1),sy=+(gv(e,42)||1),r=(+(gv(e,50)||0))*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
          const cols=+(gv(e,70)||1),rows=+(gv(e,71)||1),cd=+(gv(e,44)||0),rd=+(gv(e,45)||0);
          for(let a=0;a<rows;a++)for(let bb=0;bb<cols;bb++){
            const t=mul(mul(mul([1,0,0,1,+gv(e,10)||0,+gv(e,20)||0],[c,s,-s,c,0,0]),[1,0,0,1,bb*cd,a*rd]),mul([sx,0,0,sy,0,0],[1,0,0,1,-b.bx,-b.by]));
            emit(b.ents,mul(m,t),depth+1,ly)}
          break}
        case 'VERTEX':case 'SEQEND':case 'ATTRIB':break;
        default:skipped[e.type]=(skipped[e.type]||0)+1;
      }}
  }
  emit(ents,I,0,null);
  return {kind:'dxf',segs,layers,units:UNITS[units]||null,unitCode:units,skipped};
}
function bspline(cp,kn,p){
  const n=cp.length;if(n<2)return cp;if(!kn.length||kn.length!==n+p+1){return cp}
  const out=[],a=kn[p],b=kn[n],steps=Math.max(16,n*6);
  for(let s=0;s<=steps;s++){let t=a+(b-a)*s/steps;if(t>=b)t=b-1e-9;
    let k=p;while(k<n-1&&!(t>=kn[k]&&t<kn[k+1]))k++;
    const d=[];for(let j=0;j<=p;j++)d.push(cp[k-p+j].slice());
    for(let r=1;r<=p;r++)for(let j=p;j>=r;j--){const i=k-p+j,al=(t-kn[i])/((kn[i+p-r+1]-kn[i])||1);d[j]=[(1-al)*d[j-1][0]+al*d[j][0],(1-al)*d[j-1][1]+al*d[j][1]]}
    out.push(d[p])}
  return out;
}

/* ---------- PDF (pdf.js) ---------- */
async function pdfSegments(page,viewport,lib){
  const O=lib.OPS,ops=await page.getOperatorList();const fn=ops.fnArray,args=ops.argsArray;
  let m=viewport.transform.slice();const stack=[];let path=[],images=0,paths=0,texts=0;const segs=[];
  const PAINT=new Set([O.stroke,O.closeStroke,O.fill,O.eoFill,O.fillStroke,O.eoFillStroke,O.closeFillStroke,O.closeEOFillStroke]);
  const IMG=new Set([O.paintImageXObject,O.paintInlineImageXObject,O.paintImageMaskXObject,O.paintJpegXObject].filter(x=>x!=null));
  for(let k=0;k<fn.length;k++){const f=fn[k],a=args[k];
    if(f===O.save)stack.push(m);
    else if(f===O.restore)m=stack.pop()||m;
    else if(f===O.transform)m=mul(m,a);
    else if(f===O.paintFormXObjectBegin){stack.push(m);if(a&&a[0])m=mul(m,a[0])}
    else if(f===O.paintFormXObjectEnd)m=stack.pop()||m;
    else if(f===O.constructPath){const op=a[0],co=a[1];let j=0,x=0,y=0,sx=0,sy=0;
      for(const o of op){
        if(o===O.moveTo){x=sx=co[j++];y=sy=co[j++]}
        else if(o===O.lineTo){const nx=co[j++],ny=co[j++];path.push([ap(m,x,y),ap(m,nx,ny)]);x=nx;y=ny}
        else if(o===O.curveTo){const p=cubic([x,y],[co[j],co[j+1]],[co[j+2],co[j+3]],[co[j+4],co[j+5]],24);j+=6;let q=[x,y];for(const r of p){path.push([ap(m,q[0],q[1]),ap(m,r[0],r[1])]);q=r}x=q[0];y=q[1]}
        else if(o===O.curveTo2){const p=cubic([x,y],[x,y],[co[j],co[j+1]],[co[j+2],co[j+3]],24);j+=4;let q=[x,y];for(const r of p){path.push([ap(m,q[0],q[1]),ap(m,r[0],r[1])]);q=r}x=q[0];y=q[1]}
        else if(o===O.curveTo3){const p=cubic([x,y],[co[j],co[j+1]],[co[j+2],co[j+3]],[co[j+2],co[j+3]],24);j+=4;let q=[x,y];for(const r of p){path.push([ap(m,q[0],q[1]),ap(m,r[0],r[1])]);q=r}x=q[0];y=q[1]}
        else if(o===O.closePath){if(x!==sx||y!==sy)path.push([ap(m,x,y),ap(m,sx,sy)]);x=sx;y=sy}
        else if(o===O.rectangle){const rx=co[j++],ry=co[j++],w=co[j++],h=co[j++];const P=[[rx,ry],[rx+w,ry],[rx+w,ry+h],[rx,ry+h],[rx,ry]];for(let q=0;q<4;q++)path.push([ap(m,P[q][0],P[q][1]),ap(m,P[q+1][0],P[q+1][1])]);x=sx=rx;y=sy=ry}
      }}
    else if(PAINT.has(f)){if(path.length){paths++;for(const [p,q] of path)segs.push([p[0],p[1],q[0],q[1],0])}path=[]}
    else if(f===O.endPath)path=[];
    else if(IMG.has(f))images++;
    else if(f===O.showText||f===O.showSpacedText)texts++;
  }
  return {kind:'pdf',segs,layers:[{name:'Página 1',count:segs.length}],images,paths,texts};
}

/* ---------- utilidades comunes ---------- */
function bbox(segs){let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;for(const s of segs){a=Math.min(a,s[0],s[2]);c=Math.max(c,s[0],s[2]);b=Math.min(b,s[1],s[3]);d=Math.max(d,s[1],s[3])}return [a,b,c,d]}
/* lleva los segmentos al rectángulo de una imagen de w×h píxeles, con margen, conservando proporción */
function fitSegs(segs,w,h,box,margin){
  const [a,b,c,d]=box||bbox(segs),bw=(c-a)||1,bh=(d-b)||1,M=margin==null?0.03:margin;
  const k=Math.min(w*(1-2*M)/bw,h*(1-2*M)/bh),ox=(w-bw*k)/2-a*k,oy=(h-bh*k)/2-b*k;
  return {segs:segs.map(s=>[s[0]*k+ox,s[1]*k+oy,s[2]*k+ox,s[3]*k+oy,s[4]]),k,ox,oy};
}
G.PlanImport={svgSegments,dxfSegments,pdfSegments,bbox,fitSegs,parseTransform,pathPolys};
})(typeof window!=='undefined'?window:globalThis);
