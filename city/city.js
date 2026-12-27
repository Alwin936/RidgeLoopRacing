// City module: connector roads, terrain hooks, asset cache, chunk streaming, LOD, collisions.
// Data: map.json (layout + radii), registry.json (asset IDs), chunks/<i>_<j>.json.
// Uses the game's globals: T (THREE), scene, cam, maples, flatG, card, fit.
const City=(()=>{
const {min,max,abs,hypot,floor,PI,sin,cos,sqrt}=Math,cl=(v,a,b)=>max(a,min(b,v)),sm=t=>{t=cl(t,0,1);return t*t*(3-2*t)};
const RW=14,chunks=new Map(),cache=new Map(),links=[],api={posts:[],boxes:[],links,stats:{built:0,dropped:0}};
let cfg,reg,CS,N,X0,Z0,Y,END,P,SL,M,G,ready=false,tick=0,clock=0,sky=null;

/* ---------- geometry of the map (used by physics and terrain) ---------- */
const rectD=(x,z)=>hypot(max(X0-x,0,x-X0-END),max(Z0-z,0,z-Z0-END));
const key=(x,z)=>floor((x-X0)/CS)+'_'+floor((z-Z0)/CS);
// height of the mountain road surface near sample k0, and the sideways distance from its centre
function roadAt(x,z,k0){const n=P.length;let best=1e18,k=0;for(let o=-40;o<=40;o++){const i=(k0+o+n)%n,d=(P[i].x-x)**2+(P[i].z-z)**2;if(d<best){best=d;k=i}}
 const p=P[k],dx=x-p.x,dz=z-p.z,f=(dx*p.tx+dz*p.tz)/SL[k],lat=dx*p.tz-dz*p.tx;return{y:p.y+(P[(k+1)%n].y-p.y)*f+cl(lat,-9,9)*p.bank,lat:abs(lat)}}
const roadY=(x,z,k0)=>roadAt(x,z,k0).y;
function linkY(l,x,z,s){const profile=l.y0+(Y-l.y0)*sm(s/l.L);if(s>=40)return profile;const r=roadY(x,z,l.from);return r+(profile-r)*sm(s/40)}
function makeLink(c){const p=P[c.from],side=p.tz>0?1:-1,nx=side*p.tz,nz=-side*p.tx,A=[p.x+nx*7.4,p.z+nz*7.4],B=[X0,c.z],
 Q=[A,[A[0]+nx*c.h[0],A[1]+nz*c.h[0]],[B[0]-c.h[1],B[1]],B],at=t=>{const u=1-t;return[0,1].map(k=>u*u*u*Q[0][k]+3*u*u*t*Q[1][k]+3*u*t*t*Q[2][k]+t*t*t*Q[3][k])};
 const fine=[...Array(801)].map((_,i)=>at(i/800)),pts=[[...fine[0],0]];let s=0,next=5;
 for(let i=1;i<fine.length;i++){s+=hypot(fine[i][0]-fine[i-1][0],fine[i][1]-fine[i-1][1]);if(s>=next||i==800){pts.push([...fine[i],s]);next=s+5}}
 const xs=pts.map(q=>q[0]),zs=pts.map(q=>q[1]);
 return{from:c.from,z:c.z,pts,L:s,y0:roadY(A[0],A[1],c.from),box:[min(...xs),min(...zs),max(...xs),max(...zs)]}}
// nearest connector within `reach` metres: {e: distance, s: distance along, l, dx, dz}
function near(x,z,reach){let best=null,e=reach;for(const l of links){const b=l.box;if(x<b[0]-reach||z<b[1]-reach||x>b[2]+reach||z>b[3]+reach)continue;
 for(let i=1;i<l.pts.length;i++){const a=l.pts[i-1],c=l.pts[i],vx=c[0]-a[0],vz=c[1]-a[1],len=vx*vx+vz*vz;if(!len)continue;
  const t=cl(((x-a[0])*vx+(z-a[1])*vz)/len,0,1),d=hypot(x-a[0]-vx*t,z-a[1]-vz*t);
  if(d<e){e=d;best={e:d,s:a[2]+(c[2]-a[2])*t,l,dx:vx/sqrt(len),dz:vz/sqrt(len),x:a[0]+vx*t,z:a[1]+vz*t}}}}
 return best}
// terrain shaping: flat under the city, graded beside connectors, untouched under the mountain road
api.flat=(x,z,h,dRoad)=>{if(!ready)return h;const d=rectD(x,z);
 if(d<400)h+=(Y-.6-h)*(d<14?1:(1-sm((d-14)/386))*sm((dRoad-20)/70));
 if(dRoad>18){const n=near(x,z,80);if(n){const b=linkY(n.l,x,z,n.s)-.8;h=b+(h-b)*sm((n.e-13)/60)}}return h};
api.blocked=(x,z)=>ready&&(rectD(x,z)<25||!!near(x,z,22));
api.ground=(x,z)=>{if(!ready)return null;const d=rectD(x,z);
 if(!d){const lx=(x-X0)%CS,lz=(z-Z0)%CS;if(x>=X0+N*CS||z>=Z0+N*CS||lx<RW||lz<RW)return Y;return Y+.15*cl(min(lx-RW,lz-RW,CS-lx,CS-lz)/.4,0,1)}
 const n=near(x,z,12);if(n&&n.s<40&&roadAt(x,z,n.l.from).lat<=7.6)return null; // the mountain road owns its own surface
 if(n)return linkY(n.l,x,z,n.s)-max(0,n.e-7)*.14;
 return d<14?Y-.6*d/14:null};
api.paved=(x,z)=>ready&&(!!near(x,z,7.5)||(!rectD(x,z)&&cfg.districts[key(x,z)]!='park'));
api.name=(x,z)=>ready&&!rectD(x,z)?(cfg.districts[key(x,z)]||''):'';

/* ---------- asset loading and caching ---------- */
const bytes=b=>Uint8Array.from(atob(b),c=>c.charCodeAt(0)).buffer;
async function get(p){if(window.CITY_DATA){const v=CITY_DATA[p];return typeof v=='string'?new Response(new Blob([bytes(v)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():v}
 const r=await fetch('city/'+p);if(!r.ok)throw Error(p+' '+r.status);return p.endsWith('json')?r.json():r.arrayBuffer()}
const once=(k,make)=>{let p=cache.get(k);if(!p)cache.set(k,p=make());return p};
function canvas(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'));const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=8;return t}
const image=url=>once(url,async()=>{const buf=await get(url),img=new Image();img.src=URL.createObjectURL(new Blob([buf],{type:'image/webp'}));await img.decode();
 const t=new THREE.Texture(img);t.encoding=THREE.sRGBEncoding;t.anisotropy=4;t.needsUpdate=true;return t});
const gltf=url=>once(url,()=>get(url).then(buf=>new Promise((ok,no)=>new THREE.GLTFLoader().parse(buf,'',g=>{
 g.scene.traverse(o=>{if(o.isLine||o.isPoints)o.visible=false;if(!o.isMesh)return;const a=o.geometry.attributes;for(const k in a)if(!a[k])o.geometry.deleteAttribute(k);
  o.geometry.deleteAttribute('tangent');const m=o.material;m.normalMap=null;m.vertexTangents=false;if(!a.normal)m.flatShading=true;m.metalness=min(m.metalness,.3);m.roughness=max(m.roughness,.55);m.side=THREE.DoubleSide;m.needsUpdate=true});
 ok(g.scene)},no))));

/* ---------- procedural materials and props ---------- */
function speckle(g,w,h,base,n){g.fillStyle=base;g.fillRect(0,0,w,h);for(let i=0;i<n;i++){g.fillStyle=Math.random()<.5?'#0001':'#fff1';g.fillRect(Math.random()*w,Math.random()*h,2,2)}}
const roadTex=cross=>canvas(128,1024,g=>{speckle(g,128,1024,'#585b60',9000);g.fillStyle='#d8d8d8';g.fillRect(7,0,2,1024);g.fillRect(119,0,2,1024);
 g.fillStyle='#d9a829';g.fillRect(61,0,2,1024);g.fillRect(66,0,2,1024);if(cross){g.fillStyle='#ddd';for(const y of[8,976])for(let x=14;x<116;x+=14)g.fillRect(x,y,7,40);g.fillRect(9,963,52,6);g.fillRect(67,55,52,6)}});
const std=(color,o)=>new THREE.MeshStandardMaterial(Object.assign({color,roughness:.85},o));
const flat=(color,o)=>std(color,Object.assign({side:THREE.DoubleSide},o));
function setup(){
 const rib=canvas(256,64,g=>{speckle(g,256,64,'#c4c4c4',500);g.fillStyle='#8a8a8a';for(let x=0;x<256;x+=8)g.fillRect(x,0,3,64)});
 const paving=canvas(512,512,g=>{speckle(g,512,512,'#a9a7a2',6000);g.fillStyle='#0003';for(let i=0;i<512;i+=12){g.fillRect(i,0,1,512);g.fillRect(0,i,512,1)}});
 const under=canvas(256,256,g=>{g.fillStyle='#807e79';g.fillRect(0,0,256,256);g.fillStyle='#585b60';g.fillRect(0,0,256,28);g.fillRect(0,0,28,256);g.fillStyle='#d9a829';g.fillRect(28,13,228,2);g.fillRect(13,28,2,228)});
 under.wrapS=under.wrapT=THREE.RepeatWrapping;
 const over=(m,u)=>Object.assign(m,{polygonOffset:true,polygonOffsetFactor:-u,polygonOffsetUnits:-u});
 M={road:over(std(0xffffff,{map:roadTex(true)}),1),link:over(flat(0xffffff,{map:roadTex(false)}),4),cross:over(std(0xffffff,{map:canvas(128,128,g=>speckle(g,128,128,'#585b60',150))}),1),dirt:flat(0x6d6253,{roughness:1}),
  under:std(0xffffff,{map:under}),walk:std(0xffffff,{map:paving}),
  plaza:over(std(0xffffff,{map:canvas(256,256,g=>speckle(g,256,256,'#74726d',5000))}),2),yard:over(std(0xffffff,{map:canvas(256,256,g=>speckle(g,256,256,'#55575a',5000))}),2),
  lawn:over(std(0x55762f,{roughness:1}),2),water:over(std(0x2f5f72,{roughness:.08,metalness:.65}),3),path:over(std(0xffffff,{map:paving}),3),
  metal:std(0x454b52,{metalness:.7,roughness:.4}),wood:std(0x7a4f2b),shed:std(0xffffff,{map:rib}),roof:std(0x60666d),tank:std(0xffffff,{metalness:.4,roughness:.5}),
  stone:std(0xcfc8b8),brick:std(0x9a5a45),stripe:std(0xb8352a),glass:std(0x9fc4d4,{metalness:.6,roughness:.15,transparent:true,opacity:.45}),
  lamp:std(0xfff4d0,{emissive:0xffe9a8}),
  // signal lamps skip tone mapping so their colours stay strong
  ...Object.fromEntries([0,1].flatMap(k=>[['r'+k,0xff1408],['a'+k,0xffa000],['g'+k,0x00e85a]].map(([n,c])=>[n,std(0x000000,{emissive:c,toneMapped:false})])))};
 G={box:new THREE.BoxGeometry(1,1,1).translate(0,.5,0),cyl:new THREE.CylinderGeometry(.5,.5,1,12).translate(0,.5,0),
  cone:new THREE.CylinderGeometry(.08,.5,1,4).translate(0,.5,0),plane:new THREE.PlaneGeometry(1,1).rotateX(-PI/2)};}
// merge primitives that share a material, so each prop costs as few draw calls as possible
function prop(list){const by=new Map();for(const [m,w,h,d,x,y,z,g] of list){const geo=(g||G.box).clone().toNonIndexed().scale(w,h,d).translate(x,y,z);(by.get(m)||by.set(m,[]).get(m)).push(geo)}
 return[...by].map(([m,gs])=>{const out=new THREE.BufferGeometry();for(const n of['position','normal','uv']){const size=gs[0].attributes[n].itemSize,v=new Float32Array(gs.reduce((s,g)=>s+g.attributes[n].count*size,0));let o=0;for(const g of gs){v.set(g.attributes[n].array,o);o+=g.attributes[n].array.length}out.setAttribute(n,new THREE.BufferAttribute(v,size))}return[out,m]})}
function procedural(id,r){const t=r&&r.type;
 if(t=='warehouse')return prop([[M.shed,44,9,26,0,0,0],[M.roof,45,2,27,0,9,0],[M.metal,6,5,.3,-10,0,13],[M.metal,6,5,.3,8,0,13],[M.lamp,1,.3,.2,-1,5.4,13.1]]);
 if(t=='tank')return prop([[M.tank,10,13,10,0,0,0,G.cyl],[M.roof,8,1,8,0,13,0,G.cyl],[M.metal,.3,13,.3,5.1,0,0]]);
 if(t=='chimney')return prop([[M.brick,6,55,6,0,0,0,G.cyl],[M.stripe,6.2,4,6.2,0,44,0,G.cyl],[M.stripe,6.2,4,6.2,0,51,0,G.cyl]]);
 if(t=='monument')return prop([[M.stone,14,1.2,14,0,0,0],[M.stone,10,1.2,10,0,1.2,0],[M.stone,6,4,6,0,2.4,0],[M.stone,4.5,52,4.5,0,6.4,0,G.cone],[M.lamp,.6,1.4,.6,0,58.4,0]]);
 if(id=='lamp')return prop([[M.metal,.22,7,.22,0,0,0,G.cyl],[M.metal,2.2,.12,.12,-1.1,6.9,0],[M.lamp,.6,.14,.3,-2,6.78,0]]);
 if(id=='signal0'||id=='signal1'){const k=id.slice(6),lamps=(x,y,z,d)=>['r','a','g'].map((c,n)=>[M[c+k],d,d,.05,x,y-n*d*1.5,z]);
  // pole on the far right corner, arm reaching over the lane, lamps facing the traffic they control
  return prop([[M.metal,.22,5.7,.22,0,0,0,G.cyl],[M.metal,5,.14,.14,-2.5,5.5,0],[M.metal,.54,1.55,.3,-4.9,4.15,0],...lamps(-4.9,5.22,.17,.36),
   [M.metal,.42,1.2,.28,0,2.65,.16],...lamps(0,3.48,.31,.27)])}
 if(id=='bench')return prop([[M.wood,1.8,.1,.55,0,.45,0],[M.wood,1.8,.5,.08,0,.55,-.28],[M.metal,.1,.45,.5,-.75,0,0],[M.metal,.1,.45,.5,.75,0,0]]);
 if(id=='bin')return prop([[M.metal,.6,1,.6,0,0,0,G.cyl]]);
 if(id=='hydrant')return prop([[M.stripe,.32,.7,.32,0,0,0,G.cyl],[M.stripe,.55,.16,.18,0,.4,0],[M.stripe,.24,.18,.24,0,.7,0,G.cyl]]);
 if(id=='busstop')return prop([[M.metal,4,.12,1.6,0,2.5,0],[M.metal,.1,2.5,.1,-1.9,0,-.7],[M.metal,.1,2.5,.1,1.9,0,-.7],[M.glass,3.8,2,.05,0,.35,-.72],[M.wood,2.6,.1,.4,0,.5,-.45]]);
 const text=id.slice(5),plate=std(0xffffff,{map:canvas(512,128,g=>{g.fillStyle='#14523a';g.fillRect(0,0,512,128);g.strokeStyle='#fff';g.lineWidth=6;g.strokeRect(8,8,496,112);g.fillStyle='#fff';g.textAlign='center';g.font='bold 52px system-ui';g.fillText(text,256,82,470)})});
 return prop([[M.metal,.12,3,.12,0,0,0],[plate,3.4,.85,.08,0,2.55,0]])}
// box with the four facades and roof baked from the real model (used far away)
function impostor(size,map){const [w,h,d]=size,geo=new THREE.BoxGeometry(w,h,d).translate(0,h/2,0),uv=geo.attributes.uv,cell=[[0,0],[1,0],[0,1],[0,1],[2,0],[3,0]];
 for(let f=0;f<6;f++)for(let v=0;v<4;v++){const i=f*4+v,[c,r]=cell[f];uv.setXY(i,(c+uv.getX(i)*.996+.002)/4,(1-r+uv.getY(i)*.996+.002)/2)}
 return[[geo,std(0xffffff,{map}),new THREE.Matrix4]]}
const I=new THREE.Matrix4;
// what is drawn far away (cheap) and, separately, close up
const farAsset=id=>once('far:'+id,async()=>{const r=reg[id];
 if(r.far)return{size:r.size,parts:impostor(r.size,await image(r.far))};
 if(r.type=='round'){const [w,h]=r.size,R=w/2,wall=new THREE.CylinderGeometry(R,R,h,24,1,true).translate(0,h/2,0),roof=new THREE.CircleGeometry(R,24).rotateX(-PI/2).translate(0,h,0);
  return{size:r.size,parts:[[wall,std(0xffffff,{map:await image(r.map),side:THREE.DoubleSide}),I],[roof,M.roof,I],...prop([[M.roof,9,3,9,0,h,0,G.cyl]]).map(([g,m])=>[g,m,I])]}}
 if(r.type)return{size:r.size,parts:procedural(id,r).map(([g,m])=>[g,m,I])};
 // either a named model inside a shared file, or a whole file scaled to the given height
 const root=await gltf(r.url),node=r.node?root.getObjectByName(r.node).clone():fit(root.clone(),r.height,0,'y');if(r.node)node.position.set(0,0,0);node.updateMatrixWorld(true);const parts=[];
 node.traverse(o=>{if(o.isMesh&&o.visible)parts.push([o.geometry,o.material,o.matrixWorld.clone()])});return{size:r.size,parts}});
const asset=id=>once('near:'+id,async()=>{const r=reg[id];
 if(r&&r.far){const root=fit((await gltf(r.url)).clone(),r.height,0,'y'),parts=[];root.updateMatrixWorld(true);
  root.traverse(o=>{if(!o.isMesh||!o.visible)return;const b=new THREE.Box3().setFromObject(o);if(b.max.y-b.min.y>.3)parts.push([o.geometry,o.material,o.matrixWorld.clone()])});
  return{size:r.size,hi:parts,lo:(await farAsset(id)).parts,solid:1,round:r.round}}
 if(r)return Object.assign({},await farAsset(id),{solid:r.solid,round:r.round});
 if(id=='tree'){const leaf=new THREE.MeshBasicMaterial({map:card.map,side:THREE.DoubleSide,alphaTest:.4,toneMapped:false});
  return{hi:maples.map(([im,base])=>[im.geometry,im.material.clone(),base]),lo:[[flatG,leaf,I]]}}
 if(id=='bush')return{hi:bushParts};                    // only drawn in nearby blocks
 return{detail:procedural(id).map(([g,m])=>[g,m,I])}});

/* ---------- chunks ---------- */
const o3=new THREE.Object3D,m4=new THREE.Matrix4,col=new THREE.Color,ZERO=new THREE.Matrix4().makeScale(0,0,0);
const place=([,x,z,r,s],ox,oz,y)=>{o3.position.set(ox+x,y,oz+z);o3.rotation.set(0,r*PI/180,0);o3.scale.setScalar(s);o3.updateMatrix();return o3.matrix};
function instances(group,[geo,m,base],list,ox,oz,y){const im=new THREE.InstancedMesh(geo,m,list.length);
 list.forEach((it,k)=>{im.setMatrixAt(k,m4.multiplyMatrices(place(it,ox,oz,y),base));im.setColorAt(k,col.set(it[5]||'#ffffff'))});
 im.frustumCulled=false;im.receiveShadow=true;group.add(im)}
function slab(group,m,w,d,x,y,z,turn){const me=new THREE.Mesh(G.plane,m);me.scale.set(w,1,d);me.rotation.y=turn?PI/2:0;me.position.set(x,y,z);me.receiveShadow=true;group.add(me)}
async function build(c){
 const data=await get(`chunks/${c.i}_${c.j}.json`),ids=[...new Set(data.items.map(a=>a[0]))],assets=await Promise.all(ids.map(asset));if(c.dead)return;
 const ox=X0+c.i*CS,oz=Z0+c.j*CS,g=new THREE.Group(),block=CS-RW,mid=RW+block/2,d=data.district;
 const [main,hi,lo,detail]=[0,1,2,3].map(()=>{const n=new THREE.Group();g.add(n);return n});
 const road=(x,z,turn)=>slab(g,M.road,RW,block,ox+x,Y+.02,oz+z,turn),node=(x,z)=>slab(g,M.cross,RW,RW,ox+x,Y+.02,oz+z);
 road(7,mid);road(mid,7,true);node(7,7);
 if(data.roads.includes('e')){road(CS+7,mid);node(CS+7,7)}
 if(data.roads.includes('n')){road(mid,CS+7,true);node(7,CS+7);if(data.roads.includes('e'))node(CS+7,CS+7)}
 slab(g,M.walk,block,block,ox+mid,Y+.15,oz+mid);
 slab(g,d=='park'||d=='residential'?M.lawn:d=='industrial'?M.yard:M.plaza,block-8,block-8,ox+mid,Y+.16,oz+mid);
 if(d=='park'){slab(g,M.path,6,block-8,ox+71,Y+.17,oz+mid);slab(g,M.path,block-8,6,ox+mid,Y+.17,oz+71);
  if(!data.items.some(a=>a[0]=='monument'))slab(g,M.water,30,22,ox+44,Y+.18,oz+96)}
 for(const [a,b,w,dd] of[[mid,RW,block,.25],[mid,CS,block,.25],[RW,mid,.25,block],[CS,mid,.25,block]]){const k=new THREE.Mesh(G.box,M.walk);k.scale.set(w,.16,dd);k.position.set(ox+a,Y,oz+b);g.add(k)}
 ids.forEach((id,n)=>{const a=assets[n],list=data.items.filter(it=>it[0]==id);
  for(const [parts,group] of[[a.parts,main],[a.hi,hi],[a.lo,lo],[a.detail,detail]])if(parts)for(const p of parts)instances(group,p,list,ox,oz,Y+.14);
  for(const [,x,z,r,s] of list){const wx=ox+x,wz=oz+z;
   if(a.solid){const q=r%180==90,w=a.size[q?2:0]*s*.47,dp=a.size[q?0:2]*s*.47;c.boxes.push([wx-w,wz-dp,wx+w,wz+dp,Y+a.size[1]*s,a.round?w:0])}
   else if(id=='tree')c.posts.push([wx,Y,wz,s]);else if(id=='bush')c.posts.push([wx,Y,wz,s*1.7]);else if(id=='lamp'||id.startsWith('signal')||id=='hydrant')c.posts.push([wx,Y,wz,.5])}});
 scene.add(g);Object.assign(c,{group:g,hi,lo,detail,sphere:new THREE.Sphere(new THREE.Vector3(ox+CS/2,Y+80,oz+CS/2),175)});
 skyline(c.i+'_'+c.j,false);api.stats.built++}
function drop(k,c){c.dead=true;api.stats.dropped++;chunks.delete(k);skyline(k,true);if(!c.group)return;scene.remove(c.group);c.group.traverse(o=>{if(o.isInstancedMesh)o.dispose()})}

/* ---------- always-visible distant buildings (instanced across the whole city) ---------- */
async function buildSkyline(){const by={};for(const [i,j,...it] of cfg.skyline)(by[it[0]]=by[it[0]]||[]).push([i+'_'+j,it]);
 const slots={};for(const id in by){const a=await farAsset(id);for(const [geo,m,base] of a.parts){const im=new THREE.InstancedMesh(geo,m,by[id].length);im.frustumCulled=false;
   by[id].forEach(([k,it],n)=>{const mx=place(it,X0+ +k.split('_')[0]*CS,Z0+ +k.split('_')[1]*CS,Y+.14).clone().multiply(base);
    im.setMatrixAt(n,chunks.get(k)?.group?ZERO:mx);im.setColorAt(n,col.set(it[5]||'#ffffff'));(slots[k]=slots[k]||[]).push([im,n,mx])});
   scene.add(im)}}sky=slots}
function skyline(k,show){if(!sky)return;for(const [im,n,mx] of sky[k]||[]){im.setMatrixAt(n,show?mx:ZERO);im.instanceMatrix.needsUpdate=true}}

/* ---------- fixed scenery: connector roads, ground under the grid, edges ---------- */
function ribbon(rows,m,uvOf){const v=[],uv=[],ix=[],w=rows[0].length;rows.forEach((row,i)=>row.forEach((p,k)=>{v.push(...p);uv.push(...uvOf(i,k))}));
 for(let i=0;i<rows.length-1;i++)for(let k=0;k<w-1;k++){const a=i*w+k;ix.push(a,a+w,a+1,a+1,a+w,a+w+1)}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();
 const me=new THREE.Mesh(g,m);me.receiveShadow=true;scene.add(me)}
function scenery(){
 M.link.map.wrapT=THREE.RepeatWrapping;
 for(const l of links){
  const row=offs=>l.pts.map((p,i)=>{const a=l.pts[max(i-1,0)],b=l.pts[min(i+1,l.pts.length-1)];let dx=b[0]-a[0],dz=b[1]-a[1];
   if(!i){const q=P[l.from],side=q.tz>0?1:-1;dx=side*q.tz;dz=-side*q.tx}   // square to the mountain road at the junction
   const n=hypot(dx,dz);dx/=n;dz/=n;return offs.map(o=>{const x=p[0]-dz*o,z=p[1]+dx*o;return[x,linkY(l,x,z,p[2])-max(0,abs(o)-7)*.14+.02,z]})});
  ribbon(row([-7,-3.5,0,3.5,7]),M.link,(i,k)=>[k/4,l.pts[i][2]/110]);
  for(const s of[-1,1])ribbon(row([7*s,12*s]),M.dirt,()=>[0,0]);
  const p=l.pts[2],q=P[l.from],post=new THREE.Group(),face=new THREE.Mesh(new THREE.PlaneGeometry(5,1.6),new THREE.MeshBasicMaterial({map:canvas(512,164,g=>{g.fillStyle='#14523a';g.fillRect(0,0,512,164);g.fillStyle='#fff';g.font='bold 80px system-ui';g.textAlign='center';g.fillText('CITY '+Math.round(l.L/10)*10+' m',256,110,490)})}));
  // two faces back to back so the text reads correctly from both directions, on two legs
  const back=face.clone();face.position.z=.02;back.position.z=-.02;back.rotation.y=PI;post.add(face,back);
  for(const x of[-2,2]){const leg=new THREE.Mesh(G.box,M.metal);leg.scale.set(.16,3.2,.16);leg.position.set(x,-4,0);post.add(leg)}
  const q2=l.pts[3],fx=q2[0]-p[0],fz=q2[1]-p[1],f=hypot(fx,fz),sx=p[0]-fz/f*11,sz=p[1]+fx/f*11;
  post.position.set(sx,l.y0+3,sz);post.rotation.y=Math.atan2(q.tx,q.tz);scene.add(post)}
 const size=N*CS,base=new THREE.Mesh(new THREE.PlaneGeometry(size+RW,size+RW).rotateX(-PI/2),M.under),uv=base.geometry.attributes.uv,f=(size+RW)/CS;
 for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*f,1-(1-uv.getY(i))*f);
 base.position.set(X0+(size+RW)/2,Y-.12,Z0+(size+RW)/2);base.receiveShadow=true;scene.add(base);
 // sloped verge so the city edge never shows a step
 const a=[X0,Z0],b=[X0+END,Z0],c=[X0+END,Z0+END],d=[X0,Z0+END];
 for(const [p,q,ox,oz] of[[a,b,0,-14],[b,c,14,0],[c,d,0,14],[d,a,-14,0]])ribbon([[[p[0],Y,p[1]],[p[0]+ox,Y-.62,p[1]+oz]],[[q[0],Y,q[1]],[q[0]+ox,Y-.62,q[1]+oz]]],M.dirt,()=>[0,0]);}

api.init=async(road,lengths,onReady)=>{P=road;SL=lengths;try{
 [cfg,reg]=await Promise.all([get('map.json'),get('registry.json')]);
 CS=cfg.chunk;N=cfg.size;[X0,Z0]=cfg.origin;Y=cfg.y;END=N*CS+RW;setup();
 links.push(...cfg.connectors.map(makeLink));scenery();ready=true;onReady()}catch(e){console.error('City failed to load: '+(e.stack||e))}};

const frustum=new THREE.Frustum,vp=new THREE.Matrix4;let skyStarted=false;
api.update=(dt,x,z)=>{if(!ready||!maples.length)return;clock+=dt;
 if(!skyStarted){skyStarted=true;buildSkyline().catch(e=>console.error('Skyline: '+(e.stack||e)))}
 for(const k of[0,1]){const l=Traffic.signal(k);M['r'+k].emissiveIntensity=l=='r'?1:.1;M['a'+k].emissiveIntensity=l=='y'?1:.1;M['g'+k].emissiveIntensity=l=='g'?1:.1}
 const dist=(i,j)=>hypot(X0+(i+.5)*CS-x,Z0+(j+.5)*CS-z);
 if((tick-=dt)<=0){tick=.2;let started=0;
  for(const [k,c] of chunks)if(dist(c.i,c.j)>cfg.unloadRadius)drop(k,c);
  const want=[];for(let i=0;i<N;i++)for(let j=0;j<N;j++)if(!chunks.has(i+'_'+j)&&dist(i,j)<cfg.loadRadius)want.push([dist(i,j),i,j]);
  for(const [,i,j] of want.sort((a,b)=>a[0]-b[0])){if(started++==2)break;const c={i,j,boxes:[],posts:[]};chunks.set(i+'_'+j,c);build(c).catch(e=>console.error('Chunk: '+(e.stack||e)))}}
 frustum.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
 api.posts.length=0;api.boxes.length=0;
 for(const c of chunks.values()){if(!c.group)continue;const d=dist(c.i,c.j);
  c.isHi=d<(c.isHi?165:140);c.isDetail=d<(c.isDetail?290:250);c.hi.visible=c.isHi;c.lo.visible=!c.isHi;c.detail.visible=c.isDetail;
  const shade=d<135;if(shade!==c.shade){c.shade=shade;c.group.traverse(o=>{if(o.isInstancedMesh)o.castShadow=shade})}
  c.group.visible=d<150||frustum.intersectsSphere(c.sphere);
  if(d<180){for(const p of c.posts)if(abs(p[0]-x)<25&&abs(p[2]-z)<25)api.posts.push(p);api.boxes.push(...c.boxes)}}};
api.loaded=()=>[...chunks.values()].filter(c=>c.group).length;
// building outlines for the map
api.footprints=()=>ready?cfg.skyline.map(([i,j,id,x,z,r,sc])=>{const size=reg[id].size,q=r%180==90,w=size[q?2:0]*sc/2,d=size[q?0:2]*sc/2,px=X0+i*CS+x,pz=Z0+j*CS+z;return[px-w,pz-d,px+w,pz+d]}):[];
// street grid for traffic and the map
api.grid=()=>ready?{x0:X0,z0:Z0,cs:CS,n:N,y:Y,districts:cfg.districts}:null;

/* ---------- player interaction ---------- */
// two circles (nose and tail) against building footprints
api.collide=(S,bump)=>{const e=S.hl-.95,r=min(S.hw,1.05)-.05;for(const f of e>1.5?[e,0,-e]:[e,-e])for(const [x0,z0,x1,z1,top,R] of api.boxes){if(S.h>top)continue;const s=sin(S.yaw),c=cos(S.yaw),px=S.x+s*f,pz=S.z+c*f;
 if(px<x0-r-.05||px>x1+r+.05||pz<z0-r-.05||pz>z1+r+.05)continue;
 let nx,nz,pen;
 if(R){nx=px-(x0+x1)/2;nz=pz-(z0+z1)/2;const d=hypot(nx,nz)||1;pen=R+r-d;nx/=d;nz/=d}
 else{nx=px-cl(px,x0,x1);nz=pz-cl(pz,z0,z1);const d=hypot(nx,nz);pen=r-d;
  if(!d){const e=[px-x0,x1-px,pz-z0,z1-pz],m=min(...e),q=e.indexOf(m);nx=[-1,1,0,0][q];nz=[0,0,-1,1][q];pen=m+r}else{nx/=d;nz/=d}}
 if(pen<=0)continue;S.x+=nx*pen;S.z+=nz*pen;let wx=s*S.vx+c*S.vy,wz=c*S.vx-s*S.vy;const vn=wx*nx+wz*nz;
 if(vn<0){wx-=1.25*vn*nx;wz-=1.25*vn*nz;S.vx=wx*s+wz*c;S.vy=wx*c-wz*s;S.r-=f*(nx*c-nz*s)*vn*.07;bump(-vn)}}};
api.clip=(p,g)=>{for(let k=0;k<6&&api.boxes.some(([a,b,c,d,top])=>p.x>a-.4&&p.x<c+.4&&p.z>b-.4&&p.z<d+.4&&p.y<top);k++)p.lerp(g,.22)};
api.teleport=S=>{if(!ready)return;S.x=X0+20;S.z=cfg.connectors[0].z+3.5;S.yaw=PI/2;S.vx=S.vy=S.r=0;S.h=null;S.i=0};
// reset onto the nearest city street or connector instead of the mountain road
api.reset=S=>{if(!ready)return false;
 if(rectD(S.x,S.z)<=20){const snap=v=>cl(Math.round((v-7)/CS),0,N)*CS+7,ix=X0+snap(S.x-X0),iz=Z0+snap(S.z-Z0);
  if(abs(ix-S.x)<abs(iz-S.z)){S.x=ix-3.5;S.z=cl(S.z,Z0+7,Z0+END-7);S.yaw=0}else{S.z=iz+3.5;S.x=cl(S.x,X0+7,X0+END-7);S.yaw=PI/2}}
 else{const n=near(S.x,S.z,60);if(!n||n.s<40)return false;S.x=n.x-n.dz*3.5;S.z=n.z+n.dx*3.5;S.yaw=Math.atan2(n.dx,n.dz)}
 S.vx=S.vy=S.r=0;S.h=null;return true};
return api})();
