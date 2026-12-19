/* Motor de detección de lotes · versión 1.2 (JS puro, sin dependencias).
   Imágenes: prueba varias formas de separar las líneas del fondo y se queda con la que
   produce más figuras con forma de lote. Vectores (SVG, PDF, DXF): reconstruye las regiones
   cerradas a partir de los segmentos (poligonización).
   Todas las coordenadas que devuelve están en píxeles de la imagen recibida. */

/* ---------- utilidades de imagen ---------- */
function bgColor(px,N){
  /* color de fondo = el más frecuente (cuantizado a 5 bits por canal) */
  const h=new Uint32Array(32768);
  for(let i=0,j=0;i<N;i++,j+=4)h[(px[j]>>3)<<10|(px[j+1]>>3)<<5|(px[j+2]>>3)]++;
  let b=0;for(let k=1;k<32768;k++)if(h[k]>h[b])b=k;
  const R=b>>10,G=(b>>5)&31,B=b&31;let r=0,g=0,bl=0,n=0;
  for(let i=0,j=0;i<N;i+=7,j+=28){if((px[j]>>3)===R&&(px[j+1]>>3)===G&&(px[j+2]>>3)===B){r+=px[j];g+=px[j+1];bl+=px[j+2];n++}}
  return n?[r/n,g/n,bl/n]:[R*8+4,G*8+4,B*8+4];
}
function otsu(hist,total){
  let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
  let sB=0,wB=0,best=0,thr=0;
  for(let t=0;t<256;t++){wB+=hist[t];if(!wB)continue;const wF=total-wB;if(!wF)break;sB+=t*hist[t];
    const mB=sB/wB,mF=(sum-sB)/wF,v=wB*wF*(mB-mF)*(mB-mF);if(v>best){best=v;thr=t}}
  return thr;
}
function hueOf(r,g,b){const mx=Math.max(r,g,b),mn=Math.min(r,g,b),c=mx-mn;if(!c)return -1;let h;
  if(mx===r)h=60*(((g-b)/c)%6);else if(mx===g)h=60*((b-r)/c+2);else h=60*((r-g)/c+4);return h<0?h+360:h}

