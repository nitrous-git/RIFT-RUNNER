import * as T from 'three';
import { seededRandom, type Frame, type Track } from './track';
import { GATES, type Race } from './race';

const themes = {
  spindle: { title:'THE SPINDLE', paint:'#46c2d6', light:0x3edfff, panel:'#606e78' },
  desert: { title:'SUNDER MESA', paint:'#e7501c', light:0x50ebff, panel:'#897e73' },
  industrial: { title:'IRON TIDE', paint:'#f8a427', light:0xffb841, panel:'#545e66' }
};
type Theme = typeof themes.spindle;
const graphite=0x202b35, alloy=0x738693, ivory=0xdde1db, warning=0xff631b;

function canvas(width:number, height:number) {
  const c=document.createElement('canvas');
  c.width=width; c.height=height;
  return c.getContext('2d')!;
}

function paintTexture(ctx:CanvasRenderingContext2D) {
  const t=new T.CanvasTexture(ctx.canvas);
  t.colorSpace=T.SRGBColorSpace;
  t.anisotropy=8;
  return t;
}

// Fabricate one seamless tile of the guideway. RGB of the second drawing
// stores relief, roughness, and metalness, so the gloss follows the paint.
function deckFinish(theme:Theme) {
  const size=1024, ink=canvas(size,size), surface=canvas(size,size);
  const random=seededRandom(214);
  // Sand-blasted metal returns a broader highlight than the wet dock plates.
  const desert=theme===themes.desert;
  const plate=desert?'#808a82':'#80759e';
  const trench='#31ce38', paint='#869d27', brushed='#a355ba';
  function rect(x:number,y:number,w:number,h:number,c:string,s:string) {
    ink.fillStyle=c; ink.fillRect(x,y,w,h);
    surface.fillStyle=s; surface.fillRect(x,y,w,h);
  }
  rect(0,0,size,size,theme.panel,plate);
  for(const side of [1,-1]) {
    for(const ctx of [ink,surface]) {
      ctx.save();
      if(side<0){ctx.translate(size,0);ctx.scale(-1,1);}
    }
    // Drain grilles, steel shoulders, stepped expansion joints and fasteners.
    rect(0,0,109,size,'#26313a',trench);
    rect(9,0,31,size,'#606366',brushed);
    rect(49,0,31,size,theme.paint,paint);
    rect(87,0,8,size,'#e8e6d8',paint);
    rect(100,0,2,size,'#e8e6d8',paint);
    for(let y=0;y<size;y+=16){
      rect(12,y+2,25,7,'#171d20',trench);
      rect(12,y+9,25,2,'#a1afae',brushed);
    }
    for(let y=-64;y<size;y+=64){
      for(let i=0;i<31;i++)rect(49+i,y+i,1,22,'#282e31',plate);
      if(y%128===0)rect(114,y,3,26,'#e7dfd0',paint);
    }
    for(const x of [121,316,511]) {
      rect(x-2,0,4,size,'#343a3d',trench);
      rect(x+2,0,1,size,'#93a1a2',brushed);
      for(let y=12;y<size;y+=128){
        rect(x-1,y,14,27,'#40484d',trench);
        rect(x,y+2,11,22,'#757b7e',brushed);
        rect(x+3,y+9,5,7,'#262f30',trench);
      }
    }
    for(let y=0;y<size;y+=512) {
      for(const x of [125,320]){
        const seam=y+(x===125?224:352);
        rect(x,seam,190,3,'#343a3d',trench);
        rect(x,seam+3,190,2,'#909798',brushed);
        for(const bolt of [x+8,x+178]) rect(bolt,seam+9,5,5,'#3a4449',trench);
      }
      rect(331,y+62,6,182,'#e7e9dc',paint);
      rect(340,y+62,2,58,'#e7e9dc',paint);
      for(let i=0;i<5;i++)rect(134,y+155+i*11,23,4,'#d8dcd2',paint);
    }
    for(const ctx of [ink,surface])ctx.restore();
  }
  rect(0,0,size,7,'#212935',trench);
  rect(0,7,size,3,'#a6aaa8',brushed);
  // Broken skid trails crossing plate boundaries in pairs. The dark
  // residue has a less reflective finish than polished steel.
  for(let i=0;i<7;i++){
    const x=100+random()*810,y=random()*550,dx=random()*130-65;
    for(let t=0;t<400;t+=4) for(const side of [-1,1]){
      const u=t/400;
      const k=Math.sin(Math.PI*u)*(.5+random()*.5);
      ink.globalAlpha=k*.32;
      surface.globalAlpha=k*.45;
      rect(x+side*43+dx*u*u,y+t,8+random()*4,5,'#14191b','#80ae2b');
    }
    ink.globalAlpha=surface.globalAlpha=1;
  }
  // Directional scoring, abrasion and unevenly polished lanes.
  for(let i=0;i<3700;i++) {
    const x=Math.floor(random()*size), y=Math.floor(random()*size);
    ink.fillStyle=random()<.5?'#0c172317':'#eae3d710';
    ink.fillRect(x,y,1+Math.floor(random()*4),3+Math.floor(random()*92));
  }
  const map=paintTexture(ink), packed=new T.CanvasTexture(surface.canvas);
  const normals=new Uint8Array(size*size*4);
  const albedo=ink.getImageData?.(0,0,size,size), physical=surface.getImageData?.(0,0,size,size);
  if(albedo && physical) {
    const a=albedo.data, b=physical.data;
    const patches=Float32Array.from({length:4096},()=>random()-.5);
    const streaks=Float32Array.from({length:size},()=>random()-.5);
    const wind=Float32Array.from({length:1024},(_,i)=>Math.sin(i*Math.PI/512));
    for(let y=0;y<size;y++)for(let x=0;x<size;x++) {
      const i=(y*size+x)*4;
      const dx=(b[i+4*(x===0?size-1:-1)]-b[i+4*(x===size-1?1-size:1)])*.008;
      const dy=(b[i+4*size*(y===size-1?1-size:1)]-b[i+4*size*(y===0?size-1:-1)])*.008;
      const scale=127/Math.sqrt(1+dx*dx+dy*dy);
      const grain=random()-.5;
      normals[i]=128+scale*dx+grain*9;
      normals[i+1]=128+scale*dy+grain*5;
      normals[i+2]=128+scale; normals[i+3]=255;
      const j=(x>>4)+(y>>4)*64, k=(j&4032)+((j+1)&63), u=(x&15)/16, v=(y&15)/16;
      const stain=(patches[j]*(1-u)+patches[k]*u)*(1-v)
        +(patches[(j+64)&4095]*(1-u)+patches[(k+64)&4095]*u)*v;
      const edge=Math.min(x,size-x);
      const n=grain*27+stain*29+streaks[x]*12;
      const ao=Math.min(1,.48+edge/210);
      a[i]=(a[i]+n)*ao; a[i+1]=(a[i+1]+n)*ao; a[i+2]=(a[i+2]+n)*ao;
      b[i+1]+=n*2;
      const gust=wind[(x+y*2)&1023]*.1+wind[(2*x+y*5)&1023]*.045;
      if(desert){
        // Wind pushes sand against the rail and scours the racing line.
        const sand=Math.min(.98,Math.max(0,.34+Math.max(0,.68-edge/340)+gust*.72+
          stain*.33+grain*.41+wind[(x*7+y)&1023]*.07));
        const ochre=(193+n*1.2)*Math.min(1,ao+.2);
        a[i]+=(ochre-a[i])*sand; a[i+1]+=(ochre*.75-a[i+1])*sand;
        a[i+2]+=(ochre*.49-a[i+2])*sand;
        b[i+1]+=(210-b[i+1])*sand; b[i+2]*=1-sand;
        normals[i]+=(128+grain*33-normals[i])*sand;
        normals[i+1]+=(128+stain*25-normals[i+1])*sand;
      }else{
        // Discontinuous patches of lubricant near dock expansion joints.
        const oil=Math.max(0,Math.min(1,(stain*.36+gust+grain*.06-.128)*9));
        a[i]*=1-oil*.34; a[i+1]*=1-oil*.32; a[i+2]*=1-oil*.24;
        b[i+1]+=(65-b[i+1])*oil;
      }
    }
    ink.putImageData(albedo,0,0); surface.putImageData(physical,0,0);
  }
  const normalMap=new T.DataTexture(normals,size,size);
  normalMap.flipY=true;
  normalMap.generateMipmaps=true;
  normalMap.magFilter=T.LinearFilter; normalMap.minFilter=T.LinearMipmapLinearFilter;
  normalMap.needsUpdate=true;
  for(const tex of [map,packed,normalMap]){
    tex.wrapS=tex.wrapT=T.RepeatWrapping;
    tex.anisotropy=8;
  }
  return new T.MeshStandardMaterial({map,normalMap,roughnessMap:packed,metalnessMap:packed,
    metalness:1, roughness:1, vertexColors:true});
}

