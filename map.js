// Minimap (top right) and the full map (M, click the minimap, or the View button).
// North is up. The terrain picture and the roads are drawn once and reused.
const GameMap=(()=>{
const {min,max,abs,hypot,floor,PI,sin,cos,atan2}=Math;
const EXT={x0:-5600,x1:6500,z0:-5400,z1:5400};                    // metres shown on the full map
const SC=.2;                                                      // pixels per metre in the stored picture
let P,height,base=null,cityDone=false,last=0,mini,full,view,open=false,zoom=1,cx=0,cz=0,drag=null,me=null,cars=[];
const api={get open(){return open}};
const W=Math.round((EXT.x1-EXT.x0)*SC),H=Math.round((EXT.z1-EXT.z0)*SC),X=x=>(x-EXT.x0)*SC,Z=z=>(z-EXT.z0)*SC;
const el=(tag,css,parent)=>{const e=document.createElement(tag);e.style.cssText=css;(parent||document.body).append(e);return e};
// terrain shaded from the same height function the world is built from
function terrain(g){const step=40,w=Math.ceil((EXT.x1-EXT.x0)/step),h=Math.ceil((EXT.z1-EXT.z0)/step),c=document.createElement('canvas');c.width=w;c.height=h;
 const x=c.getContext('2d'),img=x.createImageData(w,h),ys=new Float32Array(w*h);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++)ys[j*w+i]=height(EXT.x0+i*step,EXT.z0+j*step).h;
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const k=j*w+i,y=ys[k],dx=ys[j*w+min(i+1,w-1)]-ys[j*w+max(i-1,0)],dz=ys[min(j+1,h-1)*w+i]-ys[max(j-1,0)*w+i],
   light=max(.45,min(1.25,1+(dx+dz)/110)),t=max(0,min(1,(y-40)/340));
  // green valleys, brown ridges, snow on the summits
  let r=58+t*92,gr=92+t*28,b=52+t*40;if(y>430){const s=min(1,(y-430)/170);r+=(196-r)*s;gr+=(202-gr)*s;b+=(212-b)*s}
  img.data.set([r*light,gr*light,b*light,255],k*4)}
 x.putImageData(img,0,0);g.drawImage(c,0,0,w*step*SC,h*step*SC)}
function line(g,pts,width,color,close){g.strokeStyle=color;g.lineWidth=width;g.lineJoin=g.lineCap='round';g.beginPath();pts.forEach((p,i)=>i?g.lineTo(X(p[0]),Z(p[1])):g.moveTo(X(p[0]),Z(p[1])));if(close)g.closePath();g.stroke()}
function roads(g){const loop=[];for(let i=0;i<P.length;i+=8)loop.push([P[i].x,P[i].z]);line(g,loop,7,'#1b1f26',true);line(g,loop,3.6,'#f2f2f2',true)}
const DIST={downtown:'#6b7385',commercial:'#8a7b6a',residential:'#8b8578',industrial:'#6d6a66',park:'#4f7a3d'};
function city(g){const grid=City.grid();if(!grid)return;cityDone=true;const {x0,z0,cs,n}=grid,size=n*cs+14;
 for(const l of City.links){line(g,l.pts,8,'#1b1f26');line(g,l.pts,4,'#ffd166')}
 g.fillStyle='#2b2f36';g.fillRect(X(x0),Z(z0),size*SC,size*SC);
 for(let i=0;i<n;i++)for(let j=0;j<n;j++){g.fillStyle=DIST[grid.districts[i+'_'+j]]||'#888';g.fillRect(X(x0+i*cs+14),Z(z0+j*cs+14),(cs-14)*SC,(cs-14)*SC)}
 // building footprints, from the city's skyline list
 g.fillStyle='#e7e3da';for(const b of City.footprints())g.fillRect(X(b[0]),Z(b[1]),(b[2]-b[0])*SC,(b[3]-b[1])*SC)}
function build(){base=document.createElement('canvas');base.width=W;base.height=H;const g=base.getContext('2d');terrain(g);roads(g);city(g)}

function arrow(g,x,y,yaw,r){g.save();g.translate(x,y);g.rotate(PI-yaw);g.fillStyle='#ff8a2a';g.strokeStyle='#fff';g.lineWidth=r/5;g.beginPath();g.moveTo(0,-r);g.lineTo(r*.68,r*.8);g.lineTo(0,r*.38);g.lineTo(-r*.68,r*.8);g.closePath();g.stroke();g.fill();g.restore()}
// draw the part of the world centred on (x,z) at `k` pixels per metre
function paint(g,w,h,x,z,k,dot){g.setTransform(1,0,0,1,0,0);g.fillStyle='#26331f';g.fillRect(0,0,w,h);
 const s=k/SC;g.imageSmoothingEnabled=true;g.drawImage(base,w/2-X(x)*s,h/2-Z(z)*s,W*s,H*s);
 g.fillStyle='#4fd0ff';for(const c of cars){const px=w/2+(c.x-x)*k,py=h/2+(c.z-z)*k;if(px>0&&py>0&&px<w&&py<h){g.beginPath();g.arc(px,py,dot,0,7);g.fill()}}
 if(me)arrow(g,w/2+(me.x-x)*k,h/2+(me.z-z)*k,me.yaw,dot*3.2)}