/* Máscaras de línea. Cada estrategia devuelve Uint8Array (1 = línea) o null si no aplica. */
function maskContrast(px,W,H,bg){
  /* "tinta": cuánto se aleja cada píxel del color de fondo; umbral automático (Otsu) */
  const N=W*H,ink=new Uint8Array(N),hist=new Uint32Array(256);
  for(let i=0,j=0;i<N;i++,j+=4){const d=Math.max(Math.abs(px[j]-bg[0]),Math.abs(px[j+1]-bg[1]),Math.abs(px[j+2]-bg[2]));ink[i]=d;hist[d]++}
  const t=Math.min(160,Math.max(40,otsu(hist,N)));
  const m=new Uint8Array(N);for(let i=0;i<N;i++)m[i]=ink[i]>t?1:0;
  m.thr=t;return m;
}
function maskAdaptive(px,W,H,bg,R){
  /* umbral local (Bradley): oscuro respecto al promedio de su vecindario; útil en planos escaneados */
  const N=W*H,lum=new Float32Array(N);for(let i=0,j=0;i<N;i++,j+=4)lum[i]=0.299*px[j]+0.587*px[j+1]+0.114*px[j+2];
  const I=new Float64Array((W+1)*(H+1));
  for(let y=0;y<H;y++){let s=0;for(let x=0;x<W;x++){s+=lum[y*W+x];I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+s}}
  const bl=0.299*bg[0]+0.587*bg[1]+0.114*bg[2],m=new Uint8Array(N);
  for(let y=0;y<H;y++){const y0=Math.max(0,y-R),y1=Math.min(H,y+R+1);for(let x=0;x<W;x++){const x0=Math.max(0,x-R),x1=Math.min(W,x+R+1);
    const s=I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0],mean=s/((x1-x0)*(y1-y0)),v=lum[y*W+x];
    m[y*W+x]=(v<mean*0.88&&v<bl-25)?1:0}}
  return m;
}
function maskHue(px,W,H,o){
  /* líneas de un color (por ejemplo naranja), como en los planos de urbanización a color */
  const N=W*H,m=new Uint8Array(N);let n=0;
  for(let i=0,j=0;i<N;i++,j+=4){const r=px[j],g=px[j+1],b=px[j+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b),v=mx/255,s=mx?(mx-mn)/mx:0;
    let L=0;if(s>=o.sMin&&v>=o.vMin){const h=hueOf(r,g,b);L=h>=o.hMin&&h<=o.hMax}
    if(!L&&v<0.22)L=1;if(L){m[i]=1;n++}}
  return n>N*0.002?m:null;
}
function maskRef(px,W,H,ref,tol){
  const N=W*H,m=new Uint8Array(N);
  for(let i=0,j=0;i<N;i++,j+=4)m[i]=(Math.abs(px[j]-ref[0])+Math.abs(px[j+1]-ref[1])+Math.abs(px[j+2]-ref[2]))<=tol?1:0;
  return m;
}
function despeckle(m,W,H,minPx){
  /* quita manchas de "línea" aisladas y pequeñas (ruido de escaneo) */
  if(minPx<=0)return m;const N=W*H,lab=new Int32Array(N),st=new Int32Array(N);let id=0;
  for(let s0=0;s0<N;s0++){if(!m[s0]||lab[s0])continue;id++;let sp=0,cnt=0;st[sp++]=s0;lab[s0]=id;const list=[];
    while(sp){const p=st[--sp];list.push(p);cnt++;const x=p%W,y=(p-x)/W;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=W||Y>=H)continue;const q=Y*W+X;if(m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}}
    if(cnt<minPx)for(const p of list)m[p]=0}
  return m;
}
function dilate(m,W,H,R){
  if(R<=0)return m;const N=W*H,t=new Uint8Array(N),u=new Uint8Array(N);
  for(let y=0;y<H;y++){const b=y*W;let run=-1e9;for(let x=0;x<W;x++){if(m[b+x])run=x;t[b+x]=x-run<=R?1:0}run=1e9;for(let x=W-1;x>=0;x--){if(m[b+x])run=x;if(run-x<=R)t[b+x]=1}}
  for(let x=0;x<W;x++){let run=-1e9;for(let y=0;y<H;y++){if(t[y*W+x])run=y;u[y*W+x]=y-run<=R?1:0}run=1e9;for(let y=H-1;y>=0;y--){if(t[y*W+x])run=y;if(run-y<=R)u[y*W+x]=1}}
  return u;
}