function deck(scene:T.Scene,track:Track,theme:Theme) {
  const positions:number[]=[], uv:number[]=[], indices:number[]=[], colors:number[]=[];
  const repeats=Math.round(track.length/32);
  for(let i=0;i<=track.resolution;i++) {
    const f=track.frames[i%track.resolution];
    for(const side of [-1,1]){
      const p=f.position.clone().addScaledVector(f.right,side*f.width*.5);
      positions.push(p.x,p.y,p.z);
      // Looking down +Z, positive frame X projects to screen left.
      uv.push((1-side)*.5,i/track.resolution*repeats);
      const shade=.91+.145*Math.sin(f.u*Math.PI*78+side)+.085*Math.cos(f.u*Math.PI*132);
      colors.push(shade,shade,shade);
    }
    if(i<track.resolution){
      const j=i*2;
      indices.push(j,j+2,j+1,j+1,j+2,j+3);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices); g.computeVertexNormals();
  const road=new T.Mesh(g,deckFinish(theme));
  road.receiveShadow=true; scene.add(road);
}

// Cross-sections follow the bank and width of the simulation at both ends,
// including the exposed bridge where the collision rails disappear.
function rails(scene:T.Scene,track:Track,theme:Theme) {
  const solid={p:[] as number[],c:[] as number[],i:[] as number[]};
  const lamps={p:[] as number[],c:[] as number[],i:[] as number[]};
  const tint=new T.Color();
  function strip(a:Frame,b:Frame,side:number,x:number,y:number,x2:number|null,y2:number,color:number,lit=false) {
    const data=lit?lamps:solid, base=data.p.length/3;
    tint.setHex(color); if(lit)tint.multiplyScalar(3.6);
    for(const f of [a,b])for(let j=0;j<2;j++){
      const dx=j?x2:x;
      const offset=dx===null?0:f.width/2+dx;
      const p=f.position.clone().addScaledVector(f.right,side*offset).addScaledVector(f.up,j?y2:y);
      data.p.push(p.x,p.y,p.z); data.c.push(tint.r,tint.g,tint.b);
    }
    if(side>0)data.i.push(base,base+2,base+1,base+1,base+2,base+3);
    else data.i.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  for(let i=0;i<track.resolution;i+=2) {
    const a=track.frames[i], b=track.frames[(i+2)%track.resolution];
    const open=a.u>=.47 && a.u<.56;
    for(const side of [-1,1]) {
      strip(a,b,side,1.3,-.6,1.3,-2.5,graphite);
      strip(a,b,side,1.3,-2.5,null,-2.5,0x313b45);
      strip(a,b,side,1.3,-.36,1.3,-.6,i%10===0?graphite:theme.light,true);
      if(open){
        strip(a,b,side,-.04,.03,1.3,.03,i%4===0?warning:ivory,true);
        strip(a,b,side,1.3,.03,1.3,-.36,graphite);
      }else{
        strip(a,b,side,-.04,-.18,.23,.65,graphite);
        strip(a,b,side,.23,.65,.28,.87,i%8===0?graphite:theme.light,true);
        strip(a,b,side,.28,.87,.38,1.24,i%12===0?alloy:ivory);
        strip(a,b,side,.38,1.24,1.3,1.24,alloy);
        strip(a,b,side,1.3,1.24,1.3,-.36,0x34414c);
      }
    }
  }
  for(const data of [solid,lamps]) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(data.p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(data.c,3));
    g.setIndex(data.i); if(data===solid)g.computeVertexNormals();
    const mat=data===solid
      ?new T.MeshStandardMaterial({vertexColors:true,roughness:.46,metalness:.53})
      :new T.MeshBasicMaterial({vertexColors:true});
    const m=new T.Mesh(g,mat);
    m.castShadow=m.receiveShadow=data===solid;
    scene.add(m);
  }
}

// Group by stretch of circuit, not by prop. All the girders, cleats, arrow
// boards, and light assemblies in a stretch share just two draw calls.
class Structures {
  parts:{matrix:T.Matrix4,color:T.Color}[][]=Array.from({length:12},()=>[]);
  place(f:Frame) {
    const bin=2*Math.floor(f.u*6);
    return (x:number,y:number,z:number,w:number,h:number,d:number,color:number,angle=0,lit=false)=>{
      const p=new T.Vector3(x,y,z).applyQuaternion(f.rotation).add(f.position);
      const q=f.rotation.clone();
      if(angle)q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),angle));
      const matrix=new T.Matrix4().compose(p,q,new T.Vector3(w,h,d));
      this.parts[bin+Number(lit)].push({matrix,color:new T.Color(color)});
    };
  }
  build(scene:T.Scene) {
    const geometry=new T.BoxGeometry();
    const steel=new T.MeshStandardMaterial({metalness:.45,roughness:.45});
    const light=new T.MeshBasicMaterial({color:new T.Color(4,4,4)});
    this.parts.forEach((parts,index)=>{
      if(!parts.length)return;
      const batch=new T.InstancedMesh(geometry,index%2?light:steel,parts.length);
      parts.forEach((part,i)=>{
        batch.setMatrixAt(i,part.matrix); batch.setColorAt(i,part.color);
      });
      batch.castShadow=batch.receiveShadow=index%2===0;
      batch.computeBoundingSphere(); scene.add(batch);
    });
  }
}