function label(g,text,x,z,k,w,h,size){const px=w/2+(x-cx)*k,py=h/2+(z-cz)*k;g.font='600 '+size+'px system-ui';g.textAlign='center';g.lineWidth=size/4;g.strokeStyle='#000b';g.fillStyle='#fff';g.strokeText(text,px,py);g.fillText(text,px,py)}
function fitScale(){return min(view.width/(EXT.x1-EXT.x0),view.height/(EXT.z1-EXT.z0))}
function paintFull(){if(!base)return;const r=view.getBoundingClientRect(),d=min(devicePixelRatio,2);if(view.width!=Math.round(r.width*d)||view.height!=Math.round(r.height*d)){view.width=Math.round(r.width*d);view.height=Math.round(r.height*d)}
 const g=view.getContext('2d'),w=view.width,h=view.height,k=fitScale()*zoom;paint(g,w,h,cx,cz,k,3*d);
 const grid=City.grid(),F=13*d;
 if(grid){const mid=grid.x0+grid.n*grid.cs/2;label(g,'CITY',mid,grid.z0-120,k,w,h,F*1.4);
  if(zoom>2){const seen={downtown:[3,3],commercial:[6,2],residential:[1,1],industrial:[7,6],park:[2,4]};
   for(const [name,[i,j]] of Object.entries(seen))label(g,name.toUpperCase(),grid.x0+(i+.5)*grid.cs,grid.z0+(j+.5)*grid.cs,k,w,h,F)}}
 label(g,'MOUNTAINS',0,0,k,w,h,F*1.4);label(g,'Ridge Loop road',0,-4150,k,w,h,F);
 label(g,'N',cx,cz-(h/2-22*d)/k,k,w,h,F*1.2)}
function centre(){if(me){cx=me.x;cz=me.z}}
api.init=(road,heightFn)=>{P=road;height=heightFn;
 mini=el('canvas','position:fixed;right:16px;top:16px;width:190px;height:190px;border-radius:50%;border:2px solid #fff8;background:#26331f;cursor:pointer;box-shadow:0 2px 10px #0008');mini.width=mini.height=380;mini.title='Open the map (M)';mini.onclick=()=>act('map');
 full=el('div','position:fixed;inset:0;display:none;flex-direction:column;background:#0f1722;z-index:6');
 const bar=el('div','display:flex;gap:8px;align-items:center;padding:8px 12px;flex-wrap:wrap',full);
 el('b','margin-right:auto',bar).textContent='Map';
 const button=(text,fn)=>{const b=el('button','font-size:14px;padding:6px 14px',bar);b.textContent=text;b.onclick=e=>{fn();paintFull()}};
 button('Zoom in',()=>zoom=min(12,zoom*1.6));button('Zoom out',()=>zoom=max(1,zoom/1.6));button('My position',()=>{centre();zoom=max(zoom,4)});button('Whole map',()=>{zoom=1;cx=(EXT.x0+EXT.x1)/2;cz=(EXT.z0+EXT.z1)/2});
 const close=el('button','font-size:14px;padding:6px 14px',bar);close.textContent='Close';close.onclick=()=>act('go');
 view=el('canvas','flex:1;min-height:0;width:100%;touch-action:none;cursor:grab',full);
 el('div','padding:6px 12px;opacity:.75',full).textContent='Orange arrow: you · blue dots: traffic · yellow: roads into the city · drag to move, scroll to zoom';
 view.onpointerdown=e=>{drag=[e.clientX,e.clientY];view.setPointerCapture(e.pointerId)};
 view.onpointerup=view.onpointercancel=()=>drag=null;
 view.onpointermove=e=>{if(!drag)return;const k=fitScale()*zoom/min(devicePixelRatio,2);cx-=(e.clientX-drag[0])/k;cz-=(e.clientY-drag[1])/k;drag=[e.clientX,e.clientY];paintFull()};
 view.addEventListener('wheel',e=>{e.preventDefault();zoom=max(1,min(12,zoom*(e.deltaY<0?1.2:1/1.2)));paintFull()},{passive:false});
 addEventListener('resize',()=>open&&paintFull())};
api.show=on=>{if(on===open)return;open=on;full.style.display=on?'flex':'none';mini.style.display=on?'none':'';
 if(on){if(!base)build();zoom=1;cx=(EXT.x0+EXT.x1)/2;cz=(EXT.z0+EXT.z1)/2;paintFull()}};
api.draw=(S,traffic,now)=>{me=S;cars=traffic;if(open||now-last<66)return;last=now;
 if(!base){if(!City.grid()||now<1500)return;build()}
 if(!cityDone&&City.grid())city(base.getContext('2d'));
 const g=mini.getContext('2d');paint(g,380,380,S.x,S.z,.55,4.5);
 g.fillStyle='#fff';g.font='600 26px system-ui';g.textAlign='center';g.fillText('N',190,30)};
return api})();
