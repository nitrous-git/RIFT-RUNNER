import * as T from 'three';
import { Track, seededRandom, wrap } from './track';
import { GATES, gateLane, Race } from './race';

const metal=(color:number, roughness=.65, metalness=.45)=>new T.MeshStandardMaterial({color,roughness,metalness});
const glow=(color:number)=>new T.MeshBasicMaterial({color});
const steel=metal(0x263847), dark=metal(0x101f2b), silver=metal(0xabb8bc,.4,.6), amber=glow(0xffb45a), cyan=glow(0x7ae5ed);
const unitBox=new T.BoxGeometry(1,1,1);
function mesh(geo:T.BufferGeometry,mat:T.Material,parent:T.Object3D,p:[number,number,number]=[0,0,0],scale?:[number,number,number]) {const m=new T.Mesh(geo,mat);m.position.set(...p);if(scale)m.scale.set(...scale);parent.add(m);return m;}
function box(parent:T.Object3D, mat:T.Material,p:[number,number,number],s:[number,number,number]) {return mesh(unitBox,mat,parent,p,s);}
function canvasTexture(draw:(ctx:CanvasRenderingContext2D)=>void,w=512,h=256) {const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d')!;draw(ctx);const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t;}
function label(text:string, sub:string, color='#e4f8f8') {
  const tex=canvasTexture(c=>{c.fillStyle='#102431';c.fillRect(0,0,1024,256);c.strokeStyle='#3d6574';c.lineWidth=4;c.strokeRect(6,6,1012,244);c.fillStyle=color;c.font='bold 89px sans-serif';c.textAlign='center';c.fillText(text,512,126);c.fillStyle='#9bb6bf';c.font='25px monospace';c.fillText(sub,512,192);},1024,256);
  return new T.Mesh(new T.PlaneGeometry(25,6.25),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));
}
class Batch {
  matrices:T.Matrix4[]=[];
  constructor(readonly material:T.Material,readonly geometry:T.BufferGeometry=unitBox){}
  add(pos:T.Vector3,q:T.Quaternion,scale:T.Vector3){this.matrices.push(new T.Matrix4().compose(pos,q,scale));}
  finish(scene:T.Scene) {const m=new T.InstancedMesh(this.geometry,this.material,this.matrices.length);this.matrices.forEach((v,i)=>m.setMatrixAt(i,v));m.computeBoundingSphere();scene.add(m);return m;}
}
export interface Craft { group:T.Group; rotors:T.Mesh[]; flames:T.Mesh[]; shadow:T.Mesh }
function wedge(points:number[][], depth:number) {
  const shape=new T.Shape();points.forEach((p,i)=>i?shape.lineTo(p[0],p[1]):shape.moveTo(p[0],p[1]));shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.12,bevelThickness:.12});g.rotateX(Math.PI/2);return g;
}
export function makeCraft(color:number):Craft {
  const group=new T.Group(), body=metal(color,.32,.72), rotors:T.Mesh[]=[],flames:T.Mesh[]=[];
  mesh(wedge([[-.65,-3],[-1.25,-.5],[-.62,4.5],[0,5.5],[.62,4.5],[1.25,-.5],[.65,-3]],.8),body,group,[0,.5,0]);
  mesh(wedge([[-2.9,-2.7],[-3.3,-.6],[-1,2.5],[1,2.5],[3.3,-.6],[2.9,-2.7],[0,-1.8]],.35),dark,group,[0,.12,0]);
  mesh(wedge([[-.58,-.3],[-.46,1.6],[0,2.5],[.46,1.6],[.58,-.3]],.55),metal(0x123b4e,.12,.92),group,[0,1,0]);
  for(const side of [-1,1]) {
    mesh(wedge([[.8*side,-2.2],[3.35*side,-1.8],[2.8*side,.4],[1.2*side,1.7]],.34),body,group,[0,.38,0]);
    const fin=box(group,body,[side*2.8,.9,-1.9],[.14,1.4,1.9]);fin.rotation.z=side*-.28;
    box(group,cyan,[side*.8,.61,2.5],[.08,.07,2.4]);
    for(let j=0;j<4;j++)box(group,steel,[side*1.6,.65,-.7-j*.32],[.6,.12,.1]);
    box(group,amber,[side*2.7,.48,-2.2],[.6,.12,.2]);
  }
  const ringGeo=new T.TorusGeometry(.72,.17,6,16);
  for(const [x,y,z] of [[-2.2,.1,-1.8],[2.2,.1,-1.8],[0,.12,-3.3]]) {
    mesh(new T.CylinderGeometry(.72,.87,1.2,12),steel,group,[x,y,z]).rotation.x=Math.PI/2;
    const ring=mesh(ringGeo,cyan,group,[x,y,z-.7]);rotors.push(ring);
    mesh(new T.TorusGeometry(.88,.12,6,16),silver,group,[x,y,z-.64]);
    const flame=mesh(new T.ConeGeometry(.58,3.2,9,1,true),new T.MeshBasicMaterial({color:0x66eaff,transparent:true,opacity:.75,blending:T.AdditiveBlending,depthWrite:false}),group,[x,y,z-2.1]);flame.rotation.x=-Math.PI/2;flames.push(flame);
    for(let j=0;j<3;j++){const blade=box(ring,steel,[Math.cos(j*2.094)*.4,Math.sin(j*2.094)*.4,0],[.5,.12,.15]);blade.rotation.z=j*2.094;}
  }
  const decal=canvasTexture(c=>{c.fillStyle='#102632';c.font='bold 72px monospace';c.textAlign='center';c.fillText('07',256,160);});
  const marking=mesh(new T.PlaneGeometry(.9,.65),new T.MeshBasicMaterial({map:decal,transparent:true}),group,[0,.64,3.3]);marking.rotation.x=-Math.PI/2;
  const shadow=mesh(new T.PlaneGeometry(7,10),new T.MeshBasicMaterial({map:canvasTexture(c=>{const g=c.createRadialGradient(256,128,20,256,128,128);g.addColorStop(0,'rgba(0,8,16,.65)');g.addColorStop(1,'rgba(0,8,16,0)');c.fillStyle=g;c.fillRect(0,0,512,256);}),transparent:true,depthWrite:false}),group,[0,-1.15,0]);shadow.rotation.x=-Math.PI/2;
  return {group,rotors,flames,shadow};
}

