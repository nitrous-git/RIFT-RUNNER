import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clamp, seededRandom } from './track';
import type { Racer } from './race';

export async function loadPod(name:'mantis'|'kestrel'){
  const gltf=await new GLTFLoader().loadAsync(import.meta.env.BASE_URL+'vehicles/'+name+'.glb');
  gltf.scene.name=name;
  gltf.scene.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    o.castShadow=true;o.receiveShadow=true;
    if(o.material.name==='Ion'||o.material.name==='Beacon')o.material.emissiveIntensity=1.55;
  });
  return gltf.scene;
}

const vertexShader=`
varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;
const additive={transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide};
const plasma=`
varying vec2 vUv;
uniform float clock, power, copper;
void main(){
  float s=vUv.y;
  float pulse=sin(s*27.-clock*36.+2.*sin(vUv.x*31.4+clock*10.));
  float shock=.65+.35*sin(pow(s,.74)*31.-clock*9.);
  vec3 tint=mix(vec3(.005,.36,1.7),vec3(.015,.69,2.9),power);
  tint=mix(tint,mix(vec3(2.9,.42,.04),vec3(3.45,.87,.08),power),copper);
  tint=mix(tint,vec3(2.3,2.85,3.2),exp(-s*8.)+.12*shock);
  // Keep the turbine slots visible through the first section of the boost plume.
  float rootGain=1.-.20*power*(1.-smoothstep(.0,.22,s));
  gl_FragColor=vec4(tint,rootGain*(.43+.15*pulse+.21*shock)*pow(max(.0,1.-s),1.5));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// A pair of camera-facing strips traced in world space, so drift actually bends the wake.
class Wake {
  readonly samples=22;
  private history=Array.from({length:this.samples},()=>new T.Vector3());
  private positions=new T.BufferAttribute(new Float32Array(this.samples*6),3);
  private mesh:T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  private tip=new T.Vector3();
  private stamp=-1;
  constructor(scene:T.Scene,private side:number){
    const g=new T.BufferGeometry(),index:number[]=[],uv:number[]=[];
    for(let i=0;i<this.samples;i++){
      const k=i*2;uv.push(0,i/(this.samples-1),1,i/(this.samples-1));
      if(i)index.push(k-2,k-1,k,k-1,k+1,k);
    }
    g.setIndex(index);g.setAttribute('position',this.positions);g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    this.mesh=new T.Mesh(g,new T.ShaderMaterial({...additive,vertexShader,uniforms:{gain:{value:0},copper:{value:0}},fragmentShader:`
      varying vec2 vUv;uniform float gain,copper;
      void main(){
        float w=abs(vUv.x*2.-1.);
        vec3 tint=mix(vec3(.03,.38,1.5),vec3(.62,2.,3.),exp(-w*12.));
        tint=mix(tint,vec3(2.7,.47,.065)+vec3(.45,.58,.22)*exp(-w*14.),copper);
        gl_FragColor=vec4(tint,(1.-w)*(1.-vUv.y)*gain);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`}));
    this.mesh.frustumCulled=false;scene.add(this.mesh);
  }
  setCopper(value:number){this.mesh.material.uniforms.copper.value=value;}
  update(group:T.Group,r:Racer,t:number){
    this.tip.set(this.side*2.56,.24,.52).applyQuaternion(group.quaternion).add(group.position);
    if(r.speed<5||this.history[0].distanceTo(this.tip)>12){
      for(const p of this.history)p.copy(this.tip);
    }else if(t-this.stamp>=.012){
      for(let i=this.samples-1;i>0;i--)this.history[i].copy(this.history[i-1]);
      this.stamp=t;
    }
    this.history[0].copy(this.tip);
    this.mesh.visible=r.speed>20&&r.recovery<=0;
    if(!this.mesh.visible)return;
    this.mesh.material.uniforms.gain.value=(r.boosting?.61:r.drifting?.42:.18)*Math.min(1,r.speed*.012);
    const axis=new T.Vector3(1,0,0).applyQuaternion(group.quaternion);
    this.history.forEach((p,i)=>{
      const w=(r.boosting?.43:.28)*(1-i/this.samples);
      this.positions.setXYZ(i*2,p.x-axis.x*w,p.y-axis.y*w,p.z-axis.z*w);
      this.positions.setXYZ(i*2+1,p.x+axis.x*w,p.y+axis.y*w,p.z+axis.z*w);
    });
    this.positions.needsUpdate=true;
  }
}

export class Pod {
  group=new T.Group();
  private jets:T.Mesh[]=[];
  private jetMaterial=new T.ShaderMaterial({...additive,vertexShader,fragmentShader:plasma,uniforms:{clock:{value:0},power:{value:0},copper:{value:0}}});
  private wakes:Wake[]=[];
  private shadow:T.Mesh;
  private field?:T.Mesh<T.SphereGeometry,T.ShaderMaterial>;
  private light?:T.PointLight;
  private link:T.Mesh<T.PlaneGeometry,T.ShaderMaterial>;
  private air?:T.LineSegments<T.BufferGeometry,T.LineBasicMaterial>;
  private rotor?:T.ShaderMaterial;
  private power=0;
  private hull?:T.Group;
  fit(model:T.Group,r:Racer){
    if(this.hull)this.group.remove(this.hull);
    this.hull=model.clone();
    const copper=model.name==='mantis'?1:0;
    this.jetMaterial.uniforms.copper.value=copper;
    for(const wake of this.wakes)wake.setCopper(copper);
    this.light?.color.setHex(copper?0xff7228:0x36baff);
    if(r.id!==0)this.hull.traverse(o=>{
      if(o instanceof T.Mesh&&['Jade','Celadon','Porcelain','Vermilion'].includes(o.material.name)){
        o.material=o.material.clone();
        o.material.color.set(o.material.name==='Vermilion'?0x222836:r.color);
      }
    });
    this.group.add(this.hull);
  }
  constructor(scene:T.Scene,model:T.Group|undefined,r:Racer){
    const hero=r.id===0;
    if(model&&!hero)this.fit(model,r);
    if(!hero)this.group.scale.setScalar(.83);
    scene.add(this.group);
    const nozzle=new T.CylinderGeometry(.055,.71,1,18,1,true);
    nozzle.translate(0,.5,0);nozzle.rotateX(-Math.PI/2);
    for(const i of [-1,1,0]){
      const jet=new T.Mesh(nozzle,this.jetMaterial);
      jet.position.set(i*2.56,i?.22:-.04,i?.7:-3.59);
      if(!i)jet.scale.setScalar(.44);
      this.group.add(jet);this.jets.push(jet);
      if(hero&&i)this.wakes.push(new Wake(scene,i));
    }
    this.link=new T.Mesh(new T.PlaneGeometry(2.72,.95),new T.ShaderMaterial({...additive,vertexShader,uniforms:{clock:{value:0}},fragmentShader:`
      varying vec2 vUv;uniform float clock;
      void main(){
        float u=vUv.x;float t=floor(clock*24.);
        float wave=.083*sin(u*18.+t*3.)+.034*sin(u*58.+t)+.017*sin(u*159.+t*.6);
        float a=abs(vUv.y-.5-wave*sin(u*3.14159));
        gl_FragColor=vec4(.61,.24,1.65,exp(-a*11.)+1.65*exp(-a*50.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`}));
    this.link.position.set(0,.33,3.56);this.link.rotation.x=-.47;this.group.add(this.link);
    this.shadow=new T.Mesh(new T.PlaneGeometry(9.8,13),new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader,fragmentShader:`
      varying vec2 vUv;void main(){
        vec2 uv=vec2(abs(vUv.x-.5),vUv.y);
        vec2 engine=(uv-vec2(.26,.71))*vec2(6.,3.4);
        vec2 pod=(uv-vec2(0.,.34))*vec2(5.,3.6);
        gl_FragColor=vec4(.004,.008,.015,.62*(exp(-dot(engine,engine)*1.9)+exp(-dot(pod,pod)*1.6)));
      }`}));
    this.shadow.rotation.x=Math.PI/2;this.shadow.position.set(0,-1.38,1);this.group.add(this.shadow);
    if(!hero)return;
    // Spin alternating slotted turbine annuli in opposite directions.
    const rotor=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{phase:{value:0}},vertexShader,
      fragmentShader:`
        varying vec2 vUv;uniform float phase;
        void main(){
          vec2 p=vUv-.5;
          float spin=atan(p.y,p.x)+length(p)*.65+phase;
          if(fract(spin*1.909859)<.58)discard;
          gl_FragColor=vec4(.038,.077,.095,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
    for(const side of [-1,1]){
      const ring=new T.Mesh(new T.RingGeometry(.49,.695,48),rotor);
      ring.position.set(side*2.56,.22,.679);
      ring.scale.x=side;
      this.group.add(ring);
    }
    this.rotor=rotor;
    this.light=new T.PointLight(0x36baff,10,8,2);this.light.position.set(0,.15,-.6);this.group.add(this.light);
    this.field=new T.Mesh(new T.SphereGeometry(1,26,16),new T.ShaderMaterial({...additive,uniforms:{hit:{value:0}},
      vertexShader:`varying float rim;void main(){vec4 p=modelViewMatrix*vec4(position,1.);
        rim=1.-abs(dot(normalize(normalMatrix*normal),normalize(p.xyz)));gl_Position=projectionMatrix*p;}`,
      fragmentShader:`varying float rim;uniform float hit;void main(){gl_FragColor=vec4(2.2,.65,.11,hit*pow(rim,3.));}`}));
    this.field.position.z=1.12;this.field.scale.set(4.2,1.8,5.65);this.group.add(this.field);
    const random=seededRandom(342),lines:number[]=[];
    for(let i=0;i<86;i++){
      const x=(random()<.5?-1:1)*(5.8+random()*10),y=random()*10-1,z=random()*55;
      lines.push(x,y,z,x,y,z+random()*4+1);
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(lines,3));
    this.air=new T.LineSegments(g,new T.LineBasicMaterial({color:0xb0f6ff,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
    this.group.add(this.air);
    if(model)this.fit(model,r);
  }
  update(r:Racer,t:number,dt:number,height:number,roll:number,motion:boolean){
    this.shadow.position.y=(-height+.075)/this.group.scale.y;
    this.shadow.position.x=Math.sin(roll)*this.shadow.position.y;
    this.shadow.rotation.set(Math.PI/2,0,-roll,'ZXY');
    if(this.rotor)this.rotor.uniforms.phase.value+=dt*(1.4+r.speed*.078);
    this.power=T.MathUtils.damp(this.power,r.boosting?.67+.33*clamp(r.boost/25,0,1):0,10,dt);
    this.jetMaterial.uniforms.clock.value=this.link.material.uniforms.clock.value=t;
    this.jetMaterial.uniforms.power.value=this.power;
    this.jets.forEach((jet,i)=>{
      jet.scale.x=jet.scale.y=(i===2?.44:1)*(.53+clamp(r.speed*.0033,0,.3)+this.power*.17);
      jet.scale.z=(i===2?.31:1)*(.49+r.speed*.011+this.power*2.2+.13*Math.sin(47*t+i));
    });
    for(const wake of this.wakes)wake.update(this.group,r,t);
    if(this.field&&this.light&&this.air){
      this.field.visible=r.collisionCooldown>.42;
      this.field.material.uniforms.hit.value=clamp((r.collisionCooldown-.42)*3.4,0,1);
      this.light.intensity=6+r.speed*.15+this.power*42;
      this.air.visible=motion&&r.speed>88;
      this.air.position.z=-10-(t*148)%23;
      this.air.material.opacity=clamp((r.speed-88)*.00135+this.power*.19,0,.3);
    }
  }
}
