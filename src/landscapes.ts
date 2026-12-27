import * as T from 'three';
import { Track, seededRandom, clamp } from './track';

const V = T.Vector3;
const up = new V(0, 1, 0);
const across = new V(1, 0, 0);
const tau = Math.PI * 2;
const identity = new T.Quaternion();
type Animate = (time: number, distance: number) => void;

// A horizontal offset keeps all foundations vertical, including those on banked turns.
function site(track: Track, d: number, offset: number) {
  const { position, tangent } = track.sample(d);
  const right = new V(tangent.z, 0, -tangent.x).normalize();
  const ahead = new V(-right.z, 0, right.x);
  const yaw = new T.Quaternion().setFromUnitVectors(across, right);
  const p = position.addScaledVector(right, offset);
  return { p, right, ahead, yaw };
}

// Check the nearest stretch of *any* sector before placing large structures.
function clearance(track: Track, p: T.Vector3) {
  let nearest = Infinity;
  for (let i = 0; i < track.frames.length; i += 4) {
    const b = track.frames[i].position;
    nearest = Math.min(nearest, (p.x-b.x)**2 + (p.z-b.z)**2);
  }
  return Math.sqrt(nearest);
}

// Account for the chase camera leaning outside a banked 48 m deck and
// the spacing between probes when checking long structures against a turn.
const corridor = 32;
const furnaceFloor = -221;

function overflight(track: Track, d: number, margin: number) {
  return track.jumps.some(j => d > j.start-j.ramp-margin && d < j.end+110+margin);
}

// Static footprints of the missing spans, following the bend of the track.
// Only used while generating the terrain and foundations, never per frame.
function jumpFootprint(track:Track) {
  const path:T.Vector3[]=[];
  for(const {start,end} of track.jumps) {
    const steps=Math.ceil((end-start)/16);
    for(let i=0;i<=steps;i++) path.push(track.sample(start+(end-start)*i/steps).position);
  }
  return (x:number,z:number)=>{
    let nearest=Infinity;
    for(const p of path) nearest=Math.min(nearest,(p.x-x)**2+(p.z-z)**2);
    return Math.sqrt(nearest);
  };
}

class Batch {
  entries: { matrix: T.Matrix4; color: T.Color }[] = [];
  add(p: T.Vector3, x: number, y: number, z: number, color: number, q = identity) {
    this.entries.push({ matrix: new T.Matrix4().compose(p,q,new V(x,y,z)), color: new T.Color(color) });
  }
  beam(a: T.Vector3, b: T.Vector3, w: number, color: number) {
    const axis = b.clone().sub(a);
    this.add(a.clone().lerp(b,.5), w, axis.length(), w, color, new T.Quaternion().setFromUnitVectors(up, axis.normalize()));
  }
  build(parent: T.Object3D, geometry: T.BufferGeometry, mat: T.Material) {
    const m = new T.InstancedMesh(geometry, mat, this.entries.length);
    this.entries.forEach(({matrix,color},i) => { m.setMatrixAt(i,matrix); m.setColorAt(i,color); });
    m.computeBoundingSphere();
    parent.add(m);
    return m;
  }
}

// Trussed abutments give each broken span a visible depth cue. The steel
// bearing follows the slope of the ramp, the columns below it stay plumb.
function abutments(track:Track, steel:Batch, lights:Batch) {
  const foundry=track.id==='industrial';
  const dark=foundry?0x25303c:0x493c37, paint=foundry?0xe96727:0xb95330;
  const floor=foundry?furnaceFloor:-184;
  for(const jump of track.jumps) for(const face of [-1,1]) {
    const d=face===1?jump.start-9:jump.end+9;
    const f=track.sample(d);
    const {p,yaw,right,ahead}=site(track,d,0);
    const top=p.y-7;
    const at=(x:number,y:number,z=0)=>p.clone().setY(y).addScaledVector(right,x).addScaledVector(ahead,z*face);
    steel.add(p.clone().addScaledVector(f.up,-5.5),f.width-1,5,14,paint,f.rotation);
    const spacing=f.width*.31;
    for(const side of [-1,1]) {
      const x=side*spacing;
      steel.add(at(x,(top+floor)/2),10,top-floor,8,dark,yaw);
      steel.add(at(x,(top+floor)/2,4),5,top-floor,1.5,paint,yaw);
      for(let y=top-6;y>floor;y-=41) {
        steel.add(at(x,y),12,5,11,0x8e887a,yaw);
        steel.beam(at(x,y),at(-x,y-41),2.5,0x5d6266);
        lights.add(at(x,y,5.6),9,.82,.6,0xff802a,yaw);
      }
    }
  }
}

const plain = () => new T.BoxGeometry();
const pipe = (n = 12) => new T.CylinderGeometry(1,1,1,n);
const alloy = () => new T.MeshStandardMaterial({ metalness:.38, roughness:.56 });
const lamps = () => new T.MeshBasicMaterial({ color: new T.Color(3.1,2.7,2.4) });
function texture(bytes: Uint8Array, n: number) {
  const map = new T.DataTexture(bytes,n,n);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

// One periodic relief atlas: tangent slopes in RG, chipped height in B, cavity
// exposure in A. All octaves and multi-radius occlusion are baked once on load.
function sandstone() {
  const rand=seededRandom(302), n=512;
  const noise=Float32Array.from({length:65536},()=>rand()-.5);
  function field(u:number,v:number,xCount:number,yCount=xCount) {
    const x=u*xCount, y=v*yCount;
    const ix=Math.floor(x), iy=Math.floor(y);
    let a=x-ix, b=y-iy;
    a*=a*(3-2*a); b*=b*(3-2*b);
    const l=ix&(xCount-1), r=(ix+1)&(xCount-1);
    const t=256*(iy&(yCount-1)), s=256*((iy+1)&(yCount-1));
    return (1-b)*((1-a)*noise[t+l]+a*noise[t+r])+b*((1-a)*noise[s+l]+a*noise[s+r]);
  }
  const height=new Float32Array(n*n);
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const u=i/n, v=j/n;
    const large=field(u,v,4), medium=field(u,v,16);
    const grains=field(u,v,128)*.68+field(u,v,256)*.48+(rand()-.5)*.27;
    const flake=field(u,v,32,64)+.5*field(u,v,64,128);
    // Domain-warped vertical joints intersect horizontally undercut sediment.
    const x=u+medium*.018+large*.032+grains*.003;
    const y=v+field(u,v,8)*.026+.007*flake+.0025*grains;
    const split=Math.abs(field(x,y,16,4)+.12*field(x,y,64,16));
    const fracture=Math.max(0,1-split*18)*(.43+medium*.56);
    const bed=field(x,y,4,32)+field(x,y,8,128)*.39;
    const joint=Math.max(0,1-Math.abs(bed+.23)*18);
    const outcrop=field(x,y,8,16)+.54*field(x,y,16,32);
    const layers=.31*bed+.06*Math.floor(outcrop*6)+.063*Math.floor(field(x,y,4,16)*5);
    height[j*n+i]=clamp(.57+layers+.21*large+.11*flake+.12*grains-.37*fracture-.085*joint,.02,.99);
  }
  const packed=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const i=y*n+x, h=height[i];
    const row=n*y;
    let gx=0,gy=0,occ=0;
    for(let r=1;r<=16;r*=4) {
      const a=height[row+((x-r)&511)], b=height[row+((x+r)&511)];
      const c=height[((y-r)&511)*n+x], d=height[((y+r)&511)*n+x];
      gx+=(a-b)/r; gy+=(c-d)/r;
      occ+=Math.max(0,(a+b+c+d)*.25-h)/Math.sqrt(r);
    }
    packed[i*4]=clamp(128+gx*360,0,255);
    packed[i*4+1]=clamp(128+gy*360,0,255);
    packed[i*4+2]=h*255;
    packed[i*4+3]=clamp(255-occ*860,35,255);
  }
  const map=texture(packed,n);
  map.colorSpace=T.NoColorSpace;
  map.anisotropy=2;
  return map;
}

