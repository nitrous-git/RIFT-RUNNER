import * as T from 'three';
import { seededRandom, type CircuitId } from './track';

// Palette in display sRGB. The sky, light rig and prefiltered reflection probe share a sun direction.
const weather = {
  spindle: {fog:0x87a0b9, top:0x132e47, sun:0xffd09a, key:4.1, bounce:0x59657d, density:.00086, dir:[-.52,.32,1], moon:[.39,.295,1], radius:.315},
  desert: {fog:0xf3d2b5, top:0x397fbc, sun:0xffe6ca, key:4.25, bounce:0xc09070, density:.00131, dir:[.74,.47,.6], moon:[-.32,.32,1], radius:.19},
  industrial: {fog:0x94aab4, top:0x243855, sun:0xffd8b5, key:3.9, bounce:0x614c46, density:.00122, dir:[-.42,.29,.85], moon:[.32,.36,1], radius:.09}
};
const skyFragment = `
varying vec3 ray;
uniform vec3 horizon, zenith, keyColor, sun, moon;
uniform float radius, storm;
uniform sampler2D grain;
float noise(vec2 p){ return texture2D(grain,p/256.).r; }
float clouds(vec2 p){
  mat2 r=mat2(1.6,1.2,-1.2,1.6);
  return .52*noise(p)+.25*noise(r*p)+.13*noise(r*r*p)+.07*noise(r*r*r*p)+.03*noise(r*r*r*r*p);
}
void main(){
  vec3 d=normalize(ray);
  float h=max(.0,d.y), mu=max(0.,dot(sun,d));
  vec3 c=mix(horizon*1.18,zenith,smoothstep(.0,.63,pow(h,.78)));
  c+=horizon*.28*exp(-abs(d.y)*15.);
  float md=length(d-moon)/radius;
  if(md<1.0){
    vec3 n=normalize((d-moon)/radius-moon*sqrt(max(.0,1.-md*md)));
    vec2 p=vec2(n.x+n.z*.6,n.y+n.x*.26);
    float stripes=clouds(p*vec2(3.,36.)+clouds(p*7.)*2.);
    vec3 rock=mix(vec3(.14,.23,.35),vec3(.96,.72,.51),stripes);
    float rim=pow(md,10.);
    rock*=.14+max(0.,dot(n,sun))*.98;
    rock+=vec3(.36,.65,.85)*rim;
    c=mix(c,rock,smoothstep(.0,.32,h)*(1.-smoothstep(.986,1.,md)));
  }
  c+=vec3(.36,.53,.74)*exp(-abs(md-1.)*76.)*.5*smoothstep(.0,.23,h);
  if(d.y>.01){
    vec2 p=d.xz/(h+.025)*vec2(3.2,5.4);
    float f=clouds(p+clouds(.45*p)*1.9)*.83+.17*clouds(p*2.4+clouds(p*.72)*3.);
    float mask=smoothstep(.44-storm,.68-storm,f)*smoothstep(.01,.18,h);
    vec3 cloud=mix(horizon*.67,keyColor*1.56,clamp((f-.41)*3.+mu*.3,0.,1.));
    c=mix(c,cloud,mask*.73);
  }
  c+=keyColor*(.46*pow(mu,6.)+1.04*pow(mu,78.)+6.*pow(mu,1500.)+16.*smoothstep(.99982,.9999,mu));
  c=mix(c,horizon*.22,smoothstep(.04,.58,-d.y));
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Atmosphere {
  readonly sun:T.DirectionalLight;
  readonly sky:T.Mesh<T.SphereGeometry,T.ShaderMaterial>;
  readonly direction:T.Vector3;
  private probe?:T.WebGLRenderTarget;
  constructor(readonly scene:T.Scene,id:CircuitId){
    const w=weather[id], random=seededRandom(1803);
    scene.fog=new T.FogExp2(w.fog,w.density);
    scene.background=new T.Color(w.fog);
    this.direction=new T.Vector3(...w.dir).normalize();
    this.sun=new T.DirectionalLight(w.sun,w.key);
    this.sun.castShadow=true;
    this.sun.shadow.mapSize.set(2048,2048);
    Object.assign(this.sun.shadow.camera,{left:-69,right:69,top:69,bottom:-69,near:1,far:450});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias=-.00022;
    this.sun.shadow.normalBias=.055;
    this.follow(new T.Vector3());
    scene.add(this.sun,this.sun.target,new T.HemisphereLight(0xd3e6ff,w.bounce,1.5));
    const fill=new T.DirectionalLight(0xb6dcff,.75);
    fill.position.set(.2,.6,-1);scene.add(fill);
    const data=new Uint8Array(256*256);
    for(let i=0;i<data.length;i++)data[i]=random()*256;
    const grain=new T.DataTexture(data,256,256,T.RedFormat);
    grain.wrapS=grain.wrapT=T.RepeatWrapping;
    grain.magFilter=T.LinearFilter;grain.minFilter=T.LinearMipmapLinearFilter;
    grain.generateMipmaps=true;grain.needsUpdate=true;
    this.sky=new T.Mesh(new T.SphereGeometry(6500,40,22),new T.ShaderMaterial({
      side:T.BackSide,depthWrite:false,uniforms:{
        grain:{value:grain},sun:{value:this.direction},horizon:{value:new T.Color(w.fog)},
        keyColor:{value:new T.Color(w.sun)},zenith:{value:new T.Color(w.top)},
        moon:{value:new T.Vector3(...w.moon).normalize()},radius:{value:w.radius},
        storm:{value:id==='industrial'?.08:id==='desert'?-.055:-.085}
      },
      vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);}',
      fragmentShader:skyFragment
    }));
    this.sky.frustumCulled=false;this.sky.renderOrder=80;scene.add(this.sky);
  }
  bake(renderer:T.WebGLRenderer){
    if(!renderer.extensions.has('EXT_color_buffer_float'))return;
    const env=new T.Scene(),gen=new T.PMREMGenerator(renderer);
    env.add(this.sky.clone());
    this.probe=gen.fromScene(env,0,.1,8000);
    this.scene.environment=this.probe.texture;
    this.scene.environmentIntensity=.72;
    gen.dispose();
  }
  follow(focus:T.Vector3){
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(this.direction,210);
  }
  dispose(){this.sky.material.uniforms.grain.value.dispose();this.probe?.dispose();this.sun.shadow.dispose();}
}
