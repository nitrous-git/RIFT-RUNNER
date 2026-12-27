import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

const vertexShader='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const blur=`
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 stepUV;
uniform bool threshold;
vec3 readTap(vec2 uv){
  vec3 c=texture2D(source,uv).rgb;
  float peak=max(c.r,max(c.g,c.b));
  return threshold ? min(c,vec3(10.))*smoothstep(1.28,3.3,peak) : c;
}
void main(){
  vec3 c=.227027*readTap(vUv);
  vec2 a=stepUV*1.384615,b=stepUV*3.230769;
  c+=.316216*(readTap(vUv+a)+readTap(vUv-a));
  c+=.070270*(readTap(vUv+b)+readTap(vUv-b));
  gl_FragColor=vec4(c,1.);
}`;

// View-space obscurance and radial light shafts share one half-resolution depth pass.
// Use the nearest derivative on either side to avoid reconstructing normals across edges.
const visibility=`
varying vec2 vUv;
uniform sampler2D zmap;
uniform vec2 pixel;
uniform vec3 sun;
uniform vec4 lens;
float depth(vec2 uv){
  return lens.z/(1.0-texture2D(zmap,uv).r*lens.w);
}
vec3 eye(vec2 uv){
  return vec3((uv*2.0-1.0)*lens.xy,-1.)*depth(uv);
}
vec3 deriv(vec3 center,vec2 stepUV){
  vec3 a=eye(vUv+stepUV)-center, b=center-eye(vUv-stepUV);
  return abs(a.z)<abs(b.z)?a:b;
}
void main(){
  vec3 pos=eye(vUv);
  float d=-pos.z,occ=0.;
  float phase=fract(dot(floor(gl_FragCoord.xy),vec2(.7548777,.5698403)));
  if(d<165.){
    vec3 normal=normalize(cross(deriv(pos,vec2(pixel.x,0.)),deriv(pos,vec2(0.,pixel.y)))+vec3(0.,0.,.0000001));
    float radius=clamp(.17+d*.107,.45,5.5);
    vec2 uvRadius=radius/(2.*d*lens.xy);
    float a=phase*6.2831853;
    vec2 dir=vec2(cos(a),sin(a));
    for(int i=0;i<14;i++){
      float s=(float(i)+.55)/14.;
      vec3 v=eye(vUv+uvRadius*dir*(.055+.94*s*s))-pos;
      float len=max(length(v),.0001);
      occ+=max(0.,dot(v,normal)/len-.095)*max(0.,1.-len*len/(radius*radius));
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    occ=min(.50,occ*.132)*(1.-smoothstep(65.,165.,d));
  }
  vec2 ray=sun.xy-vUv;
  float halo=0.,range=length(ray*vec2(lens.x/lens.y,1.));
  if(sun.z>0. && range<.76){
    vec2 delta=ray/20.;
    vec2 uv=vUv+delta*phase;
    for(int j=0;j<20;j++){
      halo+=smoothstep(.99962,.99998,texture2D(zmap,uv).r);
      uv+=delta;
    }
    halo*=.05*sun.z*(1.-smoothstep(.0,.76,range));
  }
  gl_FragColor=vec4(occ,halo,clamp(log2(d+1.)*.1,0.,1.),1.);
}`;

// Resolve in linear light before applying the display transform. Keep the cockpit and HUD crisp.
const grade=`
varying vec2 vUv;
uniform sampler2D source, glow, visibilityMap, zmap;
uniform vec2 halfPixel;
uniform vec3 dust, upView;
uniform vec4 lens;
uniform float thrust, time, aspect;
uniform vec4 exhaust[2];
float heat(vec4 axis) {
  vec2 p=(vUv-axis.xy)*vec2(aspect,1.);
  vec2 v=(axis.zw-axis.xy)*vec2(aspect,1.);
  float s=dot(p,v)/max(dot(v,v),.0001);
  vec2 lateral=p-v*clamp(s,.0,1.);
  return (1.-smoothstep(.001,.006,dot(lateral,lateral)))*smoothstep(0.,.5,s)*(1.-smoothstep(.72,1.1,s));
}
#include <tonemapping_pars_fragment>
void main(){
  vec2 r=vUv-vec2(.5,.54);
  float edge=dot(r,r);
  vec2 coord=vUv;
  float haze=thrust*(heat(exhaust[0])+heat(exhaust[1]));
  if(haze>.001){
    float flow=coord.y*211.+time*44.;
    coord+=haze*vec2(sin(flow+sin(coord.x*195.+time*9.)*3.)/aspect,cos(flow*.65+coord.x*137.))*.0037;
  }
  vec3 c=texture2D(source,coord).rgb;
  if(thrust>.01 && edge>.053){
    vec2 stepUV=r*smoothstep(.053,.32,edge)*thrust*.009;
    for(int i=1;i<9;i++)c+=texture2D(source,coord-stepUV*float(i)).rgb;
    c*=.111111;
  }
  float d=lens.z/(1.-texture2D(zmap,vUv).r*lens.w);
  float logZ=clamp(log2(d+1.)*.1,0.,1.);
  vec3 vis=texture2D(visibilityMap,vUv).rgb;
  float sum=1., shade=vis.r;
  for(int j=0;j<4;j++){
    vec2 uv=vUv+halfPixel*vec2(j<2?-.85:.85,mod(float(j),2.)*1.7-.85);
    vec3 tap=texture2D(visibilityMap,uv).rgb;
    float weight=max(0.,1.-abs(tap.b-logZ)*82.);
    shade+=tap.r*weight;
    sum+=weight;
  }
  c*=1.-shade/sum;
  vec3 view=vec3((vUv*2.-1.)*lens.xy,-1.);
  float climb=dot(view,upView);
  float hazePath=min(d,650.)*exp(-clamp(climb*min(d,650.)*.007,-1.,2.));
  c=mix(c,dust,(1.-exp(-hazePath*.00069))*(1.-smoothstep(500.,1700.,d)));
  c+=vec3(1.,.76,.47)*.41*vis.g*vis.g;
  c+=texture2D(glow,vUv).rgb*.29;
  c*=1.-.51*edge;
  c=ACESFilmicToneMapping(c);
  float luma=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(luma),c,.91);
  c+=vec3(.006,.009,.014)*pow(max(0.,1.-luma),3.);
  gl_FragColor= sRGBTransferOETF(vec4(max(vec3(0.),c),1.));
}`;

export class Optics {
  private depth=new T.DepthTexture(1,1,T.UnsignedIntType);
  private hdr=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:this.depth});
  private light=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  private lens=new T.Vector4();
  private occlusion=new T.ShaderMaterial({vertexShader,fragmentShader:visibility,uniforms:{
    zmap:{value:this.depth},lens:{value:this.lens},pixel:{value:new T.Vector2()},sun:{value:new T.Vector3()}
  }});
  private x=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  private y=this.x.clone();
  private film=new T.WebGLRenderTarget(1,1,{depthBuffer:false});
  private diffusion=new T.ShaderMaterial({vertexShader,fragmentShader:blur,uniforms:{
    source:{value:this.hdr.texture},threshold:{value:true},stepUV:{value:new T.Vector2()}
  }});
  private composite=new T.ShaderMaterial({vertexShader,fragmentShader:grade,uniforms:{
    source:{value:this.hdr.texture},glow:{value:this.y.texture},thrust:{value:0},time:{value:0},aspect:{value:1},
    visibilityMap:{value:this.light.texture},zmap:{value:this.depth},halfPixel:{value:new T.Vector2()},
    lens:{value:this.lens},dust:{value:new T.Color()},upView:{value:new T.Vector3()},
    exhaust:{value:[new T.Vector4(),new T.Vector4()]}
  }});
  private aa=new T.ShaderMaterial({...FXAAShader,uniforms:T.UniformsUtils.clone(FXAAShader.uniforms)});
  private quad=new FullScreenQuad(this.aa);
  private nozzle=new T.Vector3();
  private high=false;
  private ratio=1;
  private scale=1;
  private elapsed=0;
  private frames=0;
  private stable=0;
  constructor(private renderer:T.WebGLRenderer){
    renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.aa.uniforms.tDiffuse.value=this.film.texture;
  }
  configure(high:boolean){
    this.high=high&&this.renderer.extensions.has('EXT_color_buffer_float');
    this.renderer.shadowMap.enabled=high;
    this.scale=1;this.frames=this.elapsed=this.stable=0;
    this.ratio=high?1.5:1;
    this.resize();
  }
  resize(){
    const maxPixels=this.ratio>1?3000000:1450000;
    const dpr=Math.min(this.ratio,devicePixelRatio,Math.sqrt(maxPixels/(innerWidth*innerHeight)));
    this.renderer.setDrawingBufferSize(innerWidth,innerHeight,dpr*this.scale);
    const {width:w,height:h}=this.renderer.domElement;
    if(this.high){
      this.light.setSize(Math.ceil(w/2),Math.ceil(h/2));
      this.composite.uniforms.halfPixel.value.set(1/this.light.width,1/this.light.height);
      this.occlusion.uniforms.pixel.value.set(1/w,1/h);
      this.hdr.setSize(w,h);this.film.setSize(w,h);
      this.x.setSize(Math.ceil(w/4),Math.ceil(h/4));this.y.setSize(this.x.width,this.x.height);
      this.aa.uniforms.resolution.value.set(1/w,1/h);
    }
  }
  private adapt(dt:number){
    if(dt<=0||document.hidden)return;
    this.elapsed+=dt;this.frames++;
    if(this.elapsed<1.5)return;
    const ms=this.elapsed*1000/this.frames;
    this.elapsed=this.frames=0;
    this.stable=ms<17.9?this.stable+1:0;
    const next=T.MathUtils.clamp(this.scale+(ms>21?-.1:this.stable>=4?.05:0),.65,1);
    if(Math.abs(this.scale-next)>.001){this.scale=next;this.stable=0;this.resize();}
  }
  render(scene:T.Scene,camera:T.PerspectiveCamera,dt:number,boost:number,craft:T.Group,time:number,sun:T.Vector3){
    const r=this.renderer;
    this.adapt(dt);
    if(!this.high){r.render(scene,camera);return;}
    r.setRenderTarget(this.hdr);r.render(scene,camera);
    const proj=camera.projectionMatrix.elements;
    this.lens.set(1/proj[0],1/proj[5],camera.near,1-camera.near/camera.far);
    const direction=this.nozzle.copy(sun).transformDirection(camera.matrixWorldInverse);
    const uv=this.occlusion.uniforms.sun.value;
    uv.set(.5-direction.x*proj[0]/(2*Math.min(direction.z,-.001)),
      .5-direction.y*proj[5]/(2*Math.min(direction.z,-.001)),0);
    uv.z=T.MathUtils.smoothstep(Math.min(uv.x,1-uv.x,uv.y,1-uv.y),-.02,.08)*(direction.z<0?1:0);
    this.quad.material=this.occlusion;r.setRenderTarget(this.light);this.quad.render(r);
    this.quad.material=this.diffusion;
    const u=this.diffusion.uniforms;
    u.source.value=this.hdr.texture;u.threshold.value=true;u.stepUV.value.set(1/this.x.width,0);
    r.setRenderTarget(this.x);this.quad.render(r);
    u.source.value=this.x.texture;u.threshold.value=false;u.stepUV.value.set(0,1/this.x.height);
    r.setRenderTarget(this.y);this.quad.render(r);
    const grade=this.composite.uniforms;
    grade.thrust.value=craft.visible?boost:0;
    grade.time.value=time;
    grade.aspect.value=camera.aspect;
    grade.dust.value.copy(scene.fog?.color??new T.Color());
    grade.upView.value.set(0,1,0).transformDirection(camera.matrixWorldInverse);
    // Project the two exhaust axes from the actual banked craft into the final image.
    for(let i=0;i<2;i++){
      const x=i===0?-2.56:2.56;
      const uv=grade.exhaust.value[i] as T.Vector4;
      const p=this.nozzle.set(x,.22,.7).applyMatrix4(craft.matrixWorld).project(camera);
      uv.x=.5+p.x*.5;uv.y=.5+p.y*.5;
      p.set(x,.22,-5.1).applyMatrix4(craft.matrixWorld).project(camera);
      uv.z=.5+p.x*.5;uv.w=.5+p.y*.5;
    }
    this.quad.material=this.composite;r.setRenderTarget(this.film);this.quad.render(r);
    this.quad.material=this.aa;r.setRenderTarget(null);this.quad.render(r);
  }
  dispose(){
    for(const pass of [this.light,this.occlusion,this.hdr,this.x,this.y,this.film,this.aa,this.composite,this.diffusion,this.quad])pass.dispose();
  }
}