// Projection in metres keeps strata continuous across ledges, fractured
// buttresses and fallen stones. Fine relief is filtered independently.
function geology(map:T.Texture,vertexColors=true) {
  const mat=new T.MeshLambertMaterial({map,vertexColors});
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>', '')
      .replace('#include <normal_fragment_maps>', `
        vec3 p=cameraPosition-(vViewPosition*mat3(viewMatrix));
        vec3 n=normalize(normal*mat3(viewMatrix));
        vec3 w=n*n; w*=w; w/=max(.00001,w.x+w.y+w.z);
        vec3 q=p*.026;
        q.y+=.019*sin(p.z*.06+p.x*.017)+.036*sin(p.x*.032);
        vec4 x=texture2D(map,q.zy);
        vec4 y=texture2D(map,q.xz);
        vec4 z=texture2D(map,q.xy);
        vec4 broad=x*w.x+y*w.y+z*w.z;
        // Offset the micro layer with the underlying height to break projection repetition.
        vec3 fine=q*6.37+vec3(.07,.31,.53)+.007*(broad.b-.5)*normalize(p-cameraPosition);
        vec4 a=texture2D(map,fine.zy);
        vec4 b=texture2D(map,fine.xz);
        vec4 c=texture2D(map,fine.xy);
        vec4 chip=a*w.x+b*w.y+c*w.z;
        vec2 dx=(x.rg-.502)*2.1+(a.rg-.502)*1.36;
        vec2 dy=(y.rg-.502)*2.1+(b.rg-.502)*1.36;
        vec2 dz=(z.rg-.502)*2.1+(c.rg-.502)*1.36;
        vec3 g=w.x*vec3(0.,dx.y,dx.x)+w.y*vec3(dy.x,0.,dy.y)+w.z*vec3(dz,0.);
        vec3 relief=normalize(n+g-n*dot(n,g));
        normal=normalize(mat3(viewMatrix)*relief);
        float ore=texture2D(map,p.xy*.006+p.zz*vec2(.003,.002)).b;
        float dust=smoothstep(.19,.85,relief.y+.18*chip.b);
        vec3 tint=mix(vec3(.175,.074,.05),vec3(.65,.32,.162),
          smoothstep(.17,.82,ore*.48+broad.b*.48+chip.b*.22));
        tint=mix(tint,vec3(.73,.48,.266),dust*.56);
        float ao=(.14+.86*broad.a)*(.29+.71*chip.a);
        // Streaking follows mineral runoff down the relief. Dry exposed
        // benches collect pale dust while shaded incisions retain iron oxide.
        float mineral=.57+.66*broad.b+.42*chip.b;
        float varnish=texture2D(map,vec2(p.x*.088+p.z*.041,p.y*.010)).b;
        float wash=(1.-dust)*smoothstep(.31,.68,varnish);
        diffuseColor.rgb*=tint*ao*mineral*mix(vec3(.72,.69,.65),vec3(1.07,1.06,1.),wash+dust);
        totalEmissiveRadiance+=vec3(.009,.005,.003)*ao;
      `);
  };
  return mat;
}

// Indexed strips with baked occlusion in the slots between ledges.
class Strata {
  pos: number[] = [];
  uv: number[] = [];
  rgb: number[] = [];
  index: number[] = [];
  coarse: number[] = [];
  vertex(p: T.Vector3, u: number, v: number, color: T.Color) {
    this.pos.push(p.x,p.y,p.z);
    this.uv.push(u,v);
    this.rgb.push(color.r,color.g,color.b);
  }
  quad(i: number, stride: number) {
    this.index.push(i,i+stride,i+1, i+1,i+stride,i+stride+1);
  }
  mesh(scene: T.Scene, mat: T.Material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    g.setIndex(this.coarse.length?this.index.concat(this.coarse):this.index);
    g.setDrawRange(0,this.index.length);
    g.computeVertexNormals();
    const mesh = new T.Mesh(g,mat);
    scene.add(mesh);
    return mesh;
  }
}