/* ---------- regiones cerradas a partir de una máscara de líneas ---------- */
function regions(m,W,H,px,o,bgWhite){
  const N=W*H,lab=new Int32Array(N),st=new Int32Array(N),comps=[];let id=0;const roi=o.roi;
  for(let s0=0;s0<N;s0++){
    if(m[s0]||lab[s0])continue;
    id++;let sp=0;st[sp++]=s0;lab[s0]=id;
    let a=0,edge=false,wh=0,out=false;
    while(sp){const p=st[--sp],x=p%W,y=(p-x)/W;a++;
      const j=p*4;if(!bgWhite&&px[j]>235&&px[j+1]>235&&px[j+2]>235)wh++;
      if(x===0||y===0||x===W-1||y===H-1)edge=true;
      if(roi&&(x<roi[0]||y<roi[1]||x>roi[2]||y>roi[3]))out=true;
      if(x>0){const q=p-1;if(!m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}
      if(x<W-1){const q=p+1;if(!m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}
      if(y>0){const q=p-W;if(!m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}
      if(y<H-1){const q=p+W;if(!m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}
    }
    comps.push({id,a,edge,wh,out,start:s0});
  }
  return {lab,comps};
}
function extract(m,W,H,px,o,bgWhite){
  const N=W*H,{lab,comps}=regions(m,W,H,px,o,bgWhite);
  const minA=Math.max(25,o.minFrac*N),maxA=o.maxFrac*N;
  const rej={edge:0,small:0,huge:0,out:0};const keep=[];
  for(const c of comps){
    if(c.edge){rej.edge++;continue}
    if(c.out){rej.out++;continue}
    if(c.a<minA){rej.small++;continue}
    if(c.a>maxA){rej.huge++;continue}
    keep.push(c);
  }
  const off=o.gap+1.2; /* devolver el borde al centro de la línea */
  const res=[];
  for(const c of keep){
    let pts=trace(lab,W,H,c.id,c.start);
    pts=simplify(pts,Math.max(1.2,0.012*o.simp*Math.sqrt(c.a)));
    if(pts.length<3)continue;
    if(sarea(pts)<0)pts.reverse();
    pts=offset(pts,off);
    const r=shapeStats(pts);r.white=bgWhite?0:c.wh/c.a;res.push(r);
  }
  return {res,rej,comps:comps.length};
}
function shapeStats(pts){
  const A=Math.abs(sarea(pts)),hull=convex(pts),HA=Math.abs(sarea(hull)),mr=minRect(hull);
  return {pts,area:A,rect:A/(mr.area||1),solid:A/(HA||1),aspect:mr.aspect,n:pts.length};
}
/* Clasificación: recomendada / revisar, con motivos legibles y un puntaje de confianza 0-100 */
function classify(res,o){
  const good=res.filter(r=>r.rect>0.8).map(r=>r.area).sort((a,b)=>a-b);
  const all=res.map(r=>r.area).sort((a,b)=>a-b);
  const med=good.length>=3?good[good.length>>1]:(all[all.length>>1]||1);
  for(const r of res){
    const why=[];let conf=100;
    if(r.area>4*med){why.push('Muy grande: puede ser una manzana, una calle o varios lotes unidos');conf-=45}
    if(r.area<0.2*med){why.push('Muy pequeño para ser un lote: puede ser texto, una cota o un hueco entre líneas');conf-=45}
    if(r.aspect>6){why.push('Muy alargado: puede ser una calle, acera o franja');conf-=35}
    if(r.rect<0.72||r.solid<0.85){why.push('Forma irregular: revisa que sea un solo lote');conf-=20}
    if(r.white>0.12){why.push('Cruza una franja blanca: revisa si son varios lotes');conf-=30}
    if(r.n>(o.maxVert||10)){why.push('Muchos vértices (bordes curvos)');conf-=10}
    r.why=why;r.ok=why.length===0;r.conf=Math.max(0,conf);r.med=med;
  }
  return res;
}
function zeroReason(d){
  if(d.lineFrac<0.0005)return 'No encontré líneas que contrasten con el fondo. Si las líneas son muy claras, toma su color con “Tomar color de una línea”.';
  if(d.lineFrac>0.45)return 'Casi toda la imagen se interpretó como línea (fondo oscuro o lotes rellenos de color). Toma el color de una línea divisoria con “Tomar color de una línea”.';
  if(d.rej.edge&&!d.rej.small&&!d.rej.huge)return 'Las líneas no forman regiones cerradas: hay cortes en los bordes de los lotes. Sube la “Tolerancia de separación”.';
  if(d.rej.small>d.rej.huge)return 'Todas las regiones cerradas son demasiado pequeñas. Baja el “Área mínima” o sube la resolución del plano.';
  if(d.rej.huge)return 'La única región cerrada ocupa casi todo el plano (probablemente el marco). Sube la “Tolerancia de separación” o revisa que las divisiones entre lotes se vean en la imagen.';
  return 'No se formaron figuras cerradas con esta configuración.';
}

/* ---------- entrada principal para imágenes ---------- */
function detectLots(px,W,H,o,progress){
  o=Object.assign({hMin:20,hMax:52,sMin:0.38,vMin:0.3,gap:1,minFrac:0.00012,maxFrac:0.25,simp:1,roi:null,ref:null,refTol:60,method:'auto',speck:0},o||{});
  const N=W*H,P=progress||(()=>{});
  P(0.05,'Analizando el fondo');
  const bg=bgColor(px,N);
  /* la regla de "franja blanca" solo tiene sentido si el fondo es de color (crema, amarillo…); en fondos blancos o grises no aplica */
  const bgWhite=(Math.max(...bg)-Math.min(...bg))<15;
  const strat=[];
  if(o.ref)strat.push({key:'ref',label:'Color de línea elegido',fn:()=>maskRef(px,W,H,o.ref,o.refTol)});
  else{
    if(o.method==='auto'||o.method==='contrast')strat.push({key:'contrast',label:'Contraste con el fondo',fn:()=>maskContrast(px,W,H,bg)});
    if(o.method==='auto'||o.method==='color')strat.push({key:'color',label:'Líneas de color',fn:()=>maskHue(px,W,H,o)});
    if(o.method==='auto'||o.method==='adaptive')strat.push({key:'adaptive',label:'Umbral adaptativo (escaneos)',fn:()=>maskAdaptive(px,W,H,bg,Math.max(8,Math.round(Math.min(W,H)/60)))});
  }
  const tried=[];let best=null;
  strat.forEach((s,k)=>{
    P(0.1+0.85*k/strat.length,'Probando: '+s.label);
    let m=s.fn();if(!m){tried.push({key:s.key,label:s.label,skip:true});return}
    let lf=0;for(let i=0;i<N;i++)lf+=m[i];lf/=N;
    if(o.speck>0)m=despeckle(m,W,H,o.speck);
    const md=dilate(m,W,H,o.gap);
    const ex=extract(md,W,H,px,o,bgWhite);classify(ex.res,o);
    const ok=ex.res.filter(r=>r.ok).length,score=ok*3+ex.res.length-ex.res.filter(r=>r.conf<40).length;
    const t={key:s.key,label:s.label,total:ex.res.length,ok,lineFrac:lf,rej:ex.rej,score};tried.push(t);
    if(!best||score>best.t.score)best={t,res:ex.res};
  });
  P(1,'Listo');
  const res=best?best.res:[];
  const d=best?best.t:{lineFrac:0,rej:{edge:0,small:0,huge:0}};
  res.diag={method:d.label||'—',key:d.key,bg:bg.map(Math.round),bgWhite,lineFrac:d.lineFrac,rej:d.rej,tried,w:W,h:H,
    reason:res.length?'':zeroReason(d)};
  return res;
}

/* ---------- vectores: reconstrucción de regiones cerradas a partir de segmentos ---------- */
/* segs: [[x1,y1,x2,y2],...] en cualquier unidad. tol: distancia para unir extremos cercanos. */
function polygonize(segs,o,progress){
  o=Object.assign({tol:0,minFrac:0.00002,maxFrac:0.6,simp:1,maxVert:10},o||{});
  const P=progress||(()=>{});
  let minx=Infinity,miny=Infinity,maxx=-Infinity,maxy=-Infinity;
  for(const s of segs){minx=Math.min(minx,s[0],s[2]);maxx=Math.max(maxx,s[0],s[2]);miny=Math.min(miny,s[1],s[3]);maxy=Math.max(maxy,s[1],s[3])}
  const diag=Math.hypot(maxx-minx,maxy-miny)||1,tol=o.tol>0?o.tol:diag*0.0008,eps=diag*1e-9;
  P(0.1,'Uniendo extremos');
  /* 1) unir extremos cercanos (rejilla) */
  const nodes=[],grid=new Map(),cs=tol*2;
  const key=(x,y)=>Math.floor(x/cs)+','+Math.floor(y/cs);
  function node(x,y){const gx=Math.floor(x/cs),gy=Math.floor(y/cs);let best=-1,bd=tol;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const L=grid.get((gx+i)+','+(gy+j));if(L)for(const k of L){const d=Math.hypot(nodes[k][0]-x,nodes[k][1]-y);if(d<=bd){bd=d;best=k}}}
    if(best>=0)return best;nodes.push([x,y]);const kk=key(x,y);if(!grid.has(kk))grid.set(kk,[]);grid.get(kk).push(nodes.length-1);return nodes.length-1}
  let E=[];for(const s of segs){const a=node(s[0],s[1]),b=node(s[2],s[3]);if(a!==b)E.push([a,b])}
  /* 2) cortar en intersecciones, extremos que tocan otro segmento (uniones en T) y solapes colineales */
  P(0.3,'Calculando intersecciones');
  const cut=E.map(()=>[]);const G=new Map(),cell=Math.max(diag/200,tol*4);
  E.forEach((e,i)=>{const A=nodes[e[0]],B=nodes[e[1]];const x0=Math.floor(Math.min(A[0],B[0])/cell),x1=Math.floor(Math.max(A[0],B[0])/cell),y0=Math.floor(Math.min(A[1],B[1])/cell),y1=Math.floor(Math.max(A[1],B[1])/cell);
    if((x1-x0+1)*(y1-y0+1)>4000){(G.get('big')||G.set('big',[]).get('big')).push(i);return}
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const k=x+','+y;let L=G.get(k);if(!L)G.set(k,L=[]);L.push(i)}});
  const seen=new Set();
  function onSeg(p,A,B){const dx=B[0]-A[0],dy=B[1]-A[1],L2=dx*dx+dy*dy;if(!L2)return -1;const t=((p[0]-A[0])*dx+(p[1]-A[1])*dy)/L2;if(t<=1e-9||t>=1-1e-9)return -1;
    const d=Math.hypot(A[0]+t*dx-p[0],A[1]+t*dy-p[1]);return d<=tol?t:-1}
  function pair(i,j){const k=i<j?i*1e7+j:j*1e7+i;if(seen.has(k))return;seen.add(k);
    const a=E[i],b=E[j],A=nodes[a[0]],B=nodes[a[1]],C=nodes[b[0]],D=nodes[b[1]];
    for(const [n,S,T,ii] of [[b[0],A,B,i],[b[1],A,B,i],[a[0],C,D,j],[a[1],C,D,j]]){const t=onSeg(nodes[n],S,T);if(t>=0)cut[ii].push([t,n])}
    const r=[B[0]-A[0],B[1]-A[1]],s=[D[0]-C[0],D[1]-C[1]],den=r[0]*s[1]-r[1]*s[0];
    if(Math.abs(den)<=eps*diag)return;
    const t=((C[0]-A[0])*s[1]-(C[1]-A[1])*s[0])/den,u=((C[0]-A[0])*r[1]-(C[1]-A[1])*r[0])/den;
    if(t>1e-9&&t<1-1e-9&&u>1e-9&&u<1-1e-9){const n=node(A[0]+t*r[0],A[1]+t*r[1]);cut[i].push([t,n]);cut[j].push([u,n])}}
  const big=G.get('big')||[];G.delete('big');
  for(const L of G.values())for(let x=0;x<L.length;x++)for(let y=x+1;y<L.length;y++)pair(L[x],L[y]);
  for(const i of big)for(let j=0;j<E.length;j++)if(i!==j)pair(i,j);
  const ed=new Map();
  E.forEach((e,i)=>{const c=cut[i].sort((p,q)=>p[0]-q[0]);let prev=e[0];for(const [,n] of c.concat([[1,e[1]]])){if(n!==prev){const k=prev<n?prev+'_'+n:n+'_'+prev;if(!ed.has(k))ed.set(k,[Math.min(prev,n),Math.max(prev,n)])}prev=n}});
  /* 3) quitar líneas sueltas (cotas, ejes, líneas auxiliares que no cierran nada) */
  P(0.6,'Quitando líneas sueltas');
  const adj=new Map();for(const [a,b] of ed.values()){(adj.get(a)||adj.set(a,new Set()).get(a)).add(b);(adj.get(b)||adj.set(b,new Set()).get(b)).add(a)}
  let dangling=0,changed=true;while(changed){changed=false;for(const [n,s] of adj){if(s.size<=1){for(const m of s){adj.get(m).delete(n)}adj.delete(n);if(s.size)dangling++;changed=true}}}
  /* 4) recorrer caras (semiaristas ordenadas por ángulo) */
  P(0.75,'Formando regiones');
  const out=new Map();for(const [n,s] of adj){const p=nodes[n];out.set(n,[...s].map(m=>({m,a:Math.atan2(nodes[m][1]-p[1],nodes[m][0]-p[0])})).sort((x,y)=>x.a-y.a))}
  const used=new Set(),faces=[];
  for(const [n,L] of out)for(const {m} of L){
    const k0=n+'>'+m;if(used.has(k0))continue;const cyc=[];let u=n,v=m,guard=0;
    while(guard++<100000){const k=u+'>'+v;if(used.has(k))break;used.add(k);cyc.push(u);
      const Lv=out.get(v),idx=Lv.findIndex(e=>e.m===u);const nx=Lv[(idx-1+Lv.length)%Lv.length].m;u=v;v=nx}
    if(cyc.length>=3)faces.push(cyc.map(i=>nodes[i]));
  }
  /* con y hacia abajo el recorrido elegido deja las caras interiores con área positiva; las negativas son contornos exteriores */
  const total=(maxx-minx)*(maxy-miny)||1;const rej={edge:0,small:0,huge:0,out:0};const res=[];
  for(const f of faces){const A=sarea(f);if(A<=0){rej.edge++;continue}
    if(A<o.minFrac*total){rej.small++;continue}if(A>o.maxFrac*total){rej.huge++;continue}
    let pts=f;const e=Math.max(tol*0.5,0.004*o.simp*Math.sqrt(A));pts=simplifyClosed(pts,e);if(pts.length<3)continue;
    const r=shapeStats(pts);r.white=0;res.push(r)}
  classify(res,o);
  /* posibles duplicados: dos caras con casi el mismo centro y área (no debería ocurrir en una red plana) */
  let dup=0;const cen=res.map(r=>{let x=0,y=0;for(const p of r.pts){x+=p[0];y+=p[1]}return [x/r.pts.length,y/r.pts.length]});
  for(let i=0;i<res.length;i++)for(let j=i+1;j<res.length;j++)if(Math.hypot(cen[i][0]-cen[j][0],cen[i][1]-cen[j][1])<tol*2&&Math.abs(res[i].area-res[j].area)<0.02*res[i].area){res[j].why.push('Posible duplicado');res[j].ok=false;res[j].dup=true;dup++}
  P(1,'Listo');
  res.diag={method:'Geometría vectorial',key:'vector',segs:segs.length,nodes:nodes.length,edges:ed.size,dangling,rej,dup,tol,bbox:[minx,miny,maxx,maxy],
    reason:res.length?'':(segs.length?(ed.size?'Los segmentos no forman regiones cerradas. Sube la tolerancia para unir extremos cercanos.':'El archivo no tiene líneas utilizables.'):'El archivo no contiene geometría vectorial (puede ser una imagen incrustada).')};
  return res;
}
function simplifyClosed(p,e){
  /* quita puntos colineales de una cara cerrada sin desplazar los vértices compartidos */
  let r=p.slice(),ch=true;
  while(ch&&r.length>3){ch=false;for(let i=0;i<r.length;i++){const A=r[(i-1+r.length)%r.length],B=r[i],C=r[(i+1)%r.length];if(dseg(B,A,C)<e){r.splice(i,1);ch=true;break}}}
  return r;
}

/* seguimiento de contorno (Moore) sobre la etiqueta id */
function trace(lab,W,H,id,start){
  const inC=(x,y)=>x>=0&&y>=0&&x<W&&y<H&&lab[y*W+x]===id;
  const DX=[1,1,0,-1,-1,-1,0,1],DY=[0,1,1,1,0,-1,-1,-1];
  let x=start%W,y=(start-x)/W;const sx=x,sy=y;const out=[[x,y]];
  let dir=7,guard=0;
  while(guard++<4*W*H){
    let found=false;
    for(let k=0;k<8;k++){const d=(dir+6+k)%8,nx=x+DX[d],ny=y+DY[d];if(inC(nx,ny)){x=nx;y=ny;dir=d;found=true;break}}
    if(!found)break;
    if(x===sx&&y===sy)break;
    out.push([x,y]);
  }
  return out.map(p=>[p[0]+0.5,p[1]+0.5]);
}
function sarea(p){let s=0;for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length];s+=a[0]*b[1]-b[0]*a[1]}return s/2}
function dseg(p,a,b){const dx=b[0]-a[0],dy=b[1]-a[1],L=dx*dx+dy*dy;if(!L)return Math.hypot(p[0]-a[0],p[1]-a[1]);let t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/L;t=Math.max(0,Math.min(1,t));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy)}
function dp(p,e){if(p.length<3)return p;let mi=0,md=0;for(let i=1;i<p.length-1;i++){const d=dseg(p[i],p[0],p[p.length-1]);if(d>md){md=d;mi=i}}
  if(md>e){const a=dp(p.slice(0,mi+1),e),b=dp(p.slice(mi),e);return a.slice(0,-1).concat(b)}return [p[0],p[p.length-1]]}