export class World {
  scene=new T.Scene(); crafts:Craft[]=[]; gates:T.Group[]=[]; rings:T.Group[]=[]; particles:T.Points; particlePositions:Float32Array; particleLife:Float32Array;
  readonly visualRandom=seededRandom(427); particleCursor=0; readonly particleCount=220;
  constructor(readonly track:Track) {
    this.scene.background=new T.Color(0x152737); this.scene.fog=new T.FogExp2(0x41616b,.00043);
    this.scene.add(new T.HemisphereLight(0xc2efff,0x4a403b,2.5));
    const sun=new T.DirectionalLight(0xffdab0,3.5);sun.position.set(-800,800,-350);this.scene.add(sun);
    const fill=new T.DirectionalLight(0x78c8ff,1.4);fill.position.set(400,100,500);this.scene.add(fill);
    this.sky();this.road();this.architecture();this.hazards();
    this.particlePositions=new Float32Array(this.particleCount*3);this.particleLife=new Float32Array(this.particleCount);
    this.particlePositions.fill(-10000);
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(this.particlePositions,3));
    this.particles=new T.Points(g,new T.PointsMaterial({color:0xffd089,size:.6,transparent:true,opacity:.9,depthWrite:false,blending:T.AdditiveBlending}));this.particles.frustumCulled=false;this.scene.add(this.particles);
  }
  private sky() {
    const sky=new T.Mesh(new T.SphereGeometry(11000,32,16),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{},vertexShader:'varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',fragmentShader:'varying vec3 v; void main(){float h=normalize(v).y; vec3 low=vec3(.36,.49,.52);vec3 high=vec3(.015,.04,.075);vec3 c=mix(low,high,smoothstep(-.08,.65,h));float sun=pow(max(0.,dot(normalize(v),normalize(vec3(-.7,.18,-.5)))),110.);c+=vec3(1.,.63,.27)*sun*.9;gl_FragColor=vec4(c,1.);}'}));this.scene.add(sky);
    const planet=mesh(new T.SphereGeometry(2100,48,32),metal(0x78999b,.9,0),this.scene,[2900,-2300,-4300]);planet.rotation.z=.25;
    const atmosphere=mesh(new T.SphereGeometry(2135,48,24),new T.MeshBasicMaterial({color:0x99e7eb,transparent:true,opacity:.11,side:T.BackSide,depthWrite:false}),this.scene,[2900,-2300,-4300]);atmosphere.renderOrder=-1;
    const random=seededRandom(721), stars=new Float32Array(900*3);
    for(let i=0;i<900;i++){const a=random()*Math.PI*2,h=random()*.8+.15;stars[i*3]=Math.cos(a)*8000;stars[i*3+1]=h*8000;stars[i*3+2]=Math.sin(a)*8000;}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(stars,3));this.scene.add(new T.Points(g,new T.PointsMaterial({color:0xc8e0e9,size:4,sizeAttenuation:true,transparent:true,opacity:.7})));
  }
  private ribbon(offset:number,width:number,height:number,mat:T.Material) {
    const p:number[]=[],uv:number[]=[],idx:number[]=[],n=this.track.resolution;
    for(let i=0;i<=n;i++){const f=this.track.frames[i%n];for(const side of [-1,1]){const x=offset===999?f.width/2:offset===-999?-f.width/2:offset;const pos=f.position.clone().addScaledVector(f.right,x+side*width/2).addScaledVector(f.up,height);p.push(pos.x,pos.y,pos.z);uv.push(side===-1?0:1,i/n*this.track.length/24);}if(i<n){const k=i*2;idx.push(k,k+2,k+1,k+1,k+2,k+3);}}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();const m=new T.Mesh(g,mat);this.scene.add(m);return m;
  }
  private road() {
    const texture=canvasTexture(c=>{
      c.fillStyle='#70848b';c.fillRect(0,0,512,512);
      c.fillStyle='#5e727b';for(let i=0;i<512;i+=64)c.fillRect(i,0,2,512);
      c.fillStyle='#3f5661';c.fillRect(0,0,512,5);c.fillRect(0,505,512,7);
      for(const x of [18,490]){c.fillStyle='#b5c7c8';c.fillRect(x,4,4,500);}
      c.fillStyle='#bbcbc8';for(const x of [170,340])c.fillRect(x,120,3,180);
      c.fillStyle='#3a5260';for(let j=12;j<512;j+=32){c.fillRect(32,j,24,4);c.fillRect(458,j,24,4);}
    },512,512);texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;
    // Width-varying deck, consistent local frames shared with movement.
    const p:number[]=[],uv:number[]=[],idx:number[]=[];const n=this.track.resolution;
    for(let i=0;i<=n;i++){const f=this.track.frames[i%n];for(const side of [-1,1]){const v=f.position.clone().addScaledVector(f.right,side*f.width/2);p.push(v.x,v.y,v.z);uv.push(side===-1?0:1,i/n*this.track.length/24);}if(i<n){const k=i*2;idx.push(k,k+2,k+1,k+1,k+2,k+3);}}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();this.scene.add(new T.Mesh(g,new T.MeshStandardMaterial({map:texture,roughness:.78,metalness:.25,side:T.DoubleSide})));
    this.ribbon(999,.35,.2,cyan);this.ribbon(-999,.35,.2,cyan);
    this.ribbon(999,1.3,-.7,steel);this.ribbon(-999,1.3,-.7,steel);
    const barriers=new Batch(silver),lights=new Batch(amber), supports=new Batch(steel),deck=new Batch(dark);
    for(let d=0;d<this.track.length;d+=16){const f=this.track.sample(d);for(const side of [-1,1]) {
      if(!(f.u>.47&&f.u<.56)){barriers.add(this.track.point(d,side*(f.width/2+.35),.7),f.rotation,new T.Vector3(1,1.4,13));lights.add(this.track.point(d,side*(f.width/2-.2),1.43),f.rotation,new T.Vector3(.18,.1,7));}
    }
    deck.add(this.track.point(d,0,-1.5),f.rotation,new T.Vector3(f.width+1,2,17));
    if(Math.round(d/16)%5===0){supports.add(this.track.point(d,0,-7),f.rotation,new T.Vector3(2,12,3));supports.add(this.track.point(d,0,-3.5),f.rotation,new T.Vector3(48,2.5,3));}}
    barriers.finish(this.scene);lights.finish(this.scene);supports.finish(this.scene);deck.finish(this.scene);
    const arches=new Batch(steel), lamps=new Batch(cyan);
    for(let d=80;d<this.track.length;d+=180){const f=this.track.sample(d),vault=f.u>.67;
      for(const side of [-1,1]){arches.add(this.track.point(d,side*20,10),f.rotation,new T.Vector3(2,23,4));lamps.add(this.track.point(d,side*18.8,9),f.rotation,new T.Vector3(.25,14,.7));}
      if(vault||f.u<.28){arches.add(this.track.point(d,0,22),f.rotation,new T.Vector3(43,3,4));lamps.add(this.track.point(d,0,20.3),f.rotation,new T.Vector3(29,.2,1));}
    }arches.finish(this.scene);lamps.finish(this.scene);
    for(const [u,title,sub] of [[0,'THE SPINDLE','RIFTLINE CIRCUIT  /  START — FINISH'],[.333,'02 / SKYBREAK','EXPOSED CAUSEWAY  /  HOLD YOUR LINE'],[.667,'03 / FRACTURE','GRAVITY VAULT  /  COMMIT TO THE TURN']] as const){const f=this.track.sample(u*this.track.length);const group=new T.Group();group.position.copy(f.position);group.quaternion.copy(f.rotation);this.scene.add(group);for(const x of [-20,20])box(group,silver,[x,11,0],[2.5,24,5]);box(group,steel,[0,22,0],[44,4,6]);const sign=label(title,sub,u===0?'#ffca83':'#bcecee');sign.position.set(0,20,-3.1);sign.rotation.y=Math.PI;group.add(sign);
      if(u===0){for(let i=0;i<16;i++)for(let j=0;j<2;j++)box(group,(i+j)%2?dark:silver,[-15+i*2,.04,j*2],[2,.06,2]);for(let i=0;i<5;i++)box(group,amber,[-8+i*4,16,-3.2],[1.2,.5,.2]);}}
    const chevrons=new Batch(amber);
    for(let d=140;d<this.track.length;d+=90){const f=this.track.sample(d);if(Math.abs(f.curvature)<.0014)continue;const side=f.curvature>0?-1:1;for(let j=0;j<3;j++){const q=f.rotation.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),side*.65));chevrons.add(this.track.point(d+j*5,side*18,3),q,new T.Vector3(.5,2.8,1.2));}}
    chevrons.finish(this.scene);
  }
  private architecture() {
    const random=seededRandom(3017), buildings=new Batch(steel), details=new Batch(silver), windows=new Batch(cyan), pipes=new Batch(dark,new T.CylinderGeometry(1,1,1,8));
    for(let i=0;i<110;i++) {
      const d=random()*this.track.length,f=this.track.sample(d),side=random()>.5?1:-1;
      const offset=side*(65+random()*190), h=50+random()*220,w=15+random()*32;
      const p=this.track.point(d,offset,-h*.45-12);const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),random()*.4);
      buildings.add(p,q,new T.Vector3(w,h,w*1.3));
      details.add(p.clone().add(new T.Vector3(0,h*.5,0)),q,new T.Vector3(w*1.1,4,w*1.4));
      for(let j=0;j<5;j++)windows.add(p.clone().add(new T.Vector3(-w*.51, h*.15-j*6,0)),q,new T.Vector3(.3,1,w*.8));
      if(f.u<.33)pipes.add(p.clone().add(new T.Vector3(w*.7,12,0)),q,new T.Vector3(5,h*.8,5));
    }
    buildings.finish(this.scene);details.finish(this.scene);windows.finish(this.scene);pipes.finish(this.scene);
    const center=new T.Group();center.position.set(400,-75,-220);this.scene.add(center);
    mesh(new T.CylinderGeometry(90,150,570,24),dark,center,[0,70,0]);
    mesh(new T.CylinderGeometry(112,112,24,32),silver,center,[0,315,0]);
    mesh(new T.CylinderGeometry(107,107,8,32),cyan,center,[0,330,0]);
    mesh(new T.CylinderGeometry(28,68,380,16),steel,center,[0,430,0]);
    for(let i=0;i<8;i++){const a=i*Math.PI/4;box(center,silver,[Math.cos(a)*98,125,Math.sin(a)*98],[11,390,11]);}
    for(const [radius,y,tilt] of [[340,230,.26],[245,470,-.44],[160,560,.7]]) {
      const ring=new T.Group();ring.position.set(0,y,0);ring.rotation.set(Math.PI/2+tilt,tilt,0);center.add(ring);this.rings.push(ring);
      mesh(new T.TorusGeometry(radius,10,8,96),steel,ring);
      mesh(new T.TorusGeometry(radius-14,1.7,6,96),amber,ring);
      mesh(new T.TorusGeometry(radius+14,3,6,96),silver,ring);
      for(let i=0;i<12;i++){const a=i*Math.PI/6;const m=box(ring,silver,[Math.cos(a)*radius,Math.sin(a)*radius,0],[38,20,28]);m.rotation.z=a;}
    }
    // Fracture Vault: repeated octagonal pressure ribs surrounding the roadway.
    const vault=new Batch(steel),violet=new Batch(glow(0xa9a0ff));
    for(let d=this.track.length*.68;d<this.track.length*.88;d+=45){const f=this.track.sample(d);for(let j=0;j<8;j++){const a=j*Math.PI/4;const local=new T.Vector3(Math.cos(a)*26,Math.sin(a)*26+10,0).applyQuaternion(f.rotation).add(f.position);const q=f.rotation.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),a));vault.add(local,q,new T.Vector3(2.6,23,5));if(j%2===0)violet.add(local.clone().addScaledVector(f.tangent,-3),q,new T.Vector3(.25,18,.25));}}
    vault.finish(this.scene);violet.finish(this.scene);
    const debris=new Batch(metal(0x344854),new T.IcosahedronGeometry(1,0));
    for(let i=0;i<100;i++){const a=random()*Math.PI*2,r=1600+random()*1200;debris.add(new T.Vector3(Math.cos(a)*r,random()*600-300,Math.sin(a)*r),new T.Quaternion().setFromEuler(new T.Euler(random()*3,random()*3,0)),new T.Vector3(15+random()*60,10+random()*40,10+random()*45));}debris.finish(this.scene);
  }
  private hazards() {
    GATES.forEach(u=>{const f=this.track.sample(u*this.track.length),g=new T.Group();g.position.copy(f.position);g.quaternion.copy(f.rotation);this.scene.add(g);for(const side of [-1,1])box(g,silver,[side*19,5,0],[3,10,7]);box(g,steel,[0,10,0],[41,2,7]);const moving=new T.Group();g.add(moving);box(moving,steel,[0,3,0],[8.5,6,3]);box(moving,amber,[0,5.3,-1.6],[8,.6,.1]);for(let i=0;i<4;i++){const b=box(moving,amber,[-3+i*2,2.9,-1.6],[.7,3.5,.1]);b.rotation.z=-.4;}
      this.gates.push(moving);const sign=label('CAUTION','MOVING SHUTTER  /  PASS EITHER SIDE','#ffd399');sign.scale.setScalar(.65);sign.rotation.y=Math.PI;sign.position.set(0,11,-3.6);g.add(sign);});
  }
  syncCrafts(race:Race) {if(this.crafts.length===0)race.racers.forEach(r=>{const c=makeCraft(r.color);this.crafts.push(c);this.scene.add(c.group);});}
  update(race:Race,dt:number,time:number,alpha=1) {
    this.syncCrafts(race);
    race.racers.forEach((r,i)=>{const c=this.crafts[i], f=this.track.sample(r.previousDistance+(r.distance-r.previousDistance)*alpha), lane=r.previousLane+(r.lane-r.previousLane)*alpha;c.group.position.copy(f.position).addScaledVector(f.right,lane).addScaledVector(f.up,1.35+Math.sin(time*8+i)*.08);c.group.quaternion.copy(f.rotation).multiply(new T.Quaternion().setFromEuler(new T.Euler(0,r.slip,-r.lateralVelocity*.018)));c.group.visible=r.recovery<=0||Math.floor(time*12)%2===0;
      c.rotors.forEach(m=>m.rotation.z+=dt*(5+r.speed*.3));c.flames.forEach(m=>{m.scale.set(1, .2+r.speed/100*(r.boosting?2.3:1),1);m.visible=r.speed>1;});
      if(i===0 && (r.drifting||r.collisionCooldown>.4)&&dt>0)for(let j=0;j<3;j++){const k=this.particleCursor++%this.particleCount,p=this.track.point(r.distance-3,(j%2?1:-1)*2.5+r.lane,.4);this.particlePositions.set([p.x,p.y,p.z],k*3);this.particleLife[k]=.5;}
    });
    this.gates.forEach((g,i)=>{g.position.x=gateLane(race.time,i);});this.rings.forEach((r,i)=>{r.rotation.z+=dt*(i%2?.025:-.018);});
    for(let i=0;i<this.particleCount;i++)if(this.particleLife[i]>0){this.particleLife[i]-=dt;this.particlePositions[i*3+1]+=dt*3;if(this.particleLife[i]<=0)this.particlePositions[i*3+1]=-10000;}
    this.particles.geometry.attributes.position.needsUpdate=true;
  }
  dispose(){const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();this.scene.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){geometries.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m));}});materials.forEach(m=>{for(const v of Object.values(m))if(v instanceof T.Texture)textures.add(v);m.dispose();});geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());}
}