function dunes(scene: T.Scene, gap: ReturnType<typeof jumpFootprint>) {
  const grid = new Strata();
  // Concentrate the grid under the playable canyon, then stretch the dunes
  // beyond the circuit to the horizon.
  const n = 152;
  const axis=(i:number)=>i*24+Math.sign(i)*Math.max(0,Math.abs(i)-58)**2*5;
  for (let j=0;j<=n;j++) for (let i=0;i<=n;i++) {
    const x = axis(i-n/2)-400, z = axis(j-n/2)-160;
    const crest = Math.sin(x*.011 + .8*Math.sin(z*.006) + z*.004);
    const ripple = Math.sin(x*.039 + .7*Math.sin(z*.018));
    const ravine=1-T.MathUtils.smoothstep(gap(x,z)+5*ripple,42,108);
    const y = -11 + 15*crest + 4*ripple + 3*Math.cos(z*.023)-ravine*133;
    const color = new T.Color(0xf4b976).multiplyScalar((.84+crest*.2)*(1-.87*ravine));
    grid.vertex(new V(x,y,z), x/159,z/170,color);
    if (i<n && j<n) grid.quad(i+j*(n+1),n+1);
  }
  // Wind streaks and mixed gravel are baked at two different scales. The
  // coarse dune field receives very low-frequency tinting from the same tile.
  const random=seededRandom(388), nTex=512;
  const grain=new Uint8Array(nTex*nTex*4);
  for(let y=0;y<nTex;y++) for(let x=0;x<nTex;x++) {
    const u=tau*x/nTex, v=tau*y/nTex;
    const streak=Math.sin(4*u+Math.sin(v)*1.2)+Math.sin(v*3+u*2);
    const ripple=Math.sin(27*u+5*Math.sin(v*2)+3*Math.cos(u*3+v*4)+.25*random());
    const grit=Math.min(255,188+15*streak+8*ripple+49*random());
    grain.set([grit,grit*.978,grit*.936,255],4*(x+y*nTex));
  }
  for(let i=0;i<1400;i++) {
    const x0=Math.floor(random()*nTex), y0=Math.floor(random()*nTex);
    const r=1+random()**4*7;
    for(let y=-Math.ceil(r);y<=r;y++) for(let x=-Math.ceil(r);x<=r;x++) {
      const z=(x*x+y*y*1.65)/(r*r);
      if(z>1) continue;
      const px=4*(((y+y0)&511)*nTex+((x+x0)&511));
      const shade=clamp(.7+(.32*x-.44*y)/r-.35*z+random()*.22,.25,1.2);
      for(let k=0;k<3;k++) grain[px+k]=Math.min(255,grain[px+k]*shade);
    }
  }
  const fine=texture(grain,nTex);
  const sand=new T.MeshLambertMaterial({vertexColors:true,map:fine,bumpMap:fine,bumpScale:.056});
  sand.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec3 wide=texture2D(map,vMapUv*.21).rgb;
      vec3 sand=texture2D(map,vMapUv*1.65).rgb;
      vec3 grain=texture2D(map,vMapUv*5.53).rgb;
      diffuseColor.rgb*=mix(sand,grain,.32)*(.62+.58*wide);
    `);
  };
  const terrain=grid.mesh(scene,sand);
  // Talus is restricted to the inner, evenly spaced part of the grid. Match
  // its exact triangle so rocks stay seated even along the new chasm rims.
  const pos=terrain.geometry.getAttribute('position');
  const ground=(p:T.Vector3)=>{
    const x=(p.x+400)/24+n/2, z=(p.z+160)/24+n/2;
    const u=x-Math.floor(x), v=z-Math.floor(z);
    const i=Math.floor(x)+Math.floor(z)*(n+1);
    const a=pos.getY(i), b=pos.getY(i+1), c=pos.getY(i+n+1), d=pos.getY(i+n+2);
    return u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+b*(1-v)+c*(1-u);
  };
  return {sand,ground};
}

// Rounded mass, asymmetric cleaved faces, undercut foot. The same profile is
// available as a low-resolution silhouette for distant talus fields.
function boulder(segments:number) {
  const g=new T.BufferGeometry();
  const pos:number[]=[], uv:number[]=[], index:number[]=[];
  const levels=segments>6?[[-.94,0],[-.61,.86],[-.06,1],[.26,.96],[.38,.8],[.74,.66],[.89,0]]:
    [[-.92,0],[-.13,1],[.49,.8],[.9,0]];
  levels.forEach(([h,r],j)=>{
    for(let i=0;i<segments;i++) {
      const a=i*tau/segments;
      const w=r*(.86+.106*Math.cos(3*a+h)+.064*Math.sin(5*a+2*h));
      pos.push(Math.cos(a)*w+h*.12,h+r*(.093*Math.cos(a*3)+.106*Math.sin(2*a+h)),Math.sin(a)*w*.89);
      uv.push(i/segments,h);
      const k=j*segments+i, next=j*segments+(i+1)%segments;
      if(j+1<levels.length) index.push(k,k+segments,next,next,k+segments,next+segments);
    }
  });
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Place gravel barycentrically on the actual triangles so it follows uneven
// slopes. A small baked contact patch under each large stone ties it to the soil.
function scatter(banks:Strata,stones:Batch,random:()=>number) {
  const chips=new Batch();
  const a=new V(), b=new V(), c=new V();
  for(let i=0;i<banks.index.length;i+=3) {
    const k=banks.index[i];
    const col=k%9;
    if(col<2||col>5) continue;
    a.fromArray(banks.pos,k*3);
    if(a.y<8) continue;
    b.fromArray(banks.pos,banks.index[i+1]*3);
    c.fromArray(banks.pos,banks.index[i+2]*3);
    const count=random()>.7?6:1;
    for(let j=0;j<count;j++) {
      const t=random(), s=random()*(1-t);
      const p=a.clone().multiplyScalar(1-t-s).addScaledVector(b,t).addScaledVector(c,s);
      const r=.08+.50*random()**3;
      p.y-=r*.09;
      const q=new T.Quaternion().setFromEuler(new T.Euler(.35*random(),6*random(),.2*random()));
      chips.add(p,r,r*(.4+random()*.44),r*.8,random()>.5?0xc49366:0x926445,q);
    }
  }
  const scales=new V(), center=new V();
  for(const entry of stones.entries) {
    scales.setFromMatrixScale(entry.matrix);
    center.setFromMatrixPosition(entry.matrix);
    const radius=scales.x*1.28+2;
    for(let j=0;j<banks.pos.length;j+=3) {
      const dx=center.x-banks.pos[j];
      if(Math.abs(dx)>radius) continue;
      const dz=center.z-banks.pos[j+2];
      const strength=Math.min(1,(dx*dx+dz*dz)/(radius*radius));
      if(strength<1) {
        const shade=.56+.44*strength;
        for(let k=0;k<3;k++) banks.rgb[j+k]*=shade;
      }
    }
  }
  return chips;
}

// Wind-cut shoulders follow the floor of the two low valleys. The middle
// climb deliberately opens out so the mirror field and long drop stay visible.
function valley(scene: T.Scene, track: Track, sand: T.Material, map: T.Texture) {
  const rng = seededRandom(14881);
  const rock = geology(map,false);
  const chips=boulder(9), distant=boulder(5), small=new T.OctahedronGeometry();
  const gravel=new T.MeshLambertMaterial({flatShading:true});
  const pebbles=seededRandom(4472);
  const chunks:{rocks:T.InstancedMesh;far:T.InstancedMesh;grit:T.InstancedMesh}[]=[];
  const sandBlows:T.Vector3[]=[];
  // Offsets from the shoulder. The inner skirts meet below the deck while
  // loose rock and the higher dune crests remain outside the banked rail.
  const widths=[-5,3,7,13,23,35,50,75,110];
  const strength=[0,0,.18,.43,.79,1.2,1.16,.65,0];
  const floor=[-12,-4,-1,0,2,2,1,-4,-30];
  const tint=[.44,.57,.89,.95,.9,.83,.74,.8,.61];
  const rows=40, count=24;
  for(let strip=0;strip<count;strip++) {
    if(strip>=10 && strip<=13) continue;
    const stones=new Batch(), banks=new Strata();
    for(const side of [-1,1]) for(let i=0;i<=rows;i++) {
      const u=(strip+i/rows)/count, d=track.length*u;
      const f=track.sample(d);
      const horiz=new V(f.right.x,0,f.right.z).normalize();
      const drop=T.MathUtils.smoothstep(u,.29,.414)*(1-T.MathUtils.smoothstep(u,.59,.681));
      let cut=0;
      for(const jump of track.jumps) {
        const beyond=Math.max(jump.start-d,d-jump.end);
        cut=Math.max(cut,1-T.MathUtils.smoothstep(beyond,1,35));
      }
      const wave=(freq:number,phase:number)=>Math.sin(tau*u*freq+side*phase);
      const half=f.width*.5;
      const under=f.position.y+f.right.y*side*half;
      const crest=5+wave(24,1.9)*3.6+wave(57,.65)*2+wave(9,1.7)*6;
      const start=banks.pos.length/3;
      for(let k=0;k<widths.length;k++) {
        const j=side===1?k:widths.length-1-k;
        const offset=half+widths[j];
        const p=f.position.clone().addScaledVector(horiz,offset*side);
        const ripple=Math.cos(p.x*.105+p.z*.084)+.55*Math.sin(p.x*.23-p.z*.14);
        const relief=strength[j]*(crest+1.62*ripple+1.22*wave(110,1));
        const y=under+floor[j]+relief;
        const retreat=T.MathUtils.smoothstep(j,5,8);
        p.y=T.MathUtils.lerp(T.MathUtils.lerp(y,-38,Math.max(retreat,drop)),-184,cut);
        const color=new T.Color(0xf5bd89).multiplyScalar(tint[j]*(1.15+.085*ripple)*(1-.85*cut));
        banks.vertex(p,p.x/21,p.z/21,color);
        if(k<widths.length-1 && i<rows) banks.quad(start+k,widths.length);
        if(j<3 || j>6 || drop>.45 || cut>0 || i===rows) continue;
        if(j===3 && rng()<.066) sandBlows.push(p.clone().addScaledVector(up,3));
        if(rng()<.73) continue;
        // Scatter broken shelves at the crest and chips near the road.
        const size=j===3 ? .6+rng()**2*4.5 : .8+rng()**2*14;
        const q=new T.Quaternion().setFromEuler(new T.Euler(rng()*.5,rng()*6,rng()*.25));
        p.y-=size*.27;
        stones.add(p,size,size*(.74+rng()*.74),size*.78,0xede3d4,q);
        if(size>4) {
          const dir=side*(rng()>.5?1:-1);
          stones.add(p.clone().addScaledVector(f.tangent,size*.76*dir),size*.56,size*.75,size*.65,0xfaf1d5,q);
          stones.add(p.clone().addScaledVector(f.tangent,-size*.8*dir),size*.77,size*.55,size*.49,0xd9c4b1,q);
        }
        if(j===4 && size>7) {
          stones.add(p.clone().addScaledVector(up,size*.43),size*.85,size*.4,size*.79,0xf8ecd5,q);
        }
      }
    }
    const grit=scatter(banks,stones,pebbles).build(scene,small,gravel);
    banks.mesh(scene,sand).receiveShadow=true;
    const cluster=stones.build(scene,chips,rock);
    cluster.castShadow=cluster.receiveShadow=true;
    chunks.push({rocks:cluster,far:stones.build(scene,distant,rock),grit});
  }
  const drift=steam(scene,sandBlows,true);
  return (pos:T.Vector3,time:number)=>{
    for(const {rocks,far,grit} of chunks) {
      const bounds=rocks.boundingSphere!;
      const gap=bounds.center.distanceTo(pos)-bounds.radius;
      rocks.visible=gap<220;
      far.visible=!rocks.visible && gap<830;
      grit.visible=gap<154;
    }
    drift(time);
  };
}

function desert(scene: T.Scene, track: Track): Animate {
  const random = seededRandom(42);
  const map = sandstone();
  const gap=jumpFootprint(track);
  const {sand,ground}=dunes(scene,gap);
  const updateValley=valley(scene,track,sand,map);
  const rock = geology(map);
  const cells = new Map<string, Strata>();
  // Layers progress from the wide talus apron to the projecting capstone.
  const ledges = [[0,1,.52],[.24,.93,.8],[.33,.76,.95],[.36,.72,.67],[.4,.74,.9],
    [.58,.67,.88],[.59,.65,.65],[.62,.68,1],[.78,.63,1],[.81,.54,.72],
    [.9,.52,.88],[.935,.55,.65],[.95,.59,.88],[.99,.58,1.12],[1,.54,1.38],[1.01,0,1.32]];
  const distant = ledges.filter((_,i) => [0,2,5,8,10,12,14,15].includes(i));
  function mesa(p: T.Vector3, radius: number, top: number, base = -38, sides = 16, layers = ledges) {
    if(gap(p.x,p.z)<radius+112) base=-182;
    const close=layers!==distant;
    const block=close?353:720;
    const key=block+':'+Math.floor(p.x/block)+':'+Math.floor(p.z/block);
    let cell=cells.get(key);
    if(!cell) cells.set(key,cell=new Strata());
    const seed=random()*tau, squeeze=.64+random()*.35, skew=random()*.15-.075;
    const tint=new T.Color().setRGB(.84,.73+random()*.18,.72+random()*.24);
    const ribs=Array.from({length:sides},()=>random());
    const detail=seededRandom(Math.floor(seed*138257));
    const divisions=sides*2;
    const flutes=Array.from({length:divisions},()=>detail());
    const offset=cell.pos.length/3;
    const profile:number[][]=[];
    for(let i=0;i<layers.length;i++) {
      const [h,r,light]=layers[i];
      const [last,lower]=layers[Math.max(0,i-1)];
      if(close && i>0 && h-last>.095 && lower>0 && r>0) {
        const mid=last+(h-last)*(.36+detail()*.27);
        const edge=lower*.5+r*.5;
        profile.push([mid-.007,edge+.021,.82],[mid,edge-.012,.49]);
      }
      const taper=close && i>0 && i<layers.length-1 ? .97+detail()*.076:1;
      profile.push([h,r*taper,light]);
    }
    profile.forEach(([h,r,light],j)=>{
      for(let k=0;k<divisions;k++) {
        const a=k*tau/divisions, b=a+seed;
        const rib=ribs[Math.floor(k*sides/divisions)];
        const flute=flutes[k];
        const lobes=.072*Math.sin(a*3+seed+h)+.05*Math.sin(a*5+9*h+seed);
        const blockEdge=.035*Math.floor(2.6*Math.sin(3*a+seed+h*8));
        const erosion=close?.065*(flute-.5)+.039*(detail()-.5):0;
        const width=radius*r*clamp(.68+rib*.22+lobes+blockEdge+erosion,.51,.98);
        const slope=Math.cos(a*2+seed+h)*.033+(rib-.5)*.026+(flute-.5)*.022;
        const y=base+(top-base)*(h+slope*r+(detail()-.5)*.012*r);
        const pos=new V(p.x+Math.cos(b)*width+radius*h*skew,y,p.z+Math.sin(b)*width*squeeze);
        const cavity=.5+.4*rib+.24*flute;
        const color=tint.clone().multiplyScalar(light*cavity);
        cell!.vertex(pos,k/divisions,h,color);
        if(j<profile.length-1) {
          const i=offset+j*divisions+k, next=offset+j*divisions+(k+1)%divisions;
          cell!.index.push(i,i+divisions,next, next,i+divisions,next+divisions);
        }
      }
    });
    // The far silhouette reuses the same vertex stream and normals. Decimate
    // its radial and vertical sampling without rebuilding any GPU buffers.
    for(let j=0;j<profile.length-1;j+=2) {
      const rise=Math.min(2,profile.length-1-j)*divisions;
      for(let k=0;k<divisions;k+=2) {
        const i=offset+j*divisions+k, edge=offset+j*divisions+(k+2)%divisions;
        cell.coarse.push(i,i+rise,edge, edge,i+rise,edge+rise);
      }
    }
  }


  // Start in open terrain, climb onto a huge exposed ridge, then thread the canyon.
  const boulders = Array.from({length:8},() => new Batch());
  for (let d=0;d<track.length;d+=44) {
    const u = d/track.length;
    const slot = u>.68 && u<.94;
    for (const side of [-1,1]) {
      if (slot || (u<.34 && random()<.34) || (u>.58 && random()<.26)) {
        const radius = slot ? 33+random()*53 : 56+random()*111;
        const {p} = site(track,d,side*(radius+corridor+random()*(slot?8:85)));
        const size = Math.min(radius,(clearance(track,p)-corridor)/1.03);
        if (size>22) {
          mesa(p,size, p.y+37+random()*(slot?117:163));
          const chimney = p.clone().lerp(track.sample(d).position,.37);
          const r = Math.min(size*.48,(clearance(track,chimney)-corridor)/1.03);
          if (r>13) mesa(chimney,r,p.y+15+random()*88,-28,11);
        }
      }
      for (let j=0;j<5;j++) {
        const size = 3+random()**2*16;
        const {p} = site(track,d+random()*45,side*(corridor+size*1.9+random()*52));
        p.y = ground(p)-size*.18;
        boulders[Math.floor(u*8)].add(p,size,size*(1+random()),size*.9,random()<.5?0xad5430:0xdd8760,
          new T.Quaternion().setFromEuler(new T.Euler(random(),random(),random())));
      }
    }
  }
  for (let i=0;i<190;i++) {
    const p = new V(random()*4700-2700,0,random()*3960-2100);
    const gap = clearance(track,p);
    if(gap<198) continue;
    const r = Math.min(gap-64,120+random()*275);
    if(Math.hypot(p.x+729,p.z+323)<r*.8+251) continue;
    mesa(p,r,68+random()**1.6*340,-53,11,distant);
    if(random()<.52) mesa(p,r*.51,290+random()*162,-30,9,distant);
  }
  // Natural bridges grow down into their piers. The loft follows a parabolic
  // intrados with a broken run of capstones and a fluted, undercut underside.
  for(const u of [.047,.288,.715,.891]) {
    const d = track.length*u;
    if(overflight(track,d,96)) continue;
    const {p,right,ahead} = site(track,d,0);
    for(const s of [-1,1]) {
      const edge = site(track,d,s*106).p;
      mesa(edge,67,p.y+105+random()*34);
      mesa(site(track,d,s*86).p,51,p.y+101,-23,16,ledges);
    }
    const span=new Strata();
    const segments=34, rings=47;
    const pattern=seededRandom(d*100);
    const pow=(v:number)=>Math.sign(v)*Math.pow(Math.abs(v),.72);
    for(let i=0;i<=rings;i++) {
      const t=i/rings*2-1, x=t*87;
      const plane=pattern()-.5;
      const foot=58-47*t*t+3.1*Math.sin(8*t+d)+plane*3.8;
      const roof=96-8*t*t+6*Math.sin(7*t)+plane*3.3;
      for(let j=0;j<segments;j++) {
        const theta=tau*j/segments, a=pow(Math.sin(theta)), b=pow(Math.cos(theta));
        const weathering=1+.064*Math.cos(theta*9+t)+.072*Math.sin(3*theta+9*t)+plane*.044;
        const y=(foot+roof)*.5+a*weathering*(roof-foot)*.5+1.1*(pattern()-.5);
        const z=b*weathering*(29+22*t*t+5*Math.sin(x*.11))+Math.sin(x*.045)*7;
        const pos=p.clone().addScaledVector(right,x).addScaledVector(up,y).addScaledVector(ahead,z);
        const shade=clamp(.80+.22*a+.12*plane+.09*Math.sin(8*theta),.35,1.15);
        span.vertex(pos,t,theta,new T.Color(shade,shade*.86,shade*.79));
        if(i<rings) {
          const k=i*segments+j, edge=i*segments+(j+1)%segments;
          span.index.push(k,k+segments,edge,edge,k+segments,edge+segments);
        }
      }
    }
    const arch=span.mesh(scene,rock);
    arch.castShadow=arch.receiveShadow=true;
  }
  const terrain = [...cells.values()].map(cell => {
    const mesh = cell.mesh(scene,rock);
    mesh.geometry.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    return {mesh,fine:cell.index.length,coarse:cell.coarse.length};
  });
  const chip = new T.IcosahedronGeometry(1), grit = new T.MeshLambertMaterial();
  const talus = boulders.map(batch => batch.build(scene,chip,grit));


  // Sunspire: a molten-salt receiver and its stepped fan of gold-blue heliostats.
  const metal = new Batch(), mirrors = new Batch(), light = new Batch();
  abutments(track,metal,light);
  const core = new V(-729,0,-323);
  const center = (y: number) => core.clone().setY(y);
  const shell = new Batch();
  shell.add(center(101),38,263,38,0x593734);
  shell.add(center(252),29,103,29,0xd68136);
  shell.add(center(343),19,115,19,0x6a4136);
  shell.add(center(411),4,80,4,0xdab999);
  shell.build(scene,pipe(18),alloy());
  for(let i=0;i<8;i++) {
    const a = tau*i/8, dir = new V(Math.cos(a),0,Math.sin(a));
    const at = (r: number,y: number) => center(y).addScaledVector(dir,r);
    metal.beam(at(74,-31),at(32,224),16,0xd4b793);
    metal.beam(at(32,226),at(65,329),9,0x523838);
    metal.beam(at(65,328),at(37,404),8,0x9d674b);
    light.beam(at(30,226),at(30,300),14,0xffcd73);
  }
  for(let row=0;row<6;row++) {
    const count = row*6+27;
    for(let i=0;i<count;i++) {
      const a = tau*i/count;
      const p = center(26+row*6).add(new V(Math.cos(a),0,Math.sin(a)).multiplyScalar(105+row*31));
      const q = new T.Quaternion().setFromUnitVectors(up,center(270).sub(p).normalize());
      mirrors.add(p,20,1.3,20,i%4===0?0xb69474:0x57667a,q);
      metal.beam(p,p.clone().setY(-30),2.4,0x734634);
    }
  }
  for(const u of [.015,.125,.203,.357,.411,.591,.668,.829,.966]) {
    for(const side of [-1,1]) for(let j=0;j<3;j++) {
      const {p,yaw} = site(track,u*track.length+j*14,39*side);
      const h = p.y+36-j*4;
      metal.beam(p.clone().setY(ground(p)-4),p.clone().setY(h),1.1,0x703e31);
      metal.add(p.clone().setY(h-11),1.3,22,5.5,j===1?0xffe3b0:0xd34318,yaw);
      light.add(p.clone().setY(h),1.6,.6,5.8,0xffbe54,yaw);
      metal.add(p.clone().setY(h-17),1.5,1.5,5.6,0x612f28,yaw);
    }
  }
  metal.build(scene,plain(),alloy()).castShadow = true;
  mirrors.build(scene,plain(),new T.MeshStandardMaterial({metalness:.72,roughness:.24}));
  light.build(scene,plain(),lamps());
  return (time,distance) => {
    const pos = track.sample(distance).position;
    updateValley(pos,time);
    for (const {mesh,fine,coarse} of terrain) {
      const bounds = mesh.geometry.boundingSphere!;
      const gap=bounds.center.distanceTo(pos)-bounds.radius;
      mesh.visible=gap<1850;
      mesh.castShadow=gap<298;
      if(gap<532) mesh.geometry.setDrawRange(0,fine);
      else mesh.geometry.setDrawRange(fine,coarse);
    }
    for (const m of talus) {
      const bounds = m.boundingSphere!;
      m.visible = bounds.center.distanceToSquared(pos) < (bounds.radius + 880)**2;
    }
  };
}

// Entrypoint is called once per course. Animation receives absolute visual time.
export function addLandscape(scene: T.Scene, track: Track): Animate {
  if(track.id === 'desert') return desert(scene,track);
  if(track.id === 'industrial') return industrial(scene,track);
  return () => {};
}


// Separate diffuse and emission masks keep windows legible in the shade.
function foundrySkin() {
  const n=512, random=seededRandom(744);
  const base=new Uint8Array(n*n*4), light=new Uint8Array(n*n*4), relief=new Uint8Array(n*n*4);
  const wall=Array.from({length:64},()=>153+random()*66);
  const slots=Array.from({length:32*16},()=>random());
  const drip=Array.from({length:n},()=>random());
  // Recessed cooling fins, raised seams and strip windows share a repeatable tile.
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const index=4*(x+y*n), xx=x%64, yy=y%64;
    const bay=wall[(x>>6)+8*(y>>6)];
    const seam=Math.min(xx,yy,63-xx,63-yy);
    const aperture=yy>=34 && yy<45 && xx>4 && xx<60 && bay>171;
    const grille=bay<183 && yy>5 && yy<(bay>171?29:57) && xx>7 && xx<56;
    const latch=(xx===6||xx===57)&&(yy===6||yy===57);
    const conduit=xx>49 && xx<56 && bay>201;
    const wear=drip[x]*36*(1-yy/64)+random()*16;
    const cavity=Math.max(0,1-seam*.15);
    const value=latch?39:seam===0?51:seam===1?225:aperture?42:grille?(yy%4===0?143:56):
      conduit?(xx===50?215:95):bay-wear-cavity*64;
    const rust=drip[x]>.73?Math.max(0,30-yy):0;
    base.set([value+rust,value-rust*.5,value-rust,255],index);
    const slot=slots[(x>>4)+32*(y>>5)];
    if(aperture && x%16>1 && slot>.47 && yy!==37)
      light.set(slot>.79 ? [255,155,52,255] : [125,193,218,255],index);
    relief[index]=seam===0||aperture?35:grille?(yy%4===0?162:69):conduit?224:156;
  }
  // Pack the bump height in red and roughness in green.
  for(let i=0;i<relief.length;i+=4)relief[i+1]=relief[i]<50?78:Math.min(246,base[i]+47);
  const surface=texture(relief,n);surface.colorSpace=T.NoColorSpace;
  const skin=new T.MeshStandardMaterial({
    map:texture(base,n),emissiveMap:texture(light,n),emissive:0xffffff,
    emissiveIntensity:1.6,roughness:.81,roughnessMap:surface,bumpMap:surface,bumpScale:.14,metalness:.42
  });
  // Stagger the tiles across the skyline and keep storeys at architectural scale.
  skin.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vec2 panelScale = vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
      vec2 panelUV = uv * max(vec2(.55), panelScale / vec2(67.,91.))
        + floor(instanceMatrix[3].xz)*.125;
      vMapUv=vEmissiveMapUv=vBumpMapUv=vRoughnessMapUv=panelUV;
    `);
  };
  return skin;
}