function simplify(p,e){
  if(p.length<4)return p;
  /* cerrar: partir por el punto más lejano al inicio */
  let fi=0,fd=0;for(let i=1;i<p.length;i++){const d=Math.hypot(p[i][0]-p[0][0],p[i][1]-p[0][1]);if(d>fd){fd=d;fi=i}}
  const a=dp(p.slice(0,fi+1),e),b=dp(p.slice(fi).concat([p[0]]),e);
  let r=a.slice(0,-1).concat(b.slice(0,-1));
  /* quitar vértices casi colineales */
  let ch=true;while(ch&&r.length>3){ch=false;for(let i=0;i<r.length;i++){const A=r[(i-1+r.length)%r.length],B=r[i],C=r[(i+1)%r.length];if(dseg(B,A,C)<e*0.8){r.splice(i,1);ch=true;break}}}
  return r;
}
function offset(p,d){
  const n=p.length,o=[];
  for(let i=0;i<n;i++){
    const A=p[(i-1+n)%n],B=p[i],C=p[(i+1)%n];
    let e1=[B[0]-A[0],B[1]-A[1]],e2=[C[0]-B[0],C[1]-B[1]];const l1=Math.hypot(...e1)||1,l2=Math.hypot(...e2)||1;
    /* normal exterior para polígono antihorario en coordenadas de pantalla (y hacia abajo) */
    const n1=[e1[1]/l1,-e1[0]/l1],n2=[e2[1]/l2,-e2[0]/l2];
    let mx=n1[0]+n2[0],my=n1[1]+n2[1];const ml=Math.hypot(mx,my);
    if(ml<1e-6){o.push([B[0]+n1[0]*d,B[1]+n1[1]*d]);continue}
    mx/=ml;my/=ml;const c=mx*n1[0]+my*n1[1];const k=Math.min(d/Math.max(c,0.35),d*2.5);
    o.push([B[0]+mx*k,B[1]+my*k]);
  }
  return o;
}
function convex(p){const s=p.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lo=[],up=[];for(const q of s){while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],q)<=0)lo.pop();lo.push(q)}
  for(let i=s.length-1;i>=0;i--){const q=s[i];while(up.length>1&&cr(up[up.length-2],up[up.length-1],q)<=0)up.pop();up.push(q)}
  return lo.slice(0,-1).concat(up.slice(0,-1))}
