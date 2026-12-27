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

// Tiled value noise. Generate sediment bands and fracture detail once at load, not per fragment.
function sandstone() {
  const rand = seededRandom(302);
  const noise = Float32Array.from({length:65536}, () => rand()-.5);
  function sample(x: number, y: number) {
    const i = Math.floor(x), j = Math.floor(y);
    const v = (a: number,b: number) => noise[(a&255) + (b&255)*256];
    x -= i; y -= j;
    x *= x*(3-2*x); y *= y*(3-2*y);
    return (v(i,j)*(1-x)+v(i+1,j)*x)*(1-y) + (v(i,j+1)*(1-x)+v(i+1,j+1)*x)*y;
  }
  // A tileable low-frequency field breaks up the straight lines of the sediment.
  function grain(u:number,v:number,n:number) {
    const x=u*n, y=v*n;
    const i=Math.floor(x), j=Math.floor(y), a=x-i, b=y-j;
    const read=(ix:number,iy:number)=>noise[(ix&(n-1))+256*(iy&(n-1))];
    return ((1-a)*read(i,j)+a*read(i+1,j))*(1-b)+((1-a)*read(i,j+1)+a*read(i+1,j+1))*b;
  }
  const n = 512, bytes = new Uint8Array(n*n*4);
  for (let j=0;j<n;j++) for (let i=0;i<n;i++) {
    const u = i/n, v = j/n;
    const ore = grain(u,v,8)*.7 + grain(u,v,16)*.45;
    const chips = sample(u*256,v*256)*.7 + grain(u,v,64)*.5;
    const y = v + .017*ore + .011*Math.sin(tau*u) + .002*Math.sin(tau*(u*4+v*3)) + .003*chips;
    const rock = chips*.54 + .48*sample(u*256,y*256) + .48*grain(u,v,128);
    const band = sample(0,y*256);
    const streak = Math.abs(grain(u+.02*ore, y*.5+.007*chips,32));
    const fracture = Math.max(0,.065-streak)*5;
    const stratum = Math.sin(tau*y*3) + .52*Math.sin(tau*y*8) + .22*Math.cos(tau*u*7);
    const tone = clamp(.81 + band*.17 + rock*.4 + ore*.32 - fracture + stratum*.077 + (rand()-.5)*.23, .26, 1.25);
    const sand = clamp(stratum*.35+.42-ore*1.35,0,1);
    bytes.set([198*tone, (107+40*sand)*tone, (68+39*sand)*tone,255],4*(i+j*n));
  }
  return texture(bytes, n);
}

// Indexed strips with baked occlusion in the slots between ledges.
class Strata {
  pos: number[] = [];
  uv: number[] = [];
  rgb: number[] = [];
  index: number[] = [];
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
    g.setIndex(this.index);
    g.computeVertexNormals();
    const mesh = new T.Mesh(g,mat);
    scene.add(mesh);
    return mesh;
  }
}

function dunes(scene: T.Scene) {
  const grid = new Strata();
  const n = 88;
  for (let j=0;j<=n;j++) for (let i=0;i<=n;i++) {
    const x = (i-n/2)*76, z = (j-n/2)*76;
    const crest = Math.sin(x*.011 + .8*Math.sin(z*.006) + z*.004);
    const ripple = Math.sin(x*.039 + .7*Math.sin(z*.018));
    const y = -11 + 15*crest + 4*ripple + 3*Math.cos(z*.023);
    const color = new T.Color(0xf4b976).multiplyScalar(.84+crest*.2);
    grid.vertex(new V(x,y,z), x/159,z/170,color);
    if (i<n && j<n) grid.quad(i+j*(n+1),n+1);
  }
  const random = seededRandom(388);
  const grain = new Uint8Array(256*256*4);
  for(let i=0;i<grain.length;i+=4) {
    const u=i/4%256, v=Math.floor(i/1024);
    const r=197+11*Math.sin(tau*u*22/256+Math.sin(tau*v/128)*4+random())+random()*46;
    grain.set([r,r,r,255],i);
  }
  const sand=new T.MeshLambertMaterial({vertexColors:true,map:texture(grain,256)});
  grid.mesh(scene,sand);
  return sand;
}