// Weathered sheet steel for bridge trusses, ducts and rotor cowlings.
// The same tile modulates roughness to catch grazing light along worn edges.
function sheetSteel() {
  const rng=seededRandom(324);
  const n=256, pixels=new Uint8Array(n*n*4);
  const drips=Array.from({length:n},()=>rng()**3);
  for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
    const x=i%64, y=j%32, oxide=(32-y)*drips[i];
    const seam=x===0||y===0, rim=x===1||y===31;
    const rivet=(x===5||x===59)&&(y===4||y===28);
    const v=seam?91:rivet?125:rim?245:214+rng()*36-oxide;
    pixels.set([v,v-oxide*.3,v-oxide*.66,255],4*(i+j*n));
  }
  const map=texture(pixels,n);
  return new T.MeshStandardMaterial({map,roughnessMap:map,roughness:.84,metalness:.47});
}

function industrial(scene: T.Scene, track: Track): Animate {
  const random=seededRandom(1018);
  const abyss=jumpFootprint(track);
  const skin=foundrySkin(), painted=sheetSteel(), lit=lamps();
  const deck=new Batch(), wall=new Batch(), frames=new Batch(), trim=new Batch();
  abutments(track,frames,trim);
  const chimney=new Batch(), collars=new Batch(), pipes=new Batch(), beacons=new Batch();
  const dark=0x283442, grey=0x6d8292, bone=0xd1d3c8, rust=0xc8522b, gold=0xff8b39;
  const palette=[grey,bone,0x99a7af,0x566775,0xbdaf9a,0xaf7461];
  const box=plain(), tube=pipe(10);
  const plumes:T.Vector3[]=[];
  const details=seededRandom(771);

  // A production floor, a middle tier of windowed blocks, then distant arcologies.
  deck.add(new V(0,furnaceFloor-14,0),6200,31,6200,0x162633);
  for(let x=-2400;x<=2400;x+=142) for(let z=-2150;z<=2150;z+=142) {
    const p=new V(x+random()*46,0,z+random()*46);
    const gap=clearance(track,p);
    if (gap>1450) continue;
    const y=gap<128?7:random()**2*87;
    const depth=abyss(p.x,p.z);
    // Leave the space under the missing spans open to the furnace floor.
    if(depth>128) deck.add(p.clone().setY((y+furnaceFloor-2.5)/2),130,y-2.5-furnaceFloor,130,dark);
    if (gap<139 || random()<.3) continue;
    const h=55+random()**2*(gap<322?228:478);
    const w=45+random()*61;
    const color=palette[Math.floor(random()*palette.length)];
    wall.add(p.clone().setY(h*.5),w,h,w,color);
    if(h>240) {
      frames.add(p.clone().setY(h*.61),w*1.04,12,w*1.04,dark);
      trim.add(p.clone().setY(h*.61+7),w*1.01,1.6,w*1.01,0xffaf53);
    }
    frames.add(p.clone().setY(h),w*1.08,8,w*1.08,dark);
    if (random()<.7) wall.add(p.clone().setY(h*1.11),w*.65,h*.23,w*.65,color);
    if (random()<.34) {
      frames.add(p.clone().setY(h+45),4,90,4,bone);
      trim.add(p.clone().setY(h+90),5,3,5,0xff4224);
    }
  }
  // Tanks and flues share a footprint. Sleeve and warning strips wrap the stack.
  function stack(p:T.Vector3, h:number, r:number, smoke:boolean) {
    const point=(y:number)=>p.clone().setY(y);
    chimney.add(point((h+furnaceFloor)/2),r,h-furnaceFloor,r,smoke?bone:grey);
    collars.add(point(h-14),r*1.04,17,r*1.04,rust);
    collars.add(point(h),r*1.13,6,r*1.13,dark);
    collars.add(point(h*.53),r*1.15,4,r*1.15,dark);
    collars.add(point(h*.56),r*1.07,2,r*1.07,bone);
    beacons.add(point(h-5),r*1.08,1.6,r*1.08,0xff4b15);
    if(smoke) plumes.push(point(h+4));
  }
  for(let d=30;d<track.length;d+=146) {
    const u=d/track.length;
    for(const side of [-1,1]) {
      if(u>.39 && u<.61) continue;
      const {p,yaw,ahead,right}=site(track,d,side*(70+random()*51));
      const height=p.y+random()*112;
      const width=35+random()*38;
      if(clearance(track,p)<width*.8+corridor) continue;
      const place=(y:number,x=0,z=0)=>p.clone().setY(y).addScaledVector(right,side*x).addScaledVector(ahead,z);
      if(random()<.37) {
        stack(p,height+74,9+random()*10,true);
        stack(place(0,22,29),height+35,11,false);
        stack(place(0,22,-29),height+35,11,false);
      } else {
        wall.add(place((height+furnaceFloor)/2),width,height-furnaceFloor,width,palette[Math.floor(random()*palette.length)],yaw);
        frames.add(place(height),width+4,5,width+4,dark,yaw);
        frames.add(place(height+6),width*.71,10,width*.82,grey,yaw);
        trim.add(place(height-4),width+1,1.1,width+1,gold,yaw);
        // Offset extractor hoods, maintenance decks and pipe saddles break the
        // silhouette of the buildings closest to the racing line.
        const edge=-width*.5, tint=details()<.54?rust:bone;
        const span=.54*width, apron=height-11;
        frames.add(place(apron,edge,0),9,12,span,dark,yaw);
        frames.add(place(apron+5,edge-3),6,3,span+2,tint,yaw);
        for(let i=-3;i<=3;i++)
          frames.add(place(apron-1,edge-4.6,i*span/8),1.8,8,1.1,grey,yaw);
        for(let y=apron-11;y>-22;y-=25+details()*20) {
          frames.add(place(y),width+6,2.8,width+6,dark,yaw);
          frames.add(place(y+1.6),width+7,.6,width+7,tint,yaw);
          trim.add(place(y-.6,edge-3.1),.45,.58,span*.82,0xffb855,yaw);
          for(const z of [-1,1]) {
            frames.add(place(y,edge-2,width*.32*z),6,3.5,6,tint,yaw);
            frames.beam(place(y-1,edge-3,width*.29*z),place(y-11,edge,width*.43*z),1.5,grey);
          }
        }
        for(let k=0;k<3;k++) {
          const t=height+8+details()*24, x=width*.19;
          const z=width*(k-1)*.18;
          pipes.add(place((height+t)/2,x,z),2.2,t-height,2.2,dark);
          collars.add(place(t,x,z),2.55,3,2.55,tint);
          beacons.add(place(t+1.5,x,z),2.35,.57,2.35,gold);
        }
        for(const z of [-1,1]) {
          frames.add(place(height*.5-17,-width/2,width*.43*z),4,height+39,5,dark,yaw);
          pipes.add(place(height*.5-24,-width/2-1,width*.32*z),2.2,height+48,2.2,rust);
        }
      }
    }
  }

  // Slung crane bridges. All service crossings clear the official race gantries.
  for(const u of [.018,.064,.133,.148,.233,.29,.374,.621,.73,.746,.849,.917,.986]) {
    if(overflight(track,track.length*u,72)) continue;
    const {p,yaw,right,ahead}=site(track,track.length*u,0);
    const h=p.y+54+random()*36;
    const at=(x:number,y:number,z=0)=>p.clone().setY(y).addScaledVector(right,x).addScaledVector(ahead,z);
    for(const side of [-1,1]) {
      frames.add(at(64*side,(h+21+furnaceFloor)/2),13,h+21-furnaceFloor,19,grey,yaw);
      for(const z of [-9,9]) {
        frames.add(at(57*side,h*.5-20,z),2.4,h+75,2.6,dark,yaw);
        frames.add(at(64*side,h*.5-20,z*1.1),2,h+72,1.7,rust,yaw);
      }
      frames.add(at(64*side,h+14),16,11,24,rust,yaw);
      frames.beam(at(48*side,h),at(64*side,h-33),5,bone);
      frames.beam(at(64*side,h+21),at(113*side,h),1.1,dark);
      trim.add(at(64*side,h+22),5,2,7,0xff4311,yaw);
      frames.add(at(0,h+side*6),245,2,12,rust,yaw);
      trim.add(at(0,h-7,side*5),172,.65,1,gold,yaw);
      for(let x=-120;x<120;x+=15) {
        frames.beam(at(x,h-6,side*5),at(x+15,h+6,side*5),1.35,bone);
      }
    }
    const x=random()*68-34;
    frames.add(at(x,h-11),23,8,15,dark,yaw);
    trim.add(at(x,h-14,0),24,.7,16,0xffce65,yaw);
    const horizontal=yaw.clone().multiply(new T.Quaternion().setFromAxisAngle(new V(0,0,1),Math.PI/2));
    pipes.add(at(0,h+1),4,267,4,grey,horizontal);
  }

  // Sweeping piping runs at rail height create hard parallax through Cinder Works.
  const sections:T.InstancedMesh[]=[];
  const conduit=pipe(8), clampRing=pipe(7);
  for(const [start,finish,side] of [
    [.666,.715,1],[.711,.777,-1],[.746,.801,1],[.822,.894,-1],[.863,.96,1]
  ]) {
    const local=new Batch(), joints=new Batch();
    for(let d=track.length*start;d<track.length*finish;d+=24) {
      const {p,yaw}=site(track,d,side*44), end=site(track,d+24,side*44).p;
      const dir=end.clone().sub(p);
      const q=new T.Quaternion().setFromUnitVectors(up,dir.clone().normalize());
      frames.add(p.clone().setY((p.y+21+furnaceFloor)/2),4,p.y+21-furnaceFloor,6,dark,yaw);
      for(let j=0;j<3;j++) {
        const height=1+j*7;
        local.add(p.clone().lerp(end,.5).addScaledVector(up,height),2.6,dir.length()+1.4,2.6,j===1?rust:grey,q);
        joints.add(p.clone().addScaledVector(up,height),3,1.8,3,bone,q);
      }
      trim.add(p.clone().addScaledVector(up,20),3,.9,5,0xff4d13,yaw);
    }
    const run=local.build(scene,conduit,painted);
    run.castShadow=true;
    sections.push(run,joints.build(scene,clampRing,painted));
  }

  deck.build(scene,box,skin);
  wall.build(scene,box,skin).castShadow=true;
  frames.build(scene,box,painted).castShadow=true;
  trim.build(scene,box,lit);
  chimney.build(scene,tube,skin).castShadow=true;
  collars.build(scene,tube,painted);
  pipes.build(scene,conduit,painted).castShadow=true;
  beacons.build(scene,tube,lit);

  const turn=turbines(scene,track,painted);
  const billow=steam(scene,plumes);
  return (time,distance)=>{
    const pos=track.sample(distance).position;
    for(const run of sections) {
      const bounds=run.boundingSphere!;
      run.visible=bounds.center.distanceToSquared(pos)<(bounds.radius+1400)**2;
    }
    turn(time,distance);
    billow(time);
  };
}


