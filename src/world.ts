import { Atmosphere } from './atmosphere';
import { Pod } from './pod';
import { addRaceway } from './raceway';
import { addLandscape } from './landscapes';
import * as T from 'three';
import { Track, seededRandom, wrap } from './track';
import { GATES, gateLane, Race } from './race';

const metal=(color:number, roughness=.65, metalness=.45)=>new T.MeshStandardMaterial({color,roughness,metalness});
const glow=(color:number)=>new T.MeshBasicMaterial({color:new T.Color(color).multiplyScalar(2.45)});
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
export class World {
  scene=new T.Scene(); crafts:Pod[]=[]; gates:T.Group[]=[]; rings:T.Group[]=[]; particles:T.Points; particlePositions:Float32Array; particleLife:Float32Array;
  readonly visualRandom=seededRandom(427); particleCursor=0; readonly particleCount=220;
  private updateRaceway:(race:Race)=>void;
  readonly sky:Atmosphere;
  motion=true;
  private landscape:(time:number,distance:number)=>void=()=>{};
  constructor(readonly track:Track,public model?:T.Group,private fleet:T.Group[]=[]) {
    this.sky=new Atmosphere(this.scene,track.id);
    this.updateRaceway=addRaceway(this.scene,track);
    if(track.id==='spindle')this.architecture();
    else this.landscape=addLandscape(this.scene,track);
    this.hazards();
    this.particlePositions=new Float32Array(this.particleCount*3);this.particleLife=new Float32Array(this.particleCount);
    this.particlePositions.fill(-10000);
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(this.particlePositions,3));
    this.particles=new T.Points(g,new T.PointsMaterial({color:new T.Color(0xffaf40).multiplyScalar(4),size:.21,transparent:true,opacity:.9,depthWrite:false,blending:T.AdditiveBlending}));this.particles.frustumCulled=false;this.scene.add(this.particles);
  }
  private architecture() {
    // Deep space elevators, pressure collars, docking lights and aerials. Keep a
    // clearance cylinder around every piece of track, including adjacent sectors.
    const random=seededRandom(3017);
    const panels=canvasTexture(c=>{
      c.fillStyle='#354350';c.fillRect(0,0,512,1024);
      for(let y=0;y<1024;y+=32){
        for(let x=0;x<512;x+=64){
          c.fillStyle=['#182431','#243b4a','#566475','#354557'][Math.floor(random()*4)];
          c.fillRect(x+1,y+1,62,30);
          if(random()>.68){c.fillStyle='#101c2a';c.fillRect(x+4,y+3,54,19);}
        }
      }
      for(let i=0;i<65;i++){c.fillStyle='#0d182277';c.fillRect(random()*512,0,random()*4,1024);}
    },512,1024);
    const emissiveMap=canvasTexture(c=>{
      c.fillStyle='black';c.fillRect(0,0,512,1024);
      for(let j=0;j<80;j++){
        const x=Math.floor(random()*16)*32,y=Math.floor(random()*128)*8;
        c.fillStyle=random()>.73?'#ff8643':'#85ddff';
        for(let k=0;k<8;k++)if(random()>.27)c.fillRect(x+6*k,y,4,3);
      }
    },512,1024);
    panels.wrapS=panels.wrapT=emissiveMap.wrapS=emissiveMap.wrapT=T.RepeatWrapping;
    panels.repeat.set(3,4);emissiveMap.repeat.set(3,4);
    panels.anisotropy=emissiveMap.anisotropy=4;
    const trim=canvasTexture(c=>{
      const rand=seededRandom(12);
      c.fillStyle='#1c2e39';c.fillRect(0,0,1024,256);
      for(let x=0;x<1024;x+=64){
        c.fillStyle=rand()<.5?'#59697a':'#88919b';c.fillRect(x,4,62,245);
        c.fillStyle='#313e48';c.fillRect(x+1,7,60,6);c.fillRect(x+3,209,54,28);
        c.fillStyle='#121d28';c.fillRect(x+8,28,45,146);
        for(let j=0;j<10;j++){
          c.fillStyle=rand()>.9?'#f3c27a':'#495768';
          c.fillRect(x+12,34+j*13,38,6);
        }
        for(let y=11;y<250;y+=35){
          c.fillStyle='#bfc4c4';c.fillRect(x+4,y,2,2);c.fillRect(x+57,y,2,2);
        }
      }
      for(let j=0;j<4500;j++){
        c.fillStyle=rand()>.5?'#18253725':'#adbccc18';
        c.fillRect(rand()*1024,rand()*256,1,rand()*56);
      }
    },1024,256);
    trim.wrapS=trim.wrapT=T.RepeatWrapping;trim.repeat.set(4,1);trim.anisotropy=8;
    const alloy=new T.MeshStandardMaterial({map:trim,bumpMap:trim,bumpScale:.28,roughness:.54,metalness:.52});
    const cladding=new T.MeshStandardMaterial({map:panels,emissive:0xffffff,emissiveMap,emissiveIntensity:3,roughness:.54,metalness:.44});
    const shell=new Batch(cladding,new T.CylinderGeometry(.86,1,1,32));
    const collar=new Batch(alloy,new T.CylinderGeometry(1,1,1,24,1,true));
    const bands=new Batch(cyan,new T.CylinderGeometry(1,1,1,24,1,true));
    const masts=new Batch(steel),lamps=new Batch(amber),ribs=new Batch(dark);
    const machinery=new Batch(alloy), service=new Batch(steel), markers=new Batch(glow(0xff6933));
    const crowns=new Batch(cladding,new T.CylinderGeometry(.41,1,1,24));
    const tether=new Batch(dark,new T.CylinderGeometry(1,1,1,5,1,true));
    const Y=new T.Vector3(0,1,0);
    for(let i=0;i<240;i++){
      const d=random()*this.track.length,f=this.track.sample(d);
      const offset=(i%2?1:-1)*(90+Math.pow(random(),1.4)*780);
      const p=f.position.clone().addScaledVector(new T.Vector3(f.tangent.z,0,-f.tangent.x).normalize(),offset);
      const r=10+random()*Math.min(56,Math.abs(offset)*.28);
      if(this.track.frames.some((a,j)=>j%6===0&&(p.x-a.position.x)**2+(p.z-a.position.z)**2<(r*1.4+52)**2))continue;
      const top=f.position.y-110+Math.pow(random(),2)*Math.min(640,Math.abs(offset)*1.66+138);
      const height=top+650, q=new T.Quaternion().setFromAxisAngle(Y,random()*6.28);
      const at=(y:number)=>p.clone().setY(y);
      shell.add(at(top-height*.5),q,new T.Vector3(r,height,r));
      collar.add(at(top),q,new T.Vector3(r*.95,5,r*.95));
      for(let j=0;j<4;j++){
        const y=top-9-j*115;
        bands.add(at(y),q,new T.Vector3(r*1.015,1.25,r*1.015));
        collar.add(at(y-5),q,new T.Vector3(r*1.06,4,r*1.06));
      }
      const capHeight=r*(.35+((i*7)%15)*.073);
      crowns.add(at(top+capHeight*.5),q,new T.Vector3(.88*r,capHeight,.88*r));
      if(i%3===0){
        collar.add(at(top+capHeight*.87),q,new T.Vector3(.52*r,3.6,.52*r));
        bands.add(at(top+capHeight*.87+2.65),q,new T.Vector3(.51*r,.8,.51*r));
      }
      const num=i%2===0?8:5;
      for(let j=0;j<num;j++){
        const angle=j*Math.PI*2/num;
        const rot=q.clone().multiply(new T.Quaternion().setFromAxisAngle(Y,angle));
        const offset=(x:number,y:number,z:number)=>new T.Vector3(x,y,z).applyQuaternion(rot).add(at(top));
        const vertical=55+((i*13+j*17)%73);
        const start=-25-(i%3)*35;
        const outer=r*(1.04+.09*(i%3));
        machinery.add(offset(0,start-vertical*.5,outer),rot,new T.Vector3(r*.31,vertical,r*.14));
        service.add(offset(0,start-vertical-6,outer*.975),rot,new T.Vector3(r*.23,13,r*.13));
        markers.add(offset(0,start-vertical,outer+.07*r),rot,new T.Vector3(r*.19,.66,1.1));
        for(const s of [-1,1]) {
          const a=offset(s*.095*r,start+5,outer),b=offset(s*.09*r,capHeight*.36,.75*r);
          const run=b.clone().sub(a);
          tether.add(a.clone().lerp(b,.5),new T.Quaternion().setFromUnitVectors(Y,run.clone().normalize()),new T.Vector3(.23,run.length(),.23));
        }
      }
      for(let j=0;j<5;j++){
        const angle=j*1.2566;
        const x=Math.sin(angle)*r*.93,z=Math.cos(angle)*r*.93;
        const base=new T.Vector3(x,0,z).applyQuaternion(q).add(at(top-195));
        ribs.add(base,q,new T.Vector3(4,372,5));
        const mast=12+random()*68;
        base.y=top+mast*.5;base.x=T.MathUtils.lerp(p.x,base.x,.7);base.z=T.MathUtils.lerp(p.z,base.z,.7);
        masts.add(base,q,new T.Vector3(1.1,mast,1.1));
        lamps.add(base.addScaledVector(Y,mast*.5),q,new T.Vector3(1.65,1.85,1.65));
      }
    }
    for(const batch of [shell,collar,bands,masts,lamps,ribs,machinery,service,markers,crowns,tether])batch.finish(this.scene);
    const center=new T.Group();center.position.set(400,-75,-220);this.scene.add(center);
    mesh(new T.CylinderGeometry(90,150,570,52),cladding,center,[0,70,0]);
    mesh(new T.CylinderGeometry(112,112,24,32),silver,center,[0,315,0]);
    mesh(new T.CylinderGeometry(107,107,8,32),cyan,center,[0,330,0]);
    mesh(new T.CylinderGeometry(28,68,380,36),cladding,center,[0,430,0]);
    for(let i=0;i<8;i++){const a=i*Math.PI/4;box(center,silver,[Math.cos(a)*98,125,Math.sin(a)*98],[11,390,11]);}
    const ringSkin=trim.clone();ringSkin.repeat.set(32,2);ringSkin.needsUpdate=true;
    const mantle=new T.MeshStandardMaterial({map:ringSkin,metalness:.68,roughness:.44,bumpMap:ringSkin,bumpScale:.15});
    for(const [radius,y,tilt] of [[340,230,.26],[245,470,-.44],[160,560,.7]]) {
      const ring=new T.Group();ring.position.set(0,y,0);ring.rotation.set(Math.PI/2+tilt,tilt,0);center.add(ring);this.rings.push(ring);
      mesh(new T.TorusGeometry(radius,10,20,192),mantle,ring);
      mesh(new T.TorusGeometry(radius-14,1.7,6,96),amber,ring);
      mesh(new T.TorusGeometry(radius+14,3,12,192),alloy,ring);
      for(let i=0;i<12;i++){const a=i*Math.PI/6;const m=box(ring,alloy,[Math.cos(a)*radius,Math.sin(a)*radius,0],[38,20,28]);m.rotation.z=a;}
    }
    // Fracture Vault: repeated octagonal pressure ribs surrounding the roadway.
    const vault=new Batch(alloy),violet=new Batch(glow(0xa9a0ff));
    for(let d=this.track.length*.68;d<this.track.length*.848;d+=45){const f=this.track.sample(d);for(let j=0;j<8;j++){const a=j*Math.PI/4;const local=new T.Vector3(Math.cos(a)*36,Math.sin(a)*36+10,0).applyQuaternion(f.rotation).add(f.position);const q=f.rotation.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),a));vault.add(local,q,new T.Vector3(2.6,31,5));if(j%2===0)violet.add(local.clone().addScaledVector(f.tangent,-3),q,new T.Vector3(.25,18,.25));}}
    vault.finish(this.scene);violet.finish(this.scene);
    // Orbital transit lanes. Move the light clusters as rigid formations in the far field.
    const convoys=[1,-1].map((s,i)=>{
      const freight=new Batch(alloy),drive=new Batch(i?amber:cyan);
      const random=seededRandom(i+671);
      for(let j=0;j<52;j++){
        const theta=random()*Math.PI*2,d=1640+random()*440;
        const y=300+random()*90+i*65;
        const rot=new T.Quaternion().setFromAxisAngle(Y,theta);
        const place=(x:number,z:number)=>new T.Vector3(x,y,d+z).applyQuaternion(rot);
        freight.add(place(0,0),rot,new T.Vector3(31,4.2,8));
        freight.add(place(-4*s,0),rot,new T.Vector3(14,7,11));
        drive.add(place(-17*s,0),rot,new T.Vector3(4,1.6,5));
        drive.add(place(-28*s,0),rot,new T.Vector3(19,.36,.52));
      }
      return [freight.finish(this.scene),drive.finish(this.scene)];
    });
    this.landscape=(time)=>convoys.forEach((lane,i)=>lane.forEach(m=>m.rotation.y=time*(i?-.038:.027)));
    const debris=new Batch(metal(0x344854),new T.DodecahedronGeometry(1,1));
    for(let i=0;i<72;i++){const a=random()*Math.PI*2,r=2000+random()*1400;debris.add(new T.Vector3(Math.cos(a)*r,random()*600-300,Math.sin(a)*r),new T.Quaternion().setFromEuler(new T.Euler(random()*3,random()*3,0)),new T.Vector3(15+random()*60,10+random()*40,10+random()*45));}debris.finish(this.scene);
  }
  private hazards() {
    GATES.forEach(u=>{const f=this.track.sample(u*this.track.length),g=new T.Group();g.position.copy(f.position);g.quaternion.copy(f.rotation);this.scene.add(g);for(const side of [-1,1])box(g,silver,[side*(f.width/2+3),5,0],[3,10,7]);box(g,steel,[0,10,0],[f.width+9,2,7]);const moving=new T.Group();g.add(moving);g.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=true;});box(moving,steel,[0,3,0],[8.5,6,3]);box(moving,amber,[0,5.3,-1.6],[8,.6,.1]);for(let i=0;i<4;i++){const b=box(moving,amber,[-3+i*2,2.9,-1.6],[.7,3.5,.1]);b.rotation.z=-.4;}
      moving.traverse(o=>{if(o instanceof T.Mesh)o.castShadow=true;});
      const beacon=new T.PointLight(0xff4c13,72,12,2);
      beacon.position.set(0,2.7,-2.4);moving.add(beacon);
      this.gates.push(moving);const sign=label('CAUTION','MOVING SHUTTER  /  PASS EITHER SIDE','#ffd399');sign.scale.setScalar(.65);sign.rotation.y=Math.PI;sign.position.set(0,11,-3.6);g.add(sign);});
  }
  syncCrafts(race:Race) {
    if(!this.crafts.length)for(const r of race.racers){
      const hull=r.id&&this.fleet.length?this.fleet[(r.id-1)%this.fleet.length]:this.model;
      this.crafts.push(new Pod(this.scene,hull,r));
    }
  }
  update(race:Race,dt:number,time:number,alpha=1) {
    this.syncCrafts(race);this.updateRaceway(race);
    const player=race.player;
    this.landscape(time,player.distance);
    this.sky.follow(this.track.point(player.distance+29,player.lane*.4));
    race.racers.forEach((r,i)=>{
      const c=this.crafts[i];
      const gap=wrap(r.distance-player.distance+this.track.length*.5,this.track.length)-this.track.length*.5;
      c.group.visible=(i===0||(race.phase!=='menu'&&gap>-6&&gap<620))&&(r.recovery<=0||Math.floor(time*12)%2===0);
      if(!c.group.visible&&i!==0)return;
      const f=this.track.sample(r.previousDistance+(r.distance-r.previousDistance)*alpha);
      const lane=r.previousLane+(r.lane-r.previousLane)*alpha;
      // The original physics envelope is narrower than the outboard turbines.
      // Ease the rendered craft inward at the rails, leaving the racing line unchanged.
      const rail=f.width*.5-1.9;
      const clearance=(i===0?1.92:1.32)+Math.max(0,Math.sign(lane)*r.slip)*5;
      const visualLane=lane-Math.sign(lane)*clearance*(1-Math.sin(Math.PI*r.air))*T.MathUtils.smoothstep(Math.abs(lane),rail-6.5,rail);
      const height=1.61+Math.sin(time*5.2+i)*.065;
      const roll=T.MathUtils.clamp(-r.lateralVelocity*.012,-.14,.14);
      c.group.position.copy(f.position).addScaledVector(f.right,visualLane).addScaledVector(f.up,height);
      c.group.quaternion.copy(f.rotation).multiply(new T.Quaternion().setFromEuler(new T.Euler(0,r.slip,roll)));
      c.update(r,time,dt,height,roll,this.motion,alpha);
      if(i===0&&!r.air&&(r.drifting||r.collisionCooldown>.39)&&dt>0){
        for(let j=0;j<(r.drifting?3:11);j++){
          const k=this.particleCursor++%this.particleCount;
          const side=r.drifting?(j%2?1:-1):Math.sign(r.lane||1);
          const p=this.track.point(r.distance-this.visualRandom()*4,side*(2+this.visualRandom()*1.4)+visualLane,.3+this.visualRandom()*.8);
          this.particlePositions.set([p.x,p.y,p.z],k*3);
          this.particleLife[k]=.1+this.visualRandom()*.24;
        }
      }
    });
    this.gates.forEach((g,i)=>{g.position.x=gateLane(race.time,i);});this.rings.forEach((r,i)=>{r.rotation.z+=dt*(i%2?.025:-.018);});
    for(let i=0;i<this.particleCount;i++)if(this.particleLife[i]>0){this.particleLife[i]-=dt;this.particlePositions[i*3+1]+=dt*3;if(this.particleLife[i]<=0)this.particlePositions[i*3+1]=-10000;}
    this.particles.geometry.attributes.position.needsUpdate=true;
  }
  dispose(){this.sky.dispose();const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();this.scene.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose();if(o instanceof T.Mesh||o instanceof T.Points||o instanceof T.Line){geometries.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m));}});materials.forEach(m=>{for(const v of Object.values(m))if(v instanceof T.Texture)textures.add(v);m.dispose();});geometries.forEach(g=>g.dispose());textures.forEach(t=>t.dispose());}
}
