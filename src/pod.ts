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

// One buffered mesh per racer. A pressure wave leaves the two skids, then a
// fan of incandescent fragments peels away as the stabilizers catch the road.
function landingSpray(hero:boolean){
  const vertices:number[]=[],random=seededRandom(hero?608:409);
  const count=hero?40:20;
  for(const side of [-1,1]){
    for(let i=0;i<count;i++){
      const a=i*2*Math.PI/count,b=(i+1)*2*Math.PI/count;
      vertices.push(side,a,0, side,b,0, side,a,1, side,a,1, side,b,0, side,b,1);
      const seed=random();
      vertices.push(side,seed,2, side,seed,3, side,seed,4);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  const mesh=new T.Mesh(geometry,new T.ShaderMaterial({
    ...additive,uniforms:{age:{value:0},copper:{value:0},motion:{value:1}},
    vertexShader:`
      uniform float age,copper,motion;
      varying vec4 glow;
      void main(){
        float s=position.x,seed=position.y,corner=position.z;
        vec3 p;
        if(corner<1.5){
          float t=min(1.,age*2.5);
          float radius=.35+(1.-(1.-t)*(1.-t))*3.5+corner*.45;
          p=vec3(s*2.55+cos(seed)*radius,.04,2.25+sin(seed)*radius*1.3-t*6.);
          vec3 tint=mix(vec3(.28,1.2,2.1),vec3(2.1,.77,.24),copper);
          glow=vec4(tint,(1.-corner)*(1.-t)*(.31+.35*motion));
        }else{
          float t=clamp((age-.31*seed)*1.65,0.,1.);
          float spread=fract(seed*57.77);
          float head=step(3.5,corner);
          float f=t*(.78+.22*head);
          p=vec3(s*(2.4+(1.+5.*spread)*f),.09+(1.+seed*3.)*f*(1.-f),
                 1.5-(9.+10.*seed)*f);
          p.y+=(corner-2.5)*(1.-head)*.063;
          glow=vec4(vec3(3.,1.15+.9*spread,.33),motion*min(1.,t*14.)*(1.-t));
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec4 glow;
      void main(){
        gl_FragColor=glow;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  mesh.visible=false;
  mesh.frustumCulled=false;
  return mesh;
}

export class Pod {
  group=new T.Group();
  private readonly spray:ReturnType<typeof landingSpray>;
  private readonly axis=new T.Vector3();
  private readonly attitude=new T.Quaternion();
  private readonly pose=new T.Euler();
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
    this.spray.material.uniforms.copper.value=copper;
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
    this.spray=landingSpray(hero);
    this.group.add(this.spray);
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
  update(r:Racer,t:number,dt:number,height:number,roll:number,motion:boolean,alpha=1){
    // World supplies the interpolated track frame with steering and roll.
    // Keep the ballistic displacement vertical even over a banked launch.
    const altitude=T.MathUtils.lerp(r.previousAltitude,r.altitude,alpha);
    this.group.position.y+=altitude;
    const flying=r.air>0||Math.abs(altitude)>.001;
    const impact=flying?0:r.landing;
    const age=1-impact;
    const travel=motion?1:.28;
    let pitch=0,bank=roll;
    if(flying||impact>0){
      // Undo roll for the attitude change and for ground-aligned effects.
      this.group.rotateZ(-roll);
      if(flying){
        const f=r.air;
        const lift=T.MathUtils.smoothstep(f,0,.065)*(1-T.MathUtils.smoothstep(f,.86,1));
        const grade=this.axis.set(0,0,1).applyQuaternion(this.group.quaternion).y;
        const nose=travel*(.18-.31*T.MathUtils.smoothstep(f,.04,.96));
        pitch=(Math.asin(clamp(grade,-1,1))-nose)*lift;
        bank*=1-.5*lift;
      }else{
        // Lower the rigid fuselage into its hover cushion, then let it rebound.
        const oscillation=Math.sin(age*12)*Math.exp(-age*4.4)*impact*travel;
        const compression=.47*oscillation;
        height-=compression;
        this.group.position.addScaledVector(this.axis.set(0,1,0).applyQuaternion(this.group.quaternion),-compression);
        bank*=1-.78*impact;
        pitch=.019*oscillation;
      }
      this.group.quaternion.multiply(this.attitude.setFromEuler(this.pose.set(pitch,0,bank)));
    }
    this.shadow.visible=!flying;
    this.spray.visible=impact>.07&&(motion||age<.4);
    if(!flying){
      // Invert the visual attitude so contact stays flat through landing.
      this.attitude.setFromEuler(this.pose.set(pitch,0,bank)).invert();
      this.shadow.position.set(0,(-height+.075)/this.group.scale.y,1).applyQuaternion(this.attitude);
      this.shadow.quaternion.copy(this.attitude);
      this.shadow.rotateX(Math.PI/2);
      if(this.spray.visible){
        this.spray.position.copy(this.shadow.position);
        this.spray.quaternion.copy(this.attitude);
        this.spray.material.uniforms.age.value=age;
        this.spray.material.uniforms.motion.value=motion?1:0;
      }
    }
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
      this.light.intensity=6+r.speed*.15+this.power*42+impact**4*39*travel;
      this.air.visible=motion&&r.speed>88;
      this.air.position.z=-10-(t*148)%23;
      this.air.material.opacity=clamp((r.speed-88)*.00135+this.power*.19,0,.3);
    }
  }
}