function turbines(scene:T.Scene,track:Track,steel:T.Material):Animate {
  const rings=new Batch(), cables=new Batch(), tanks=new Batch(), rods=new Batch(), glow=new Batch();
  const rotors: {obj:T.InstancedMesh; drive:T.Quaternion; speed:number}[]=[];
  const blade=plain(), axis=new V(0,0,1);
  const placements=[
    [.025,1,42],[.046,-1,49],[.117,1,68],[.191,-1,43],[.219,-1,40],[.322,1,52],
    [.424,1,117],[.473,-1,138],[.518,1,126],[.584,-1,98],[.781,1,54],[.948,-1,62]
  ];
  for(const [u,side,r] of placements) {
    const {p,ahead,right}=site(track,u*track.length,side*(r*1.14+46));
    if(clearance(track,p)<r*1.14+corridor) continue;
    p.y+=r*.56;
    const norm=right.multiplyScalar(-side*.86).addScaledVector(ahead,-.72).normalize();
    const drive=new T.Quaternion().setFromUnitVectors(axis,norm);
    const q=new T.Quaternion().setFromUnitVectors(up,norm);
    const point=(z:number)=>p.clone().addScaledVector(norm,r*z);
    const mast=point(-.33);
    tanks.add(mast.clone().setY((p.y+furnaceFloor)/2),r*.36,p.y-furnaceFloor,r*.36,0x4c6571);
    tanks.add(point(-.26),r,.3*r,r,0x192433,q);
    tanks.add(point(-.17),r*1.04,.12*r,r*1.04,0xad4d2b,q);
    tanks.add(point(-.088),r*.95,.052*r,r*.95,0x0c1623,q);
    tanks.add(point(.037),r*.21,.24*r,r*.21,0x9cadb0,q);
    tanks.add(point(.172),r*.14,.037*r,r*.14,0x29333f,q);
    rings.add(p,r,r,r,0x6f818e,drive);
    cables.add(point(.019),r*.906,r*.906,r*.906,0xff712e,drive);
    cables.add(point(.138),r*.22,r*.22,r*.22,0xffbb5f,drive);
    const blades=new Batch();
    for(let i=0;i<16;i++) {
      const a=i*tau/16;
      const dir=new V(Math.cos(a),Math.sin(a),0);
      const local=new T.Quaternion().setFromAxisAngle(axis,a);
      const rim=dir.clone().applyQuaternion(drive);
      const anchor=drive.clone().multiply(local);
      rods.add(p.clone().addScaledVector(rim,r),r*.227,r*.09,r*.38,
        i%4===0?0x9e4529:0x232f3e,anchor);
      glow.add(point(.2).addScaledVector(rim,r),r*.075,r*.029,r*.018,0xff6040,anchor);
      local.multiply(new T.Quaternion().setFromAxisAngle(across,.46));
      local.multiply(new T.Quaternion().setFromAxisAngle(axis,.16));
      blades.add(dir.multiplyScalar(r*.53),r*.684,r*.103,r*.036,i%2?0xa1b7c0:0x63747f,local);
    }
    const obj=blades.build(scene,blade,steel);
    obj.position.copy(p);
    obj.quaternion.copy(drive);
    rotors.push({obj,drive,speed:side*77/r});
  }
  tanks.build(scene,pipe(24),steel).castShadow=true;
  rings.build(scene,new T.TorusGeometry(1,.086,6,32),steel);
  rods.build(scene,blade,steel);
  glow.build(scene,blade,lamps());
  cables.build(scene,new T.TorusGeometry(1,.02,3,28),lamps());
  return (time,distance)=>{
    const pos=track.sample(distance).position;
    for(const {obj,drive,speed} of rotors) {
      obj.visible=pos.distanceToSquared(obj.position)<1720**2;
      if(obj.visible) {
        obj.quaternion.copy(drive);
        obj.rotateZ(time*speed);
      }
    }
  };
}

