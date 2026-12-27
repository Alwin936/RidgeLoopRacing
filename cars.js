// Car catalogue. Data lives in cars/ (cars.json, one detailed model per car, traffic.glb, thumbs.webp),
// or inline in window.CAR_DATA for the single-file build. Uses the global THREE.
const Cars=(()=>{
const {PI,max}=Math;
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
async function get(p){
 if(window.CAR_DATA){const v=CAR_DATA[p];return typeof v=='string'?new Response(new Blob([unb64(v)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():v}
 const r=await fetch('cars/'+p);if(!r.ok)throw Error(p+' '+r.status);return p.endsWith('json')?r.json():r.arrayBuffer()}
const parse=buf=>new Promise((ok,no)=>new THREE.GLTFLoader().parse(buf,'',g=>ok(g.scene),no));
let env=null,npcMat=null;
const api={info:{},npc:{},ids:[],thumbs:''};

// a small sky for paint and glass to reflect
function sky(ren){const s=new THREE.Scene(),g=new THREE.SphereGeometry(50,32,16),p=g.attributes.position,col=[],zen=new THREE.Color(.22,.38,.75),hor=new THREE.Color(.95,.85,.75),gnd=new THREE.Color(.1,.09,.08),c=new THREE.Color;
 for(let i=0;i<p.count;i++){const y=p.getY(i)/50;y>0?c.copy(hor).lerp(zen,Math.pow(y,.55)):c.copy(hor).lerp(gnd,Math.min(1,-y*5));col.push(c.r,c.g,c.b)}
 g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));s.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide})));
 const sun=new THREE.Mesh(new THREE.SphereGeometry(4,12,8),new THREE.MeshBasicMaterial({color:new THREE.Color(5,3.8,2.6)}));sun.position.set(42,14,13);s.add(sun);
 const pm=new THREE.PMREMGenerator(ren),t=pm.fromScene(s,.03).texture;pm.dispose();return t}

// the converter names each material by what it is
const LOOK={paint:[.27,.42,.95],gloss:[.22,.2,.7],chrome:[.2,.92,1.1],matte:[.75,.05,.3],glow:[.5,0,.3],lens:[.1,.2,1],tex:[.5,.12,.5]};
function restyle(m){
 if(m.name=='win')return new THREE.MeshStandardMaterial({name:'win',color:0x070c11,roughness:.04,metalness:.7,transparent:true,opacity:.48,depthWrite:false,side:THREE.DoubleSide,envMap:env,envMapIntensity:1.3});
 const [r,met,e]=LOOK[m.name]||LOOK[m.map?'tex':'matte'];
 Object.assign(m,{roughness:r,metalness:met,envMap:env,envMapIntensity:e,side:THREE.DoubleSide});
 if(m.name=='glow'){m.emissive=new THREE.Color(.25,.25,.25)}
 if(m.name=='lens')m.depthWrite=false;
 m.needsUpdate=true;return m}

api.init=async ren=>{
 env=sky(ren);
 const [info,buf,thumbs]=await Promise.all([get('cars.json'),get('traffic.glb'),get('thumbs.webp').catch(()=>null)]);
 api.info=info;api.ids=Object.keys(info);
 if(thumbs)api.thumbs=URL.createObjectURL(new Blob([thumbs],{type:'image/webp'}));
 npcMat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.33,metalness:.35,envMap:env,envMapIntensity:.75,side:THREE.DoubleSide});
 const root=await parse(buf);root.updateMatrixWorld(true);
 const byName={};root.traverse(o=>{if(info[o.name])byName[o.name]=o});
 for(const id of api.ids){const [body,wheel]=byName[id].children.map(holder=>{let mesh=null;holder.traverse(o=>{if(o.isMesh)mesh=o});
   // bake the decoding transform of the compressed model into one matrix
   const base=new THREE.Matrix4().copy(mesh.matrix);for(let p=mesh.parent;p&&p!==holder;p=p.parent)base.premultiply(p.matrix);
   return{geo:mesh.geometry,base}});
  api.npc[id]={body,wheel}}
};

/* ---------- the detailed car you drive ---------- */
const loaded=new Map();
api.load=id=>{let p=loaded.get(id);if(!p){p=get(id+'.glb').then(parse).then(scene=>{
  const wheels=[],shell=new THREE.Group();
  scene.traverse(o=>{if(!o.isMesh)return;o.material=restyle(o.material);o.castShadow=true;o.frustumCulled=false;if(o.material.transparent)o.renderOrder=2});
  for(const node of[...scene.children]){const k=/^w([0-3])$/.exec(node.name);
   if(!k){shell.add(node);continue}
   const steer=new THREE.Group(),spin=new THREE.Group();steer.position.copy(node.position);steer.add(spin);spin.add(...node.children);wheels[+k[1]]=[steer,spin]}
  return{shell,wheels}});
 loaded.set(id,p);p.catch(()=>loaded.delete(id))}return p};

/* ---------- traffic: two instanced draws per model, however many are on the road ---------- */
let fleet=null;const count={};
api.fleet=(scene,cap)=>{fleet={};for(const id of api.ids){const make=(part,n)=>{const im=new THREE.InstancedMesh(part.geo,npcMat,n);im.frustumCulled=false;im.castShadow=true;im.count=0;scene.add(im);return im};
  fleet[id]={body:make(api.npc[id].body,cap),wheel:make(api.npc[id].wheel,cap*4),cap}}};
const M=new THREE.Matrix4,W=new THREE.Matrix4,R=new THREE.Matrix4,Ry=new THREE.Matrix4;
api.begin=()=>{for(const id of api.ids)count[id]=0};
api.put=(id,matrix,spin,steer)=>{const f=fleet[id],n=count[id];if(n>=f.cap)return;count[id]=n+1;const part=api.npc[id],wheels=api.info[id].wheels;
 f.body.setMatrixAt(n,M.multiplyMatrices(matrix,part.body.base));
 for(let k=0;k<4;k++){const w=wheels[k],right=w.x<0;
  // one wheel model: turned round for the right-hand side, scaled if the rear tyres are bigger
  W.makeTranslation(w.x,w.y,w.z).premultiply(matrix);
  W.multiply(Ry.makeRotationY((right?PI:0)+(k<2?steer:0)));W.multiply(R.makeRotationX(right?-spin:spin));
  const s=w.y/wheels[0].y;if(s!==1)W.multiply(R.makeScale(1,s,s));
  f.wheel.setMatrixAt(n*4+k,W.multiply(part.wheel.base))}};
api.end=()=>{for(const id of api.ids){const f=fleet[id],n=count[id];f.body.count=n;f.wheel.count=n*4;if(n){f.body.instanceMatrix.needsUpdate=true;f.wheel.instanceMatrix.needsUpdate=true}}};
return api})();
