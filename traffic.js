// Traffic on the mountain road and in the city. Right-hand traffic, car following, traffic lights,
// yielding at junctions. Every move is checked first, so no traffic car can ever overlap another.
const Traffic=(()=>{
const {min,max,abs,hypot,floor,random,sqrt,sin,cos,atan2,PI,ceil}=Math;
const api={cars:[],clock:0};
let P,SL,N,ARC,LEN,grid=null,nodes=new Map(),serial=0,deck=[];
const HILL=24,CITY=48,CRUISE=12;
const model=()=>{if(!deck.length)deck=Cars.ids.map(id=>[random(),id]).sort((a,b)=>a[0]-b[0]).map(a=>a[1]);return deck.pop()};   // every model gets a turn

/* ---------- lights: z-running and x-running streets take turns ---------- */
// axis 1 = traffic driving along z, axis 0 = along x
api.signal=axis=>{const t=(api.clock+(axis?0:12))%24;return t<9?'g':t<11.5?'y':'r'};

/* ---------- shared helpers ---------- */
// smooth car following (intelligent driver model)
function follow(v,v0,gap,lead){const a=2.6,b=3.2,want=2.2+max(0,v*1.2+v*(v-lead)/(2*sqrt(a*b)));return max(-9,a*(1-Math.pow(v/v0,4)-Math.pow(want/max(gap,.3),2)))}
function overlap(a,b,m=.12){const dx=b.x-a.x,dz=b.z-a.z;if(dx*dx+dz*dz>(a.hl+b.hl+1)**2||abs(a.y-b.y)>2.5)return false;
 const A=[sin(a.yaw),cos(a.yaw)],B=[sin(b.yaw),cos(b.yaw)];
 for(const [x,z] of[A,[A[1],-A[0]],B,[B[1],-B[0]]]){const ra=a.hl*abs(x*A[0]+z*A[1])+a.hw*abs(x*A[1]-z*A[0]),rb=b.hl*abs(x*B[0]+z*B[1])+b.hw*abs(x*B[1]-z*B[0]);
  const s=dx*x+dz*z,pen=ra+rb+m-abs(s);if(pen<=0)return false}return true}
api.overlap=overlap;
// shortest way out of an overlap between the player and a car: {x,z,d} pointing away from b
function mtv(a,b){const dx=a.x-b.x,dz=a.z-b.z,A=[sin(a.yaw),cos(a.yaw)],B=[sin(b.yaw),cos(b.yaw)];let best=null;
 for(const [x,z] of[A,[A[1],-A[0]],B,[B[1],-B[0]]]){const ra=a.hl*abs(x*A[0]+z*A[1])+a.hw*abs(x*A[1]-z*A[0]),rb=b.hl*abs(x*B[0]+z*B[1])+b.hw*abs(x*B[1]-z*B[0]),s=dx*x+dz*z,d=ra+rb-abs(s);
  if(d<=0)return null;if(!best||d<best.d)best={d,x:s<0?-x:x,z:s<0?-z:z}}return best}
function make(kind){const id=model(),i=Cars.info[id];return{uid:serial++,id,kind,hl:i.len/2,hw:i.wid/2,x:0,y:0,z:0,yaw:0,pitch:0,roll:0,v:0,spin:0,steer:0,still:0,top:0}}

/* ---------- mountain road ---------- */
const wrap=s=>((s%LEN)+LEN)%LEN,rel=(a,b)=>{let d=wrap(a-b);return d>LEN/2?d-LEN:d};
function index(s){let lo=0,hi=N-1;while(lo<hi){const m=(lo+hi+1)>>1;if(ARC[m]<=s)lo=m;else hi=m-1}return lo}
function poseHill(c,s){const i=index(s),f=(s-ARC[i])/SL[i],p=P[i],q=P[(i+1)%N],lane=-3.5*c.dir,tx=p.tx+(q.tx-p.tx)*f,tz=p.tz+(q.tz-p.tz)*f,yaw=atan2(tx*c.dir,tz*c.dir);
 c.i=i;c.x=p.x+(q.x-p.x)*f+tz*lane;c.z=p.z+(q.z-p.z)*f-tx*lane;c.y=p.y+(q.y-p.y)*f+lane*p.bank;c.yaw=yaw;
 const along=sin(yaw)*p.tx+cos(yaw)*p.tz;c.pitch=-atan2(q.y-p.y,SL[i])*along;c.roll=p.bank*along}
const hillCars=()=>api.cars.filter(c=>c.kind=='hill');
const roomHill=(s,dir,me,d)=>api.cars.every(o=>o===me||o.kind!='hill'||o.dir!==dir||abs(rel(o.s,s))>d);
function spawnHill(c,from,lo,hi,sign){for(let k=0;k<30;k++){const s=wrap(from+(sign||(random()<.5?-1:1))*(lo+random()*(hi-lo)));
  if(roomHill(s,c.dir,c,28)){c.s=s;c.v=c.top*.8;poseHill(c,s);return true}}return false}
function stepHill(dt,me){const playerS=wrap(ARC[me.i]+(me.x-P[me.i].x)*P[me.i].tx+(me.z-P[me.i].z)*P[me.i].tz),p=P[me.i],lat=(me.x-p.x)*p.tz-(me.z-p.z)*p.tx,onRoad=hypot(me.x-p.x,me.z-p.z)<20;
 for(const c of api.cars){if(c.kind!='hill')continue;
  let gap=1e9,lead=c.top;
  for(const o of api.cars){if(o===c||o.kind!='hill'||o.dir!==c.dir)continue;const d=wrap((o.s-c.s)*c.dir)-c.hl-o.hl;if(d<gap){gap=d;lead=o.v}}
  if(onRoad&&abs(lat+3.5*c.dir)<c.hw+me.hw+.4){const d=wrap((playerS-c.s)*c.dir)-c.hl-me.hl;if(d<gap&&d<LEN/2){gap=d;lead=max(0,me.vx*(sin(me.yaw)*p.tx+cos(me.yaw)*p.tz)*c.dir)}}
  let want=c.top;for(let k=0;k<30;k+=5)want=min(want,sqrt(7/(abs(api.curve[(c.i+k*c.dir+N)%N])+1e-5)));
  c.v=max(0,c.v+min(follow(c.v,max(want,3),gap,lead),3)*dt);if(c.v>want)c.v=max(want,c.v-6*dt);
  const s=wrap(c.s+c.dir*c.v*dt),old={x:c.x,y:c.y,z:c.z,yaw:c.yaw,pitch:c.pitch,roll:c.roll,i:c.i};poseHill(c,s);
  if(gap-c.v*dt<.5||api.cars.some(o=>o!==c&&o.kind=='hill'&&o.dir===c.dir&&overlap(c,o))){Object.assign(c,old);c.v=0}else c.s=s;
  c.spin+=c.v*dt/.34;
  // keep the road around the player populated: far cars move to the other side, out of sight
  const d=rel(c.s,playerS);if(abs(d)>1200)spawnHill(c,playerS,550,1100,d>0?-1:1)}}

/* ---------- city streets ---------- */
const D=[[1,0],[0,1],[-1,0],[0,-1]],right=d=>D[(d+1)%4];
const LANE=114,STOP=LANE-6.7;
const nodeXZ=(i,j)=>[grid.x0+7+i*grid.cs,grid.z0+7+j*grid.cs];
const inGrid=(i,j)=>i>=0&&j>=0&&i<=grid.n&&j<=grid.n;
const lit=(i,j)=>i>0&&j>0&&i<grid.n&&j<grid.n;
// turn: 0 straight, 1 right, 3 left. Paths are relative to the junction centre.
const curves=new Map();
function curve(d,turn){const key=d+'_'+turn;let c=curves.get(key);if(c)return c;const e=(d+turn)%4,a=D[d],b=D[e],ra=right(d),rb=right(e),
  p0=[-a[0]*7+ra[0]*3.5,-a[1]*7+ra[1]*3.5],p3=[b[0]*7+rb[0]*3.5,b[1]*7+rb[1]*3.5],k=turn==1?1.93:turn==3?5.8:4.67,
  p1=[p0[0]+a[0]*k,p0[1]+a[1]*k],p2=[p3[0]-b[0]*k,p3[1]-b[1]*k],pts=[];let len=0,prev=p0;
 for(let n=0;n<=24;n++){const t=n/24,u=1-t,q=[0,1].map(m=>u*u*u*p0[m]+3*u*u*t*p1[m]+3*u*t*t*p2[m]+t*t*t*p3[m]);len+=hypot(q[0]-prev[0],q[1]-prev[1]);pts.push([q[0],q[1],len]);prev=q}
 // the same path with the approach and exit attached, for working out which movements cross
 const wide=[];for(let n=6;n>0;n--)wide.push([p0[0]-a[0]*n,p0[1]-a[1]*n]);wide.push(...pts);for(let n=1;n<=6;n++)wide.push([p3[0]+b[0]*n,p3[1]+b[1]*n]);
 curves.set(key,c={pts,len,wide,e});return c}
const clashes=new Map();
function conflict(d1,t1,d2,t2){if(d1===d2)return false;const key=''+d1+t1+d2+t2;let v=clashes.get(key);
 if(v===undefined){const a=curve(d1,t1).wide,b=curve(d2,t2).wide;v=a.some(p=>b.some(q=>hypot(p[0]-q[0],p[1]-q[1])<3.5));clashes.set(key,v)}return v}
// point `s` metres along a turn
function onCurve(c,s){const p=c.pts;let k=1;while(k<p.length-1&&p[k][2]<s)k++;const a=p[k-1],b=p[k],f=max(0,min(1,(s-a[2])/(b[2]-a[2]||1)));
 return[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,atan2(b[0]-a[0],b[1]-a[1])]}
function pickTurn(c){const i=c.i+D[c.d][0],j=c.j+D[c.d][1],ok=[0,1,3].filter(t=>{const e=D[(c.d+t)%4];return inGrid(i+e[0],j+e[1])});
 const w=ok.map(t=>t==0?.6:.2);let r=random()*w.reduce((a,b)=>a+b,0);for(let k=0;k<ok.length;k++){r-=w[k];if(r<=0)return ok[k]}return ok[0]}
// where a car is when it has travelled s metres of its current lane or turn
function at(c,mode,s,i,j,d,turn){const a=D[d],r=right(d),[nx,nz]=nodeXZ(i,j);
 if(mode=='lane')return[nx+a[0]*(7+s)+r[0]*3.5,nz+a[1]*(7+s)+r[1]*3.5,atan2(a[0],a[1])];
 const [ex,ez]=nodeXZ(i+a[0],j+a[1]),q=onCurve(curve(d,turn),s);return[ex+q[0],ez+q[1],q[2]]}
// the point `ahead` metres further along the route (lane, turn, next lane)
function along(c,ahead){let mode=c.mode,s=c.s+ahead,i=c.i,j=c.j,d=c.d;
 if(mode=='lane'){if(s<=LANE)return at(c,mode,s,i,j,d);s-=LANE;mode='turn'}
 const len=curve(d,c.turn).len;if(s<=len)return at(c,mode,s,i,j,d,c.turn);
 return at(c,'lane',s-len,i+D[d][0],j+D[d][1],(d+c.turn)%4)}
function place(c){const q=at(c,c.mode,c.s,c.i,c.j,c.d,c.turn);c.x=q[0];c.z=q[1];c.yaw=q[2];c.y=grid.y+.02;c.pitch=c.roll=0}
const junction=(i,j)=>{const k=i+','+j;let v=nodes.get(k);if(!v)nodes.set(k,v=new Set());return v};
const release=c=>{if(c.node){c.node.delete(c);c.node=null}};
// rear-most position (distance along) of anything on the lane (i,j,d)
function lastOn(i,j,d,me){let best=1e9,car=null;for(const o of api.cars){if(o===me||o.kind!='city'||o.mode!='lane'||o.i!==i||o.j!==j||o.d!==d)continue;if(o.s-o.hl<best){best=o.s-o.hl;car=o}}return{room:best,car}}
function mayEnter(c,me){const i=c.i+D[c.d][0],j=c.j+D[c.d][1],box=junction(i,j),[nx,nz]=nodeXZ(i,j);
 if(abs(me.x-nx)<9&&abs(me.z-nz)<9&&abs(me.y-grid.y)<3)return false;                    // the player is in the junction
 let queued=0;for(const o of box){if(o===c)continue;if(o.d!==c.d&&conflict(c.d,c.turn,o.d,o.turn))return false;
  if((o.d+o.turn)%4===(c.d+c.turn)%4)queued+=o.hl*2+2.5}
 const e=(c.d+c.turn)%4;if(lastOn(i,j,e,c).room<queued+c.hl*2+2)return false;          // never block the box
 if(c.turn==3&&lit(i,j)){const back=(c.d+2)%4,[oi,oj]=[i-D[back][0],j-D[back][1]];     // left turns give way to oncoming traffic
  if(api.signal(c.d&1)=='g')for(const o of api.cars)if(o.kind=='city'&&o.mode=='lane'&&o.i===oi&&o.j===oj&&o.d===back&&o.turn!==3&&o.v>1&&STOP-o.s<32)return false}
 return true}
function gapAhead(c,me){let gap=1e9,lead=0;const see=(d,v)=>{if(d<gap){gap=d;lead=v}};
 const i2=c.i+D[c.d][0],j2=c.j+D[c.d][1],e=(c.d+c.turn)%4,len=curve(c.d,c.turn).len;
 for(const o of api.cars){if(o===c||o.kind!='city')continue;
  const same=o.i===c.i&&o.j===c.j&&o.d===c.d,onTarget=o.mode=='lane'&&o.i===i2&&o.j===j2&&o.d===e;
  if(c.mode=='lane'){if(same&&o.mode=='lane'&&o.s>c.s)see(o.s-c.s-c.hl-o.hl,o.v);
   else if(same&&o.mode=='turn')see(LANE-c.s+o.s-c.hl-o.hl,o.v);
   else if(onTarget)see(LANE-c.s+len+o.s-c.hl-o.hl,o.v)}
  else{if(same&&o.mode=='turn'&&o.s>c.s&&o.turn===c.turn)see(o.s-c.s-c.hl-o.hl,o.v);
   else if(onTarget)see(len-c.s+o.s-c.hl-o.hl,o.v)}}
 // brake for the player if they are on the path ahead
 if(abs(me.y-grid.y)<3&&hypot(me.x-c.x,me.z-c.z)<45){const s=sin(me.yaw),k=cos(me.yaw),ends=[0,me.hl-1,1-me.hl].map(f=>[me.x+s*f,me.z+k*f]);
  for(let a=c.hl;a<min(36,c.v*2.5+12);a+=1.5){const q=along(c,a);if(ends.some(p=>hypot(p[0]-q[0],p[1]-q[1])<c.hw+me.hw+.25)){see(a-c.hl-.3,0);break}}}
 return{gap,lead}}
function stepCity(dt,me){
 for(const c of api.cars){if(c.kind!='city')continue;
  let {gap,lead}=gapAhead(c,me),want=c.top;
  const i2=c.i+D[c.d][0],j2=c.j+D[c.d][1];
  if(c.mode=='lane'){
   if(c.turn&&LANE-c.s<28)want=min(want,6.5);
   if(!c.node){const toLine=STOP-c.hl-c.s;
    if(toLine<45){const light=lit(i2,j2)?api.signal(c.d&1):'g';
     let go=light=='g'||(light=='y'&&(toLine<c.v*c.v/7||(c.turn==3&&c.v<1&&toLine<2)));
     if(go&&toLine<max(5,c.v*c.v/6+2)){if(mayEnter(c,me)){c.node=junction(i2,j2);c.node.add(c)}else go=false}
     if(!go&&toLine+2.2<gap){gap=max(.3,toLine+2.2);lead=0}}}}
  else want=min(want,c.turn==1?5.5:c.turn==3?7:CRUISE);
  c.v=max(0,c.v+follow(c.v,want,gap,lead)*dt);if(c.v>want)c.v=max(want,c.v-5*dt);
  let s=c.s+c.v*dt;const old={mode:c.mode,s:c.s,i:c.i,j:c.j,d:c.d,turn:c.turn,x:c.x,z:c.z,yaw:c.yaw};
  if(c.mode=='lane'&&!c.node&&s>STOP-c.hl+.6&&lit(i2,j2)){s=c.s;c.v=0}       // never creep over the line on red
  if(c.mode=='lane'&&s>=LANE){if(!c.node){c.node=junction(i2,j2);c.node.add(c)}s-=LANE;c.mode='turn'}
  const len=curve(c.d,c.turn).len;let arrived=false;
  if(c.mode=='turn'&&s>=len){s-=len;c.mode='lane';c.i=i2;c.j=j2;c.d=(c.d+c.turn)%4;arrived=true}
  c.s=s;if(arrived)c.turn=pickTurn(c);place(c);
  if(api.cars.some(o=>o!==c&&o.kind=='city'&&overlap(c,o))){Object.assign(c,old);c.v=0}
  if(c.node&&c.mode=='lane'&&c.i+D[c.d][0]+','+(c.j+D[c.d][1])&&c.s>c.hl+1&&c.s<LANE/2)release(c);
  c.steer=c.mode=='turn'&&c.turn?(c.turn==1?-.42:.3):0;c.spin+=c.v*dt/.34;c.still=c.v<.3?c.still+dt:0}}
function spawnCity(c,me,near){for(let k=0;k<40;k++){const d=floor(random()*4),i=floor(random()*(grid.n+1)),j=floor(random()*(grid.n+1)),e=D[d];
  if(!inGrid(i+e[0],j+e[1]))continue;
  Object.assign(c,{mode:'lane',i,j,d,s:6+random()*(STOP-20),node:null});c.turn=pickTurn(c);place(c);
  const far=hypot(c.x-me.x,c.z-me.z);if(far<near||far>270)continue;
  if(api.cars.some(o=>o!==c&&o.kind=='city'&&hypot(o.x-c.x,o.z-c.z)<c.hl+o.hl+9))continue;
  c.v=c.top*.6;c.still=0;return true}return false}

/* ---------- one step ---------- */
api.init=(road,lengths,curveList)=>{P=road;SL=lengths;N=P.length;api.curve=curveList;ARC=new Float64Array(N);for(let i=1;i<N;i++)ARC[i]=ARC[i-1]+SL[i-1];LEN=ARC[N-1]+SL[N-1]};
function seed(me){const here=ARC[me.i];
 for(let k=0;k<HILL;k++){const c=make('hill');c.dir=k%2?1:-1;c.top=22+random()*9;if(spawnHill(c,here,60,1150))api.cars.push(c)}}
let seeded=false,wasCity=false;
api.update=(dt,me)=>{if(!Cars.ids.length)return;api.clock+=dt;if(!seeded){seeded=true;seed(me)}
 grid=grid||City.grid();
 if(grid){const end=grid.n*grid.cs+14,off=hypot(max(grid.x0-me.x,0,me.x-grid.x0-end),max(grid.z0-me.z,0,me.z-grid.z0-end));
  // city cars exist only while the player is in or near the city
  for(let k=api.cars.length-1;k>=0;k--){const c=api.cars[k];if(c.kind!='city')continue;const far=hypot(c.x-me.x,c.z-me.z);
   if(off>450||far>330||(c.still>28&&far>70)||c.still>70){release(c);api.cars.splice(k,1)}}
  if(off<200){let have=api.cars.filter(c=>c.kind=='city').length;
   for(let tries=0;have<CITY&&tries<(wasCity?1:CITY+10);tries++){const c=make('city');c.top=10+random()*4;if(spawnCity(c,me,wasCity?150:28)){api.cars.push(c);have++}}
   wasCity=true}else wasCity=false;
  stepCity(dt,me)}
 stepHill(dt,me)};
// start again around the player, for instance after jumping to the other end of the map
api.reset=()=>{api.cars.length=0;nodes.clear();seeded=false;wasCity=false};

/* ---------- the player against traffic ---------- */
api.collide=(S,bump)=>{for(const c of api.cars){if(abs(c.x-S.x)>9||abs(c.z-S.z)>9||abs(c.y-S.h)>2.5)continue;
  const m=mtv(S,c);if(!m)continue;S.x+=m.x*m.d;S.z+=m.z*m.d;
  const s=sin(S.yaw),k=cos(S.yaw);let wx=s*S.vx+k*S.vy,wz=k*S.vx-s*S.vy;const ox=sin(c.yaw)*c.v,oz=cos(c.yaw)*c.v,vn=(wx-ox)*m.x+(wz-oz)*m.z;
  if(vn<0){wx-=1.2*vn*m.x;wz-=1.2*vn*m.z;S.vx=wx*s+wz*k;S.vy=wx*k-wz*s;S.r+=((c.x-S.x)*k-(c.z-S.z)*s)*vn*.012;c.v*=.4;bump(-vn)}}};

/* ---------- drawing ---------- */
const E=new THREE.Euler(0,0,0,'YXZ'),Q=new THREE.Quaternion,ONE=new THREE.Vector3(1,1,1),V=new THREE.Vector3,MX=new THREE.Matrix4,fr=new THREE.Frustum,vp=new THREE.Matrix4,ball=new THREE.Sphere;
api.render=cam=>{if(!Cars.ids.length)return;fr.setFromProjectionMatrix(vp.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));Cars.begin();
 for(const c of api.cars){ball.center.set(c.x,c.y+1,c.z);ball.radius=5;const d=hypot(c.x-cam.position.x,c.z-cam.position.z);if(d>320||(d>30&&!fr.intersectsSphere(ball)))continue;
  MX.compose(V.set(c.x,c.y,c.z),Q.setFromEuler(E.set(c.pitch,c.yaw,c.roll)),ONE);Cars.put(c.id,MX,c.spin,c.steer)}
 Cars.end()};
return api})();