// Instanced steam puffs drift and expand from their individual chimney mouths.
// Screen-facing quads are offset in view space, preserving a single draw call.
function steam(scene:T.Scene, sources:T.Vector3[], dust=false) {
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,fog:true,
    defines:dust?{WIND:1}:{},
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),clock:{value:0}},
    vertexShader:`
      #include <fog_pars_vertex>
      varying vec2 coord;
      varying float age;
      uniform float clock;
      void main(){
        vec3 center=instanceMatrix[3].xyz;
        float seed=float(gl_InstanceID);
        #ifdef WIND
        age=fract(seed*.5+clock*.15+center.x*.08);
        center.y+=age*5.;
        center.x+=age*13.;
        vec4 mvPosition=modelViewMatrix*vec4(center,1.);
        mvPosition.xy+=position.xy*vec2(38.+age*21.,10.+age*13.);
        #else
        age=fract(seed*.125+clock*.086+center.x*.08);
        center.y+=age*175.;
        center.x+=age*age*108.+sin(seed+clock*.63)*6.;
        center.z+=cos(seed+clock*.45)*7.;
        vec4 mvPosition=modelViewMatrix*vec4(center,1.);
        mvPosition.xy+=position.xy*(37.+age*119.);
        #endif
        gl_Position=projectionMatrix*mvPosition;
        coord=uv*2.-1.;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec2 coord;
      varying float age;
      void main(){
        float width=1.-smoothstep(.0,1.,dot(coord,coord));
        float fade=(1.-age)*smoothstep(.0,.09,age);
        #ifdef WIND
        float curl=sin(coord.x*6.+coord.y*8.-age*5.);
        float gust=.69+.17*sin(coord.x*15.+coord.y*12.+age*7.+curl)+.1*cos(39.*coord.x+24.*coord.y-age*11.+3.*curl);
        gl_FragColor=vec4(vec3(1.26,.67,.28),width*width*fade*.54*gust);
        #else
        gl_FragColor=vec4(vec3(.55,.61,.67)*(1.+coord.y*.3),width*width*fade*.42);
        #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const steam=new Batch();
  for(const p of sources) for(let i=0;i<(dust?2:8);i++) steam.add(p,1,1,1,0xffffff);
  const cloud=steam.build(scene,new T.PlaneGeometry(),material);
  cloud.frustumCulled=false;
  return (time:number) => {material.uniforms.clock.value=time;};
}