// Wind-cut shoulders follow the floor of the two low valleys. The middle
// climb deliberately opens out so the mirror field and long drop stay visible.
function valley(scene: T.Scene, track: Track, sand: T.Material, map: T.Texture) {
  const rng = seededRandom(14881);
  const rock = new T.MeshLambertMaterial({map,flatShading:true});
  const chips = new T.IcosahedronGeometry(1);
  const vertices = chips.attributes.position;
  for(let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i), y=vertices.getY(i), z=vertices.getZ(i);
    const scale=.92+.077*Math.sin(28*x+11*z+7*y);
    vertices.setXYZ(i,x*scale,Math.min(y,.65)*scale,z*scale);
  }
  chips.computeVertexNormals();
  const chunks:T.InstancedMesh[]=[];
  const sandBlows:T.Vector3[]=[];
  const widths=[11,18,23,29,37,49,66,91,129];
  const strength=[0,0,.18,.43,.79,1.2,1.16,.65,0];
  const floor=[-12,-4,-1,0,2,2,1,-4,-30];
  const tint=[.44,.57,.89,.95,.9,.83,.74,.8,.61];
  const rows=80, count=12;
  for(let strip=0;strip<count;strip++) {
    if(strip===5 || strip===6) continue;
    const stones=new Batch(), banks=new Strata();
    for(const side of [-1,1]) for(let i=0;i<=rows;i++) {
      const u=(strip+i/rows)/count, d=track.length*u;
      const f=track.sample(d);
      const horiz=new V(f.right.x,0,f.right.z).normalize();
      const drop=T.MathUtils.smoothstep(u,.29,.414)*(1-T.MathUtils.smoothstep(u,.59,.681));
      const wave=(freq:number,phase:number)=>Math.sin(tau*u*freq+side*phase);
      const under=f.position.y+f.right.y*side*16;
      const crest=5+wave(24,1.9)*3.6+wave(57,.65)*2+wave(9,1.7)*6;
      const start=banks.pos.length/3;
      for(let k=0;k<widths.length;k++) {
        const j=side===1?k:widths.length-1-k;
        const offset=widths[j];
        const p=f.position.clone().addScaledVector(horiz,offset*side);
        const ripple=Math.cos(p.x*.105+p.z*.084)+.55*Math.sin(p.x*.23-p.z*.14);
        const relief=strength[j]*(crest+1.62*ripple+1.22*wave(110,1));
        const y=under+floor[j]+relief;
        const retreat=T.MathUtils.smoothstep(j,5,8);
        p.y=T.MathUtils.lerp(y,-38,Math.max(retreat,drop));
        const color=new T.Color(0xecac71).multiplyScalar(tint[j]*(.92+.066*ripple));
        banks.vertex(p,p.x/21,p.z/21,color);
        if(k<widths.length-1 && i<rows) banks.quad(start+k,widths.length);
        if(j<3 || j>6 || drop>.45 || i===rows) continue;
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
    banks.mesh(scene,sand).receiveShadow=true;
    const cluster=stones.build(scene,chips,rock);
    cluster.castShadow=cluster.receiveShadow=true;
    chunks.push(cluster);
  }
  const drift=steam(scene,sandBlows,true);
  return (pos:T.Vector3,time:number)=>{
    for(const m of chunks) {
      const bounds=m.boundingSphere!;
      m.visible=bounds.center.distanceToSquared(pos)<(bounds.radius+735)**2;
    }
    drift(time);
  };
}

function desert(scene: T.Scene, track: Track): Animate {
  const random = seededRandom(42);
  const map = sandstone();
  const sand=dunes(scene);
  const updateValley=valley(scene,track,sand,map);
  const rock = new T.MeshLambertMaterial({map,bumpMap:map,bumpScale:.39,vertexColors:true,flatShading:true});
  const cells = new Map<string, Strata>();
  // Layers progress from the wide talus apron to the projecting capstone.
  const ledges = [[0,1,.52],[.24,.93,.8],[.33,.76,.95],[.36,.72,.67],[.4,.74,.9],
    [.58,.67,.88],[.59,.65,.65],[.62,.68,1],[.78,.63,1],[.81,.54,.72],
    [.9,.52,.88],[.935,.55,.65],[.95,.59,.88],[.99,.58,1.12],[1,.54,1.38],[1.01,0,1.32]];
  const distant = ledges.filter((_,i) => [0,2,5,8,10,12,14,15].includes(i));
  const bridge = [[-.15,0,.59],[0,.77,.72],[.28,.85,.88],[.44,.86,.83],[.48,.93,.95],
    [.83,.88,.93],[.96,.73,1.05],[1,0,1.18]];
  function mesa(p: T.Vector3, radius: number, top: number, base = -38, sides = 16, layers = ledges) {
    const key = Math.floor(p.x/630)+':'+Math.floor(p.z/630);
    let cell = cells.get(key);
    if (!cell) cells.set(key,cell=new Strata());
    const seed = random()*tau, squeeze = .55 + random()*.43, skew = random()*.16-.08;
    const tint = new T.Color().setRGB(1,.9+random()*.2,.83+random()*.24);
    const ribs = Array.from({length:sides},() => random());
    const offset = cell.pos.length/3;
    const repeat = Math.max(1,Math.round(tau*radius/84));
    layers.forEach(([h,r,light],j) => {
      for (let k=0;k<=sides;k++) {
        const a = (k%sides)*tau/sides, b = a+seed, rib = ribs[k%sides];
        const shear = Math.sin(7*a+41*h+seed);
        const width = radius*r*(.68 + rib*.22 + .057*Math.cos(a*3+seed) + .046*Math.sin(5*a+11*h) + shear*.045);
        const y = base + (top-base)*(h + Math.cos(a*3+seed+h)*.027*r + (rib-.5)*.032*r);
        const pos = new V(p.x + Math.cos(b)*width + radius*h*skew, y, p.z + Math.sin(b)*width*squeeze);
        const color = tint.clone().multiplyScalar(light*(.67+rib*.4));
        cell!.vertex(pos,repeat*k/sides, y/64 + Math.sin(a+seed)*.035 + seed, color);
        if(k<sides && j<layers.length-1) cell!.quad(offset + j*(sides+1)+k,sides+1);
      }
    });
  }

  // Start in open terrain, climb onto a huge exposed ridge, then thread the canyon.
  const boulders = Array.from({length:8},() => new Batch());
  for (let d=0;d<track.length;d+=44) {
    const u = d/track.length;
    const slot = u>.68 && u<.94;
    for (const side of [-1,1]) {
      if (slot || (u<.34 && random()<.34) || (u>.58 && random()<.26)) {
        const radius = slot ? 33+random()*53 : 56+random()*111;
        const {p} = site(track,d,side*(radius+26+random()*(slot?8:85)));
        const size = Math.min(radius,clearance(track,p)-26);
        if (size>22) {
          mesa(p,size, p.y+37+random()*(slot?117:163));
          const chimney = p.clone().lerp(track.sample(d).position,.37);
          const r = Math.min(size*.48,clearance(track,chimney)-24);
          if (r>13) mesa(chimney,r,p.y+15+random()*88,-28,11);
        }
      }
      for (let j=0;j<5;j++) {
        const size = 3+random()**2*16;
        const {p} = site(track,d+random()*45,side*(31+size+random()*52));
        p.y = -5;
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
  // Pairs of natural bridges. Bottom lip clearance >40 m even with track camber.
  for(const u of [.047,.288,.715,.891]) {
    const d = track.length*u;
    const {p} = site(track,d,0);
    for(const s of [-1,1]) {
      const edge = site(track,d,s*95).p;
      mesa(edge,67,p.y+105+random()*34);
      mesa(site(track,d,s*72).p,48,p.y+91,p.y+30,16,bridge);
    }
    mesa(p,100,p.y+95,p.y+53,16,bridge);
  }
  const terrain = [...cells.values()].map(cell => {
    const mesh = cell.mesh(scene,rock);
    mesh.geometry.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
  const chip = new T.IcosahedronGeometry(1), grit = new T.MeshLambertMaterial();
  const talus = boulders.map(batch => batch.build(scene,chip,grit));


  // Sunspire: a molten-salt receiver and its stepped fan of gold-blue heliostats.
  const metal = new Batch(), mirrors = new Batch(), light = new Batch();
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
      const {p,yaw} = site(track,u*track.length+j*14,32*side);
      const h = p.y+36-j*4;
      metal.beam(p.clone().setY(-26),p.clone().setY(h),1.1,0x703e31);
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
    for (const m of terrain) {
      const bounds = m.geometry.boundingSphere!;
      m.visible = bounds.center.distanceToSquared(pos) < (bounds.radius + 1850)**2;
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
  const n=256, random=seededRandom(744);
  const base=new Uint8Array(n*n*4), light=new Uint8Array(n*n*4);
  const wall=Array.from({length:64},()=>145+random()*71);
  const slots=Array.from({length:32*16},()=>random());
  const drip=Array.from({length:n},()=>random());
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const index=4*(x+y*n), xx=x%32, yy=y%32;
    const bay=wall[(x>>5)+8*(y>>5)];
    const seam=xx===0 || yy===0;
    const edge=xx===1 || yy===31;
    const aperture=yy>=17 && yy<23 && xx>1 && xx<30;
    const grille=bay<177 && yy<13 && xx>3 && xx<29;
    const wear=drip[x]*32*(1-yy/32)+random()*16;
    const value=seam?69:edge?222:aperture?51:grille?(yy%3===0?114:62):bay-wear;
    const rust=drip[x]>.8?Math.max(0,19-yy):0;
    base.set([value+rust,value-rust*.5,value-rust,255],index);
    const slot=slots[(x>>3)+32*(y>>4)];
    if(aperture && x%8>0 && slot>.52) {
      light.set(slot>.73 ? [255,185,94,255] : [113,177,203,255],index);
    }
  }
  return new T.MeshStandardMaterial({
    map:texture(base,n),emissiveMap:texture(light,n),emissive:0xffffff,
    emissiveIntensity:1.67,roughness:.67,metalness:.35
  });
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
  const skin=foundrySkin(), painted=sheetSteel(), lit=lamps();
  const deck=new Batch(), wall=new Batch(), frames=new Batch(), trim=new Batch();
  const chimney=new Batch(), collars=new Batch(), pipes=new Batch(), beacons=new Batch();
  const dark=0x283442, grey=0x6d8292, bone=0xd1d3c8, rust=0xc8522b, gold=0xff8b39;
  const palette=[grey,bone,0x99a7af,0x566775,0xbdaf9a,0xaf7461];
  const box=plain(), tube=pipe(10);
  const plumes:T.Vector3[]=[];

  // A production floor, a middle tier of windowed blocks, then distant arcologies.
  deck.add(new V(0,-66,0),6200,31,6200,0x162633);
  for(let x=-2400;x<=2400;x+=142) for(let z=-2150;z<=2150;z+=142) {
    const p=new V(x+random()*46,0,z+random()*46);
    const gap=clearance(track,p);
    if (gap>1450) continue;
    const y=gap<111?7:random()**2*87;
    deck.add(p.clone().setY(y-52),130,99,130,dark);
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
    chimney.add(point(h*.5-24),r,h+48,r,smoke?bone:grey);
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
      if(clearance(track,p)<width*.8+27) continue;
      const place=(y:number,x=0,z=0)=>p.clone().setY(y).addScaledVector(right,side*x).addScaledVector(ahead,z);
      if(random()<.37) {
        stack(p,height+74,9+random()*10,true);
        stack(place(0,22,29),height+35,11,false);
        stack(place(0,22,-29),height+35,11,false);
      } else {
        wall.add(place(height*.5-26),width,height+52,width,palette[Math.floor(random()*palette.length)],yaw);
        frames.add(place(height),width+4,5,width+4,dark,yaw);
        frames.add(place(height+6),width*.71,10,width*.82,grey,yaw);
        trim.add(place(height-4),width+1,1.1,width+1,gold,yaw);
        for(const z of [-1,1]) {
          frames.add(place(height*.5-17,-width/2,width*.43*z),4,height+39,5,dark,yaw);
          pipes.add(place(height*.5-24,-width/2-1,width*.32*z),2.2,height+48,2.2,rust);
        }
      }
    }
  }

  // Slung crane bridges. All service crossings clear the official race gantries.
  for(const u of [.018,.064,.133,.148,.233,.29,.374,.621,.73,.746,.849,.917,.986]) {
    const {p,yaw,right,ahead}=site(track,track.length*u,0);
    const h=p.y+54+random()*36;
    const at=(x:number,y:number,z=0)=>p.clone().setY(y).addScaledVector(right,x).addScaledVector(ahead,z);
    for(const side of [-1,1]) {
      frames.add(at(64*side,h*.5-20),13,h+82,19,grey,yaw);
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
      const {p,yaw}=site(track,d,side*38), end=site(track,d+24,side*38).p;
      const dir=end.clone().sub(p);
      const q=new T.Quaternion().setFromUnitVectors(up,dir.clone().normalize());
      frames.add(p.clone().setY(p.y/2-19),4,p.y+80,6,dark,yaw);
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
    const {p,ahead,right}=site(track,u*track.length,side*(r+49));
    if(clearance(track,p)<r+28) continue;
    p.y+=r*.56;
    const norm=right.multiplyScalar(-side*.86).addScaledVector(ahead,-.72).normalize();
    const drive=new T.Quaternion().setFromUnitVectors(axis,norm);
    const q=new T.Quaternion().setFromUnitVectors(up,norm);
    const point=(z:number)=>p.clone().addScaledVector(norm,r*z);
    const mast=point(-.33);
    tanks.add(mast.clone().setY(p.y*.5-23),r*.36,p.y+46,r*.36,0x4c6571);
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
        float gust=.68+.15*sin(coord.x*16.+coord.y*12.+age*7.)+.12*cos(39.*coord.x+24.*coord.y-age*11.);
        gl_FragColor=vec4(vec3(1.35,.66,.24),width*width*fade*.42*gust);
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