function portal(scene:T.Scene,track:Track,structures:Structures,theme:Theme,sector:number) {
  const f=track.sample(track.length*sector/3), put=structures.place(f);
  const accent=new T.Color(theme.paint).getHex();
  put(0,16.5,0,44,5.6,5,graphite);
  put(0,19.5,0,47,.62,5.6,alloy);
  put(0,13.6,0,39,.45,5.7,alloy);
  for(const side of [-1,1]) {
    const x=side*20;
    put(x,7,0,4.8,24,6.4,graphite);
    put(x,4,0,6,9,7.2,alloy);
    put(x,8,-3.8,2.9,17,.6,accent);
    put(x,9,-4.2,2.1,13,.6,graphite);
    put(x,9,-4.55,.42,12,.18,theme.light,0,true);
    put(side*22.8,13,0,1.6,20,4,ivory,side*-.16);
    put(side*16.8,11,0,1.3,8.7,5,alloy,side*.66);
    put(side*16.8,11,-2.56,.22,6.6,.2,theme.light,side*.66,true);
    for(let j=0;j<4;j++){
      put(x,17+j*.62,-3.34,3.8,.3,.6,alloy);
      put(side*(12+j*2),19.9,0,1.1,.8,5,graphite);
      put(side*(7+j*2.25),13.2,0,1.7,.25,4,0xb7eaff,0,true);
    }
    put(side*23.7,24,0,.18,6,.18,graphite);
    put(side*23.7,27,0,.29,.41,.29,warning,0,true);
  }
  if(!sector) {
    put(0,12.4,0,11,2.1,2,graphite);
    for(let j=-2;j<=2;j++){
      put(j*2,12.4,-1.04,1.65,1.5,.2,alloy);
    }
  }
  const ctx=canvas(1536,256);
  ctx.fillStyle='#0a141d';ctx.fillRect(0,0,1536,256);
  ctx.fillStyle=theme.paint;
  ctx.fillRect(0,0,238,256);
  ctx.fillRect(256,234,1280,6);
  ctx.fillStyle='#101923'; ctx.textAlign='center';ctx.font='italic 900 142px Arial';
  ctx.fillText('0'+(sector+1),112,179);
  ctx.fillStyle='#f6fbff';ctx.font='italic 900 122px Arial';
  ctx.fillText(sector===0?theme.title:track.sectors[sector],883,142,1150);
  ctx.fillStyle='#accbd7';ctx.font='bold 36px monospace';
  ctx.fillText(sector===0?'R I F T L I N E     / /     S T A R T    +    F I N I S H':'R I F T L I N E     / /     '+theme.title,883,206);
  const sign=new T.Mesh(new T.PlaneGeometry(30,5),
    new T.MeshBasicMaterial({map:paintTexture(ctx),color:new T.Color(1.65,1.65,1.65)}));
  sign.position.copy(f.position).addScaledVector(f.up,16.6).addScaledVector(f.tangent,-2.57);
  sign.quaternion.copy(f.rotation);sign.rotateY(Math.PI);scene.add(sign);
}

