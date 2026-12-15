/* Detección semiautomática de lotes (JS puro, sin dependencias).
   Entrada: RGBA (Uint8ClampedArray), ancho, alto, opciones.
   Salida: candidatos con contorno en píxeles de esa imagen + métricas y motivos. */
function detectLots(px,W,H,o){
  o=Object.assign({hMin:20,hMax:52,sMin:0.38,vMin:0.3,gap:1,minFrac:0.00012,roi:null,ref:null,refTol:60,dark:true},o||{});
  const N=W*H,line=new Uint8Array(N),white=new Uint8Array(N);
  for(let i=0,j=0;i<N;i++,j+=4){
    const r=px[j],g=px[j+1],b=px[j+2],mx=Math.max(r,g,b),mn=Math.min(r,g,b),v=mx/255,s=mx?(mx-mn)/mx:0;
    if(mx-mn<20&&mn>225)white[i]=1;
    let L=0;
    if(o.ref){const d=Math.abs(r-o.ref[0])+Math.abs(g-o.ref[1])+Math.abs(b-o.ref[2]);L=d<=o.refTol}
    else if(s>=o.sMin&&v>=o.vMin){let h;const c=mx-mn;if(mx===r)h=60*(((g-b)/c)%6);else if(mx===g)h=60*((b-r)/c+2);else h=60*((r-g)/c+4);if(h<0)h+=360;L=h>=o.hMin&&h<=o.hMax}
    if(!L&&o.dark&&v<0.22)L=1; /* marco negro del plano */
    line[i]=L?1:0;
  }
  /* cierre de huecos: dilatación cuadrada separable de radio gap */
  let m=line;
  if(o.gap>0){const t=new Uint8Array(N),u=new Uint8Array(N),R=o.gap;
    for(let y=0;y<H;y++){const b=y*W;for(let x=0;x<W;x++){let f=0;for(let k=-R;k<=R&&!f;k++){const xx=x+k;if(xx>=0&&xx<W&&m[b+xx])f=1}t[b+x]=f}}
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){let f=0;for(let k=-R;k<=R&&!f;k++){const yy=y+k;if(yy>=0&&yy<H&&t[yy*W+x])f=1}u[y*W+x]=f}
    m=u}
  /* fuera de la región de interés cuenta como borde */
  const roi=o.roi;
  /* componentes conexas (4-vecinos) de lo que no es línea */
  const lab=new Int32Array(N);const comps=[];const st=new Int32Array(N);let id=0;
  for(let s0=0;s0<N;s0++){
    if(m[s0]||lab[s0])continue;
    id++;let sp=0;st[sp++]=s0;lab[s0]=id;
    let a=0,minx=W,miny=H,maxx=0,maxy=0,edge=false,wh=0,out=false;
    while(sp){const p=st[--sp],x=p%W,y=(p-x)/W;a++;wh+=white[p];
      if(x<minx)minx=x;if(x>maxx)maxx=x;if(y<miny)miny=y;if(y>maxy)maxy=y;
      if(x===0||y===0||x===W-1||y===H-1)edge=true;
      if(roi&&(x<roi[0]||y<roi[1]||x>roi[2]||y>roi[3]))out=true;
      if(x>0){const q=p-1;if(!m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}
      if(x<W-1){const q=p+1;if(!m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}
      if(y>0){const q=p-W;if(!m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}
      if(y<H-1){const q=p+W;if(!m[q]&&!lab[q]){lab[q]=id;st[sp++]=q}}
    }
    comps.push({id,a,minx,miny,maxx,maxy,edge,wh,out,start:s0});
  }
  const minA=Math.max(25,o.minFrac*N);
  const keep=comps.filter(c=>!c.edge&&!c.out&&c.a>=minA);
  const off=o.gap+1.2; /* devolver el borde al centro de la línea */
  const res=keep.map(c=>{
    let pts=trace(lab,W,H,c.id,c.start);
    pts=simplify(pts,Math.max(1.2,0.012*Math.sqrt(c.a)));
    if(pts.length<3)return null;
    if(sarea(pts)<0)pts.reverse();
    pts=offset(pts,off);
    const A=Math.abs(sarea(pts)),hull=convex(pts),HA=Math.abs(sarea(hull)),mr=minRect(hull);
    return {pts,area:A,rect:A/(mr.area||1),solid:A/(HA||1),aspect:mr.aspect,white:c.wh/c.a,n:pts.length};
  }).filter(Boolean);
  /* recomendación */
  const good=res.filter(r=>r.rect>0.8).map(r=>r.area).sort((a,b)=>a-b);
  const med=good.length?good[Math.floor(good.length/2)]:(res.map(r=>r.area).sort((a,b)=>a-b)[Math.floor(res.length/2)]||1);
  for(const r of res){
    const why=[];
    if(r.area>4*med)why.push('Muy grande: puede ser una manzana, un terreno exterior o varios lotes unidos');
    if(r.area<0.2*med)why.push('Muy pequeño para ser un lote');
    if(r.aspect>6)why.push('Muy alargado: puede ser una calle o franja');
    if(r.rect<0.72||r.solid<0.85)why.push('Forma irregular');
    if(r.white>0.12)why.push('Cruza la franja blanca: revisa si son varios lotes');
    if(r.n>10)why.push('Muchos vértices');
    r.why=why;r.ok=why.length===0;r.med=med;
  }
  return res;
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