function minRect(h){let best={area:Infinity,aspect:1};const n=h.length;if(n<3)return {area:0,aspect:1};
  for(let i=0;i<n;i++){const a=h[i],b=h[(i+1)%n];const L=Math.hypot(b[0]-a[0],b[1]-a[1])||1;const ux=(b[0]-a[0])/L,uy=(b[1]-a[1])/L;
    let a0=Infinity,a1=-Infinity,b0=Infinity,b1=-Infinity;for(const q of h){const s=q[0]*ux+q[1]*uy,t=-q[0]*uy+q[1]*ux;if(s<a0)a0=s;if(s>a1)a1=s;if(t<b0)b0=t;if(t>b1)b1=t}
    const w=a1-a0,hh=b1-b0,ar=w*hh;if(ar<best.area)best={area:ar,aspect:Math.max(w,hh)/Math.max(1e-6,Math.min(w,hh))}}
  return best}
/* dividir un polígono simple con una recta que pasa por a y b */
function splitPoly(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1];const side=q=>(q[0]-a[0])*dy-(q[1]-a[1])*dx;
  const L=[],R=[];let cuts=0;
  for(let i=0;i<p.length;i++){const P=p[i],Q=p[(i+1)%p.length],sp=side(P),sq=side(Q);
    if(sp>=0)L.push(P);if(sp<=0)R.push(P);
    if((sp>0&&sq<0)||(sp<0&&sq>0)){const t=sp/(sp-sq),X=[P[0]+(Q[0]-P[0])*t,P[1]+(Q[1]-P[1])*t];L.push(X);R.push(X);cuts++}}
  if(cuts!==2||L.length<3||R.length<3)return null;return [L,R]}


if(typeof self!=='undefined'&&typeof window==='undefined'&&typeof importScripts==='function'){
  /* uso dentro de un Web Worker: el análisis no congela la ventana */
  self.onmessage=e=>{const d=e.data,prog=(p,t)=>self.postMessage({type:'progress',p,t});
    try{const res=d.kind==='vector'?polygonize(d.segs,d.opts,prog):detectLots(d.px,d.w,d.h,d.opts,prog);
      self.postMessage({type:'done',id:d.id,res:res.map(r=>({pts:r.pts,area:r.area,ok:r.ok,why:r.why,conf:r.conf,dup:!!r.dup})),diag:res.diag})}
    catch(err){self.postMessage({type:'error',id:d.id,msg:String(err&&err.message||err)})}};
}