// Read the simulation's countdown directly so pause and replay stay in sync.
function launchLights(scene:T.Scene,track:Track) {
  const f=track.frames[0];
  const lights=new T.InstancedMesh(new T.BoxGeometry(1.23,1.1,.19),
    new T.MeshBasicMaterial({color:new T.Color(4,4,4)}),5);
  lights.position.copy(f.position);
  lights.quaternion.copy(f.rotation);
  const standby=new T.Color(0x263138), ready=new T.Color(0xff5310), go=new T.Color(0x28ffad);
  for(let i=0;i<5;i++){
    lights.setMatrixAt(i,new T.Matrix4().makeTranslation(4-2*i,12.4,-1.19));
    lights.setColorAt(i,ready);
  }
  scene.add(lights);
  let previous=5;
  return (race:Race)=>{
    const phase=race.phase==='paused'?race.resumePhase:race.phase;
    const count=phase==='countdown'?Math.min(5,Math.floor((3.7-race.countdown)/.74)+1)
      :phase==='racing'?6:5;
    if(count===previous)return;
    previous=count;
    for(let i=0;i<5;i++)lights.setColorAt(i,count===6?go:i<count?ready:standby);
    lights.instanceColor!.needsUpdate=true;
  };
}

function startingGrid(scene:T.Scene,track:Track) {
  const ctx=canvas(512,1280);
  for(let j=0;j<2;j++)for(let i=0;i<20;i++){
    ctx.fillStyle=(j+i)%2?'#ebe9d9':'#1b2229';
    ctx.fillRect(16+i*24,40+j*24,24,24);
  }
  ctx.lineWidth=3;ctx.strokeStyle=ctx.fillStyle='#f2f3e7';
  ctx.font='italic 900 37px Arial';ctx.textAlign='center';
  for(let i=0;i<6;i++){
    const x=i%2?176:336, y=16*(40+13*Math.floor(i/2));
    ctx.strokeRect(x-66,y-89,132,161);
    ctx.fillText('0'+(i+1),x,y-102);
  }
  const pos:number[]=[], uv:number[]=[],idx:number[]=[];
  // Project the paint onto the exact same tessellation as the deck.
  for(let i=-Math.ceil(76*track.resolution/track.length);i<=Math.ceil(4*track.resolution/track.length);i++){
    const f=track.frames[(track.resolution+i)%track.resolution],j=pos.length/3;
    for(const side of [-1,1]){
      const p=f.position.clone().addScaledVector(f.right,side*f.width/2);
      pos.push(p.x,p.y,p.z);
      uv.push((1-side)/2,(76+i*track.length/track.resolution)/80);
    }
    if(j)idx.push(j-2,j,j-1,j-1,j,j+1);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(idx);g.computeVertexNormals();
  const m=new T.Mesh(g,new T.MeshStandardMaterial({map:paintTexture(ctx),polygonOffset:true,
    polygonOffsetFactor:-1,polygonOffsetUnits:-2,alphaTest:.35,roughness:.65}));
  m.receiveShadow=true;scene.add(m);
}

export function addRaceway(scene:T.Scene,track:Track) {
  const theme=themes[track.id], structures=new Structures();
  deck(scene,track,theme);
  rails(scene,track,theme);
  startingGrid(scene,track);
  for(let sector=0;sector<3;sector++)portal(scene,track,structures,theme,sector);
  const accent=new T.Color(theme.paint).getHex();
  const random=seededRandom(8325);
  for(let d=12,j=0;d<track.length;d+=16,j++) {
    const f=track.sample(d),put=structures.place(f),half=f.width/2;
    const exposed=f.u>.47&&f.u<.56;
    if(j%3===0){
      put(0,-3.4,0,f.width+8,2.4,3.6,graphite);
      put(0,-4.8,0,f.width+6,.62,4,alloy);
      for(const s of [-1,1])put(s*8,-9,0,2,16,3.4,alloy,s*-.96);
    }
    if(exposed)continue;
    for(const s of [-1,1]){
      put(s*(half+.85),.15,0,1.38,2.65,1.45,graphite);
      put(s*(half+.85),1.51,0,1.45,.2,1.36,j%3===0?warning:0xb3c1cb,0,true);
      // A close, high-frequency visual reference along the outside of bends.
      // Never place a pole next to the unprotected edges of the skyway.
      if(j%4!==0 && f.curvature*s<-.001 && j%7!==2){
        const x=s*(half+1.5);
        put(x,2.5,0,.24,4.5,.42,graphite,-s*.13);
        put(x+s*.21,4,-.24,.28,1.5,.18,theme.light,-s*.13,true);
      }
    }
    // Keep the shutter approach and sector timing structures unobstructed.
    if([0,1/3,2/3,1,...GATES].some(u=>Math.abs(f.u-u)*track.length<31))continue;
    if(j%4===0 && j%7!==2 && Math.abs(f.curvature)>.0016){
      const s=-Math.sign(f.curvature), x=s*(half+3.6);
      put(x,3.25,0,6.7,4.4,.55,graphite);
      put(x,1,.72,1.15,5,1,alloy);
      for(let i=-1;i<=1;i++)for(const k of [-1,1])
        put(x+i*1.98,3.25+k*.77,-.36,2.22,.54,.21,0xffa425,s*k*.95,true);
    }
    // Different construction rhythms for the refinery, canyon and shipyard.
    // Preserve sight lines through the centres of bends.
    if(j%7!==2)continue;
    const bridge=track.id==='desert'?j%6===3:
      track.id==='industrial'?j%3===0: (f.u<.26||f.u>.88)&&j%2===0;
    const dominant=random()>.5?1:-1;
    for(const s of [-1,1]) {
      const x=s*(half+4);
      if(!bridge){
        if(s!==dominant && random()<.79)continue;
        const height=13+random()*11;
        const rust=track.id==='desert'?0x784532:0x374551;
        // Sensor mast and its offset aerials, hazard paint and louvres.
        put(x,1,0,4.3,7.8,6.4,rust);
        put(x,4.9,0,4.7,.64,7.1,graphite);
        put(x,height*.5,0,1.18,height,2.4,alloy);
        put(x,height*.5,-1.29,.88,height,.27,graphite);
        put(x,height-2.1,-1.5,.44,3.7,.23,accent);
        put(x,height*.5,1.7,.58,height*1.37,.7,rust);
        put(x,height*1.185,1.7,.34,.48,.35,warning,0,true);
        put(x+s*2.7,height*.44,0,.84,height,1.3,rust,-s*.24);
        for(let i=0;i<4;i++)put(x,1.42+i*.86,-3.29,3.3,.42,.6,graphite);
        const span=4+random()*7, h=Math.max(12,Math.min(15,height*.75));
        put(x-s*span*.3,h,0,span,.88,2.6,graphite,s*-.14);
        put(x-s*span*.3,h+.32,-1.39,span,.32,.3,accent,s*-.14);
        put(x-s*span*.58,h-.14,-.3,span*.33,.29,2.2,theme.light,s*-.14,true);
        // Staggered runs of protective screen and sunshade in the docks.
        if(height>19){
          put(x+s*2.4,h+2,0,4,1.4,5.2,rust);
          put(x+s*2.4,h+3,0,4.42,.64,5.5,alloy);
          for(let i=1;i<=3;i++) {
            const wall=structures.place(track.sample(d+i*7));
            wall(s*(half+2.8),2.1,0,1.8,7,7.1,rust);
            wall(s*(half+1.8),3.8,0,.32,2.4,6.35,i===2?accent:alloy);
            wall(s*(half+1.8),2.12,0,.3,.3,6.42,graphite);
          }
        }
        continue;
      }
      put(x,4,0,3.2,14,4.6,graphite);
      put(x,5,-2.4,2.56,9,.32,alloy);
      put(x,5,-2.63,1.9,6,.31,accent);
      put(x,5,-2.86,.3,4,.26,theme.light,0,true);
      put(s*21.85,8,0,1.3,18,2.3,alloy,s*-.11);
      put(x,11,0,4.3,.95,5.1,alloy);
      put(x,11.7,0,3.6,.42,4.7,theme.light,0,true);
      put(x,14,0,3.9,5.6,4.3,graphite);
      put(s*16.4,15,0,2,10.8,4.2,alloy,s*.86);
      put(s*16.4,15,-2.25,.48,8,.3,theme.light,s*.86,true);
      for(let i=0;i<5;i++)put(x,12.5+i*.77,-2.26,3.6,.31,.4,alloy);
      put(s*23.8,9,0,1.6,25,3.6,graphite,-s*.14);
      put(s*25,18,-2,1,5,.35,accent,-s*.14);
    }
    if(bridge){
      put(0,19,0,42,2.1,4,graphite);
      put(dominant*13,21,0,9,2.2,4,alloy);
      put(dominant*13,21,-2.14,7.5,1.23,.34,graphite);
      for(let i=-2;i<=2;i++)put(dominant*13+i*1.4,21,-2.41,.77,.54,.28,theme.light,0,true);
      put(dominant*15,25,0,.32,8,.32,graphite);
      put(dominant*15,29,0,.47,.67,.47,warning,0,true);
      for(const z of [-2,2])put(0,20,z,46,.85,.6,alloy);
      for(let i=-3;i<=3;i++){
        put(i*4.7,17.76,0,3.8,.35,3.8,alloy);
        put(i*4.7,17.53,0,2.9,.18,2.9,0xc5edff,0,true);
      }
    }
  }
  structures.build(scene);
  return launchLights(scene,track);
}
