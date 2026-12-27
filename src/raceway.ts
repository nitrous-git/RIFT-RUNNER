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
function deckFinish(theme:Theme,repeats:number) {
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
        // A light film of grit remains under the larger wind deposits.
        const sand=Math.min(.88,Math.max(0,.21+Math.max(0,.53-edge/285)+gust*.72+
          stain*.33+grain*.41+wind[(x*7+y)&1023]*.07));
        const ochre=(193+n*1.2)*Math.min(1,ao+.2);
        a[i]+=(ochre-a[i])*sand; a[i+1]+=(ochre*.75-a[i+1])*sand;
        a[i+2]+=(ochre*.49-a[i+2])*sand;
        b[i+1]+=(210-b[i+1])*sand; b[i+2]*=1-sand;
        normals[i]+=(128+grain*33-normals[i])*sand;
        normals[i+1]+=(128+stain*25-normals[i+1])*sand;
        // Save slanted ripples and broken edges until all the relief
        // differences have been read from the packed texture's red channel.
        normals[i+3]=128+gust*256+wind[(x*5+y*12)&1023]*19+
          wind[(x*13+y*29)&1023]*10+stain*58+grain*55;
      }else{
        // Discontinuous patches of lubricant near dock expansion joints.
        const oil=Math.max(0,Math.min(1,(stain*.36+gust+grain*.06-.128)*9));
        a[i]*=1-oil*.34; a[i+1]*=1-oil*.32; a[i+2]*=1-oil*.24;
        b[i+1]+=(65-b[i+1])*oil;
      }
    }
    if(desert)for(let i=0;i<b.length;i+=4){
      b[i]=normals[i+3]; normals[i+3]=255;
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
  const material=new T.MeshStandardMaterial({map,normalMap,roughnessMap:packed,metalnessMap:packed,
    metalness:1, roughness:1, vertexColors:true});
  if(desert)material.onBeforeCompile=shader=>{
    // The plate tile repeats every 32 m. Drive drift widths independently
    // with the continuous lap coordinate so successive shoulders vary.
    shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      float margin = min(vMapUv.x, 1.0 - vMapUv.x);
      float gust = texelRoughness.r - 0.5;
      float lap = vMapUv.y * ${2*Math.PI/repeats};
      float reach = 0.135 + 0.104 * sin(lap * 43.0 + vMapUv.x * 9.0)
                          + 0.081 * sin(lap * 105.0 - vMapUv.x * 4.0)
                          + 0.047 * sin(lap * 239.0 + vMapUv.x * 7.0);
      float deposit = smoothstep(-0.08, 0.05, reach + gust * 0.34 - margin)
                    * (1.0 - smoothstep(0.235, 0.33, margin));
      vec3 sand = vec3(0.71,0.43,0.216) * vColor.r * (1.0 + gust * 0.64)
                * (0.53 + 0.47 * smoothstep(0.0, 0.085, margin));
      diffuseColor.rgb = mix(diffuseColor.rgb, sand, deposit * 0.96);
      roughnessFactor = mix(roughnessFactor, 0.93, deposit);
      metalnessFactor *= 1.0 - deposit;
    `);
  };
  return material;
}

// Mark missing *intervals* rather than collapsing the mesh at the ends of a
// jump. The two lip vertices remain solid, including on odd-numbered samples.
function missingSpans(track:Track){
  const spans=new Uint8Array(track.resolution);
  for(const jump of track.jumps){
    spans.fill(1,Math.round(jump.start*track.resolution/track.length),
      Math.round(jump.end*track.resolution/track.length));
  }
  return spans;
}

function deck(scene:T.Scene,track:Track,theme:Theme,gaps:Uint8Array) {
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
    if(i<track.resolution && !gaps[i]){
      const j=i*2;
      indices.push(j,j+2,j+1,j+1,j+2,j+3);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices); g.computeVertexNormals();
  const road=new T.Mesh(g,deckFinish(theme,repeats));
  road.receiveShadow=true; scene.add(road);
}

// A trim sheet shared by rail guards, die-cast supports and signal housings.
// Keep panel relief in the normal map so overlaps and grazing light stay legible.
function casingFinish() {
  const n=256, random=seededRandom(1921);
  const tint=new Uint8ClampedArray(n*n*4), orm=new Uint8ClampedArray(n*n*4);
  const height=new Float32Array(n*n), normals=new Uint8ClampedArray(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const index=y*n+x,i=index*4, vx=Math.min(x,255-x), vy=Math.min(y,255-y);
    const grain=random()-.5, edge=Math.min(vx,vy);
    const seam=Math.min(Math.abs(vx-13),Math.abs(vy-13));
    const rivet=Math.hypot(vx-26,vy-26);
    const vent=vx>54 && vy>26 && vy<43;
    const wear=grain*26+Math.sin(x*13)*6+Math.sin((x+y)*.11)*5;
    let luma=206+wear, h=grain*.15;
    if(edge<13){luma+=22; h+=.45;}
    if(seam<=2){luma=seam===2?239:91;h-=seam===2?0:2;}
    if(rivet<6){luma=rivet<4?245:66;h+=rivet<4?2:-1;}
    if(vent){luma=x%9<6?65:196;h-=x%9<6?2:.2;}
    if(vx===44 || vy===50){luma-=31; h-=.4;}
    const rust=Math.max(0,Math.sin(.13*x+.04*y)*.2+Math.cos(y*.06)*.32+grain*.6-.29);
    tint[i]=luma; tint[i+1]=luma-72*rust; tint[i+2]=luma-105*rust; tint[i+3]=255;
    orm[i+1]=132+wear+rust*110-h*16;
    orm[i+2]=158-rust*180;
    orm[i+3]=255; height[index]=h;
  }
  for(let i=0;i<n*n;i++){
    const x=(height[(i-1)&65535]-height[(i+1)&65535])*.39;
    const y=(height[(i-n)&65535]-height[(i+n)&65535])*.39;
    const inv=127/Math.sqrt(1+x*x+y*y);
    normals[i*4]=128+x*inv; normals[i*4+1]=128+y*inv;
    normals[i*4+2]=128+inv; normals[i*4+3]=255;
  }
  const texture=(bytes:Uint8ClampedArray)=>{
    const t=new T.DataTexture(new Uint8Array(bytes.buffer),n,n);
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;
    return t;
  };
  const packed=texture(orm);
  return new T.MeshStandardMaterial({map:texture(tint),normalMap:texture(normals),
    roughnessMap:packed,metalnessMap:packed,metalness:1,roughness:1});
}

// Twenty-six flat faces. The bevels catch highlights even as the housing turns
// away from the key light. Reuse this mesh for all cast parts and optical lenses.
function housing() {
  const p:number[]=[],uv:number[]=[],indices:number[]=[];
  const bevel=.42, axes=[0,1,2], signs=[-1,1];
  const corner=(axis:number,a:number,b:number,c:number)=>
    new T.Vector3(a*bevel,b*bevel,c*bevel).setComponent(axis,[a,b,c][axis]*.5);
  function face(points:T.Vector3[],axis:number){
    const [a,b,c]=points;
    const normal=b.clone().sub(a).cross(c.clone().sub(a));
    if(normal.dot(a)<0)points.reverse();
    const base=p.length/3;
    for(const v of points){
      p.push(v.x,v.y,v.z);
      uv.push(.5+v.getComponent((axis+1)%3),.5+v.getComponent((axis+2)%3));
    }
    for(let i=2;i<points.length;i++)indices.push(base,base+i-1,base+i);
  }
  for(const axis of axes)for(const s of signs){
    const v=[1,1,1];v[axis]=s;
    const b=(axis+1)%3,c=(axis+2)%3;
    const point=(k:number)=>corner(k,v[0],v[1],v[2]);
    face([[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,j])=>{
      v[b]=i;v[c]=j;return point(axis);
    }),axis);
    for(const t of signs){
      v[b]=t;v[c]=1;const a1=point(axis),b1=point(b);
      v[c]=-1;face([a1,b1,point(b),point(axis)],axis);
    }
  }
  for(const a of signs)for(const b of signs)for(const c of signs)
    face(axes.map(k=>corner(k,a,b,c)),0);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);g.computeVertexNormals();return g;
}

// Cross-sections follow the bank and width of the simulation at both ends,
// including the exposed bridge where the collision rails disappear.
function rails(scene:T.Scene,track:Track,theme:Theme,steel:T.MeshStandardMaterial,gaps:Uint8Array) {
  const solid={p:[] as number[],c:[] as number[],i:[] as number[]};
  const uv:number[]=[];
  const lamps={p:[] as number[],c:[] as number[],i:[] as number[]};
  const tint=new T.Color();
  function strip(a:Frame,b:Frame,side:number,x:number,y:number,x2:number|null,y2:number,color:number,lit=false) {
    const data=lit?lamps:solid, base=data.p.length/3;
    tint.setHex(color); if(lit)tint.multiplyScalar(2.25);
    for(const f of [a,b])for(let j=0;j<2;j++){
      const dx=j?x2:x;
      const offset=dx===null?0:f.width/2+dx;
      const p=f.position.clone().addScaledVector(f.right,side*offset).addScaledVector(f.up,j?y2:y);
      data.p.push(p.x,p.y,p.z); data.c.push(tint.r,tint.g,tint.b);
      if(!lit)uv.push(f===a?0:1,j);
    }
    if(side>0)data.i.push(base,base+2,base+1,base+1,base+2,base+3);
    else data.i.push(base,base+1,base+2,base+1,base+3,base+2);
  }
  for(let i=0;i<track.resolution;){
    if(gaps[i]){i++;continue;}
    const next=i+(i%2 || gaps[i+1] || i+1===track.resolution?1:2);
    const a=track.frames[i], b=track.frames[next%track.resolution];
    const open=a.u>=.47 && a.u<.56;
    for(const side of [-1,1]) {
      strip(a,b,side,1.3,-.6,1.3,-2.5,graphite);
      strip(a,b,side,1.3,-2.5,null,-2.5,0x313b45);
      strip(a,b,side,1.3,-.36,1.3,-.6,i%10===0?graphite:theme.light,true);
      if(open){
        strip(a,b,side,-.04,.03,1.3,.03,i%4===0?warning:ivory,true);
        strip(a,b,side,1.3,.03,1.3,-.36,graphite);
      }else{
        strip(a,b,side,-.04,-.18,.12,.45,0x495966);
        strip(a,b,side,.12,.45,.29,.57,alloy);
        strip(a,b,side,.29,.57,.32,.73,graphite);
        strip(a,b,side,.32,.73,.33,.88,i%8===0?graphite:theme.light,true);
        strip(a,b,side,.33,.88,.20,1.04,graphite);
        strip(a,b,side,.20,1.04,.34,1.26,i%12===0?alloy:ivory);
        strip(a,b,side,.34,1.26,1.3,1.24,0x697982);
        strip(a,b,side,1.3,1.24,1.3,-.36,0x34414c);
      }
    }
    i=next;
  }
  for(const data of [solid,lamps]) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(data.p,3));
    g.setAttribute('color',new T.Float32BufferAttribute(data.c,3));
    g.setIndex(data.i); if(data===solid)g.computeVertexNormals();
    if(data===solid)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    const mat=data===solid?steel.clone():new T.MeshBasicMaterial();
    mat.vertexColors=true;
    const m=new T.Mesh(g,mat);
    m.castShadow=m.receiveShadow=data===solid;
    scene.add(m);
  }
}

// Main silhouettes stay visible on distant stretches. Smaller hydraulic rams,
// hinges, catwalks and cable runs only draw near the current racing corridor.
type Part={matrix:T.Matrix4,color:T.Color};
class Structures {
  parts:Part[][]=Array.from({length:24},()=>[]);
  pipes:Part[][]=Array.from({length:20},()=>[]);
  tube(f:Frame) {
    const bin=this.pipes[Math.floor(f.u*this.pipes.length)];
    return (x:number,y:number,z:number,ex:number,ey:number,ez:number,r:number,color:number)=>{
      const p=new T.Vector3((x+ex)/2,(y+ey)/2,(z+ez)/2).applyQuaternion(f.rotation).add(f.position);
      const axis=new T.Vector3(ex-x,ey-y,ez-z),length=axis.length();
      const q=f.rotation.clone().multiply(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
      bin.push({matrix:new T.Matrix4().compose(p,q,new T.Vector3(r,length,r)),color:new T.Color(color)});
    };
  }
  place(f:Frame) {
    const bin=2*Math.floor(f.u*12);
    return (x:number,y:number,z:number,w:number,h:number,d:number,color:number,angle=0,lit=false)=>{
      const p=new T.Vector3(x,y,z).applyQuaternion(f.rotation).add(f.position);
      const q=f.rotation.clone();
      if(angle)q.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),angle));
      const matrix=new T.Matrix4().compose(p,q,new T.Vector3(w,h,d));
      this.parts[bin+Number(lit)].push({matrix,color:new T.Color(color)});
    };
  }
  build(scene:T.Scene,steel:T.MeshStandardMaterial) {
    const cast=housing(), distant=new T.BoxGeometry(), cylinder=new T.CylinderGeometry(1,1,1,12);
    const satin=new T.MeshStandardMaterial({metalness:.73,roughness:.32});
    const light=new T.MeshBasicMaterial({color:new T.Color(3.1,3.1,3.1)});
    const nearby:{batch:T.InstancedMesh;u:number}[]=[];
    const housings:{batch:T.InstancedMesh;u:number}[]=[];
    const batchParts=(parts:Part[],geometry:T.BufferGeometry,material:T.Material)=>{
      if(!parts.length)return;
      const batch=new T.InstancedMesh(geometry,material,parts.length);
      parts.forEach((part,i)=>{
        batch.setMatrixAt(i,part.matrix); batch.setColorAt(i,part.color);
      });
      batch.castShadow=material===steel; batch.receiveShadow=material!==light;
      batch.computeBoundingSphere(); scene.add(batch);
      return batch;
    };
    this.parts.forEach((parts,index)=>{
      const batch=batchParts(parts,cast,index%2?light:steel);
      if(batch)housings.push({batch,u:(Math.floor(index/2)+.5)/12});
    });
    this.pipes.forEach((parts,index)=>{
      const batch=batchParts(parts,cylinder,satin);
      if(batch)nearby.push({batch,u:(index+.5)/this.pipes.length});
    });
    return (distance:number,length:number)=>{
      const position=(distance/length)%1;
      // The same instance matrices work with both LODs. At this distance the
      // chamfers are subpixel, but keep the full silhouette and lamp color.
      for(const {batch,u} of housings){
        const delta=((u-position+1.5)%1-.5)*length;
        batch.geometry=delta>-length/24-70&&delta<length/24+450?cast:distant;
      }
      for(const {batch,u} of nearby){
        const delta=((u-position+1.5)%1-.5)*length;
        batch.visible=delta>-length*.025-55&&delta<length*.025+390;
      }
    };
  }
}

function hinge(structures:Structures,f:Frame,x:number,y:number,z:number,r:number) {
  const tube=structures.tube(f);
  tube(x,y,z,x,y,z-.26,r,0x14222f);
  tube(x,y,z-.26,x,y,z-.37,r*.84,0xabbcc0);
  tube(x,y,z-.37,x,y,z-.43,r*.62,0x253947);
  tube(x,y,z-.43,x,y,z-.51,r*.35,0x869798);
  for(let j=0;j<6;j++){
    const a=x+Math.cos(j*Math.PI/3)*r*.73,b=y+Math.sin(j*Math.PI/3)*r*.73;
    tube(a,b,z-.37,a,b,z-.44,r*.09,0x263542);
  }
}

function catwalk(structures:Structures,f:Frame,y:number,z:number){
  const tube=structures.tube(f),edge=f.width/2+3;
  for(const h of [.64,1.35])tube(-edge,y+h,z,edge,y+h,z,.074,0xa2aeb6);
  for(let i=-edge+1;i<edge;i+=2)tube(i,y-.24,z,i,y+1.4,z,.09,alloy);
  for(const side of [-1,1]){
    for(let x0=2.5;x0+2.4<=edge+.5;x0+=2.4){
      const x=x0*side;
      tube(x,y-.1,z,x+side*1.15,y-1.52,z,.13,alloy);
      tube(x+side*1.15,y-1.52,z,x+side*2.4,y-.1,z,.13,alloy);
    }
  }
}

function portal(scene:T.Scene,track:Track,structures:Structures,theme:Theme,sector:number) {
  const d=track.length*sector/3;
  if(track.jumps.some(j=>d>j.start-j.ramp-30 && d<j.end+140))return;
  const f=track.sample(d), put=structures.place(f),half=f.width/2;
  const tube=structures.tube(f);
  const accent=new T.Color(theme.paint).getHex();
  put(0,16.5,0,f.width+12,5.6,5,graphite);
  put(0,19.5,0,f.width+15,.62,5.6,alloy);
  put(0,13.6,0,f.width+7,.45,5.7,alloy);
  catwalk(structures,f,19.77,-2.18);
  for(const y of [13.78,19.32])tube(-half-1,y,-2.85,half+1,y,-2.85,.12,ivory);
  for(const side of [-1,1]) {
    const x=side*(half+4);
    put(x,7,0,4.8,24,6.4,graphite);
    put(x,4,0,6,9,7.2,alloy);
    put(x,8,-3.8,2.9,17,.6,accent);
    put(x,9,-4.2,2.1,13,.6,graphite);
    put(x,9,-4.55,.42,12,.18,theme.light,0,true);
    put(side*(half+6.8),13,0,1.6,20,4,ivory,side*-.16);
    put(side*(half+.8),11,0,1.3,8.7,5,alloy,side*.66);
    put(side*(half+.8),11,-2.56,.22,6.6,.2,theme.light,side*.66,true);
    hinge(structures,f,side*(half+1.9),9.3,-3.25,1.12);
    hinge(structures,f,side*(half-.1),13.6,-2.92,.79);
    for(const k of [-1,1]){
      const u=x+k*1.72;
      tube(u,0,-3.75,u,18,-3.75,.22,0x647982);
      for(let j=0;j<5;j++)tube(u,j*3.4,-3.75,u,j*3.4+.48,-3.75,.32,graphite);
      tube(u,6,-3.75,u,8,-3.75,.25,0xdfe3dc);
    }
    for(let j=0;j<4;j++){
      put(x,17+j*.62,-3.34,3.8,.3,.6,alloy);
      put(side*(half-4+j*2),19.9,0,1.1,.8,5,graphite);
      put(side*(7+j*2.25),13.2,0,1.7,.25,4,0xb7eaff,0,true);
    }
    put(side*(half+7.7),24,0,.18,6,.18,graphite);
    put(side*(half+7.7),27,0,.29,.41,.29,warning,0,true);
    // Flanking ribbed LED panels complete the wider timing tower.
    for(let j=0;j<4;j++){
      put(side*(16.2+j*1.58),16.5,-2.64,.89,3.5,.27,alloy,side*.28);
      put(side*(16.2+j*1.58),16.5,-2.84,.32,2.9,.22,theme.light,side*.28,true);
    }
  }
  if(!sector) {
    put(0,12.4,0,11,2.1,2,graphite);
    for(let j=-2;j<=2;j++){
      tube(j*2,12.4,-.9,j*2,12.4,-1.17,.88,alloy);
      tube(j*2,12.4,-1.17,j*2,12.4,-1.24,.74,graphite);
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
  ctx.fillStyle='#06132240';
  for(let y=0;y<256;y+=5)ctx.fillRect(0,y,1536,1);
  ctx.fillStyle='#d0f5ff';
  for(let i=0;i<7;i++)ctx.fillRect(1496-i*14,12,9,20);
  const sign=new T.Mesh(new T.PlaneGeometry(30,5),
    new T.MeshBasicMaterial({map:paintTexture(ctx),color:new T.Color(1.65,1.65,1.65)}));
  sign.position.copy(f.position).addScaledVector(f.up,16.6).addScaledVector(f.tangent,-2.57);
  sign.quaternion.copy(f.rotation);sign.rotateY(Math.PI);scene.add(sign);
}

// Read the simulation's countdown directly so pause and replay stay in sync.
function launchLights(scene:T.Scene,track:Track) {
  const f=track.frames[0];
  const lights=new T.InstancedMesh(new T.CylinderGeometry(.61,.64,.19,24).rotateX(Math.PI/2),
    new T.MeshBasicMaterial({color:new T.Color(4,4,4)}),5);
  lights.position.copy(f.position);
  lights.quaternion.copy(f.rotation);
  const standby=new T.Color(0x263138), ready=new T.Color(0xff5310), go=new T.Color(0x28ffad);
  for(let i=0;i<5;i++){
    lights.setMatrixAt(i,new T.Matrix4().makeTranslation(4-2*i,12.4,-1.31));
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
  const width=track.frames[0].width*16, ctx=canvas(width,1280);
  for(let j=0;j<2;j++)for(let i=0;i<Math.floor(width/24);i++){
    ctx.fillStyle=(j+i)%2?'#ebe9d9':'#1b2229';
    ctx.fillRect(i*24,40+j*24,24,24);
  }
  ctx.lineWidth=3;ctx.strokeStyle=ctx.fillStyle='#f2f3e7';
  ctx.font='italic 900 37px Arial';ctx.textAlign='center';
  for(let i=0;i<6;i++){
    const x=width*.5+(i%2?-80:80), y=16*(40+13*Math.floor(i/2));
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

// Both ends of the broken viaduct have a capped box girder. Beacon height
// rises toward the launch lip and falls away from the touchdown threshold.
function jumpFixtures(track:Track,structures:Structures){
  for(const {start,end,ramp} of track.jumps)for(const launch of [true,false]){
    const d=launch?start:end, sign=launch?-1:1;
    const color=launch?0x36ffe3:0xffb443;
    const lip=track.sample(d), put=structures.place(lip), tube=structures.tube(lip);
    put(0,-2.64,sign*1.6,lip.width+2.6,5.18,3.2,graphite);
    put(0,-.45,sign*.35,lip.width+2.4,.8,.7,alloy);
    put(0,-4.94,sign*.62,lip.width+4,.66,1.24,alloy);
    for(let i=-4;i<=4;i++){
      const x=i*lip.width/9;
      put(x,-1.61,.1*sign,4.76,1.08,.8,color,0,true);
      for(const s of [-1,1])tube(x,-4.6,0,x+s*2.3,-2.45,0,.19,alloy);
    }
    for(let i=0;i<5;i++){
      const f=track.sample(d+sign*(4+i*Math.min(27,ramp/5)));
      const mount=structures.place(f), pipe=structures.tube(f);
      const height=i===0?(launch?17:26):12-i*1.95;
      for(const side of [-1,1]){
        const x=side*(f.width/2+2.2);
        mount(x,-1,0,3.8,6.4,5.8,graphite);
        mount(x,1.9,0,3.46,1.35,5.16,alloy);
        mount(x,height*.5,0,1.98,height,2.95,0x263b49);
        mount(x,height*.55,-1.51,1.28,height*.83,.31,color,0,true);
        mount(x-side*.98,height*.55,0,.17,height*.8,1.48,color,0,true);
        mount(x,height,0,2.42,.84,3.26,ivory);
        mount(x,height+.65,0,1.26,.72,1.56,color,0,true);
        pipe(x+side*1.32,1,0,x+side*.92,height,0,.29,alloy);
        if(i===0){
          // Outside the running surface, preserving the full width in flight.
          mount(x+side*1.56,height*.44,0,1.12,height*.93,2.6,alloy,-side*.095);
          for(let k=0;k<4;k++)mount(x,height*(.24+k*.17),-.2,2.3,.42,3.26,graphite);
          pipe(x+side*.64,height,0,x+side*.64,height+4,0,.12,0xbfcacb);
          mount(x+side*.64,height+4,0,.39,.64,.39,warning,0,true);
        }
      }
    }
  }
}

// One mesh, using the same triangles as the banked road. No alpha texture,
// no planes hanging over the gap, and a fixed metre spacing on every map.
function jumpGuidance(scene:T.Scene,track:Track){
  const p:number[]=[],uv:number[]=[],indices:number[]=[];
  const step=track.length/track.resolution;
  function paint(first:number,last:number,origin:number){
    for(let i=first;i<=last;i++){
      const f=track.frames[i], base=p.length/3;
      for(const s of [-1,1]){
        const v=f.position.clone().addScaledVector(f.right,f.width*s/2);
        p.push(v.x,v.y,v.z);uv.push(s,i*step-origin);
      }
      if(i!==first)indices.push(base-2,base,base-1,base-1,base,base+1);
    }
  }
  for(const {start,end,ramp} of track.jumps){
    paint(Math.round((start-ramp)/step),Math.round(start/step),start);
    paint(Math.round(end/step),Math.round((end+133)/step),end);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    uniforms:{clock:{value:0}},
    vertexShader:`
      varying vec2 mark;
      varying float depth;
      void main(){
        mark=uv;
        vec4 view=modelViewMatrix*vec4(position,1.);
        depth=-view.z;gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec2 mark;
      varying float depth;
      uniform float clock;
      float band(float d,float width){
        float aa=clamp(fwidth(d),.018,.6);
        return 1.-smoothstep(width-aa,width+aa,abs(d));
      }
      void main(){
        float x=abs(mark.x), d=mark.y;
        bool launch=d<0.;
        vec3 neon=launch?vec3(.06,2.55,1.72):vec3(2.9,1.35,.18);
        float lanes=1.-smoothstep(.63,.69,x);
        float phase=mod(d+x*12.+15.,18.)-9.;
        float arrow=lanes*max(band(phase,1.32),band(phase+3.12,.31));
        float edge=band(x-.785,.016)*max(.46,step(.28,fract(d/12.)));
        float ticks=band(x-.7,.049)*band(mod(d+1.5,6.)-3.,.53);
        float threshold=band(abs(d)-1.38,.91)*step(.14,fract(x*13.));
        float landing=band(x-.37,.046)*band(mod(d+6.,22.)-11.,6.);
        float guidance=launch?arrow:landing;
        float lamp=max(max(edge,ticks),max(threshold,guidance));
        float pulse=.65+.35*cos(.105*d-clock*4.);
        float underlay=launch?lanes*band(phase+.66,3.6)*.48:.0;
        float fade=(1.-smoothstep(100.,132.,abs(d)))*(1.-smoothstep(220.,850.,depth));
        float opacity=max(lamp,underlay)*fade;
        vec3 color=mix(vec3(.009,.025,.035),neon*pulse,lamp);
        gl_FragColor=vec4(color,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(g,material);
  mesh.renderOrder=-1;scene.add(mesh);
  return material;
}

export function addRaceway(scene:T.Scene,track:Track) {
  const theme=themes[track.id], structures=new Structures();
  const gaps=missingSpans(track);
  deck(scene,track,theme,gaps);
  const steel=casingFinish();
  rails(scene,track,theme,steel,gaps);
  startingGrid(scene,track);
  jumpFixtures(track,structures);
  const guidance=jumpGuidance(scene,track);
  for(let sector=0;sector<3;sector++)portal(scene,track,structures,theme,sector);
  const accent=new T.Color(theme.paint).getHex();
  const random=seededRandom(8325);
  for(let d=12,j=0;d<track.length;d+=16,j++) {
    if(track.jumps.some(jump=>d>jump.start-8 && d<jump.end+8))continue;
    const f=track.sample(d),put=structures.place(f),tube=structures.tube(f),half=f.width/2;
    const exposed=f.u>.47&&f.u<.56;
    if(j%3===0){
      put(0,-3.4,0,f.width+8,2.4,3.6,graphite);
      put(0,-4.8,0,f.width+6,.62,4,alloy);
      for(const s of [-1,1])put(s*(half-8),-9,0,2,16,3.4,alloy,s*-.96);
    }
    if(exposed)continue;
    // Leave the whole approach, flight and touchdown zone clear of overhead
    // furniture, including sunshades extending 25 metres beyond their bases.
    if(track.jumps.some(jump=>d>=jump.start-jump.ramp-36 && d<=jump.end+140))continue;
    for(const s of [-1,1]){
      const edge=s*(half+.85);
      put(edge,.21,0,1.44,2.42,1.55,0x374652);
      tube(edge,1.32,0,edge,1.55,0,.69,alloy);
      tube(edge,1.54,0,edge,1.73,0,.56,graphite);
      // A small framed lens instead of illuminating the entire guard.
      put(edge,1.61,-.38,.77,.22,.47,j%3===0?warning:0xa4c5d1,0,true);
      tube(edge,1.72,0,edge,1.82,0,.57,0x8d9a9c);
      for(const z of [-.51,.51])
        tube(edge-s*.62,.32,z,edge-s*.57,1.49,z,.095,alloy);
      // A close, high-frequency visual reference along the outside of bends.
      // Never place a pole next to the unprotected edges of the skyway.
      if(j%4!==0 && f.curvature*s<-.001 && j%7!==2){
        const x=s*(half+1.5);
        tube(x-s*.27,.35,0,x+s*.27,4.8,0,.15,0x82919b);
        tube(x-s*.27,.35,0,x-s*.05,2.35,0,.23,graphite);
        put(x+s*.21,4,-.24,.21,1.42,.14,theme.light,-s*.13,true);
        tube(x+s*.27,4.68,0,x+s*.3,4.93,0,.26,accent);
      }
    }
    // Keep the shutter approach and sector timing structures unobstructed.
    if([0,1/3,2/3,1,...GATES].some(u=>Math.abs(f.u-u)*track.length<31))continue;
    if(j%4===0 && j%7!==2 && Math.abs(f.curvature)>.0016){
      const s=-Math.sign(f.curvature), x=s*(half+3.6);
      put(x,3.25,0,6.9,4.5,.55,alloy);
      put(x,3.25,-.24,6.67,4.18,.23,graphite);
      for(const k of [-1,1]){
        tube(x+k*1.98,-.95,.52,x+k*1.98,4.7,.52,.22,alloy);
        tube(x+k*2.97,1.6,-.37,x+k*2.97,4.9,-.37,.06,0x7f8e98);
      }
      for(let i=-1;i<=1;i++)for(const k of [-1,1])
        put(x+i*1.98,3.25+k*.77,-.48,2.22,.45,.21,0xffa425,s*k*.95,true);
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
        hinge(structures,f,x,h,-1.52,.88);
        const tip=x-s*span*.71;
        tube(x,height-.6,-1.3,tip,h+.52,-1.3,.107,alloy);
        tube(x,h-.2,-1.4,x-s*.29*span,h+.14,-1.4,.19,0x7b8589);
        tube(x-s*.29*span,h+.14,-1.4,tip,h+.48,-1.4,.11,0xebebe3);
        for(const k of [-1,1]){
          const offset=x+k*1.76;
          tube(offset,.06,-3.12,offset,5.1,-3.12,.18,0xb8bec1);
          tube(offset,.06,-3.12,offset,1.65,-3.12,.29,graphite);
          tube(offset,3.78,-3.12,offset,4.23,-3.12,.25,accent);
          tube(x+k*.66,4.4,-1.05,x+k*.66,height*.93,-1.05,.13,0xadb3b4);
        }
        for(let i=1;i<6;i++){
          const a=(i-1)/5,b=i/5;
          tube(x+s*(i%2?0:1.6+a*2),height*a*.88,-.45,
            x+s*(i%2?1.6+b*2:0),height*b*.88,-.45,.16,alloy);
        }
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
      put(s*(half+5.85),8,0,1.3,18,2.3,alloy,s*-.11);
      put(x,11,0,4.3,.95,5.1,alloy);
      put(x,11.7,0,3.6,.42,4.7,theme.light,0,true);
      put(x,14,0,3.9,5.6,4.3,graphite);
      hinge(structures,f,s*(half+3.15),12.45,-2.57,1.05);
      hinge(structures,f,s*(half-2.35),17.55,-2.33,.83);
      for(const k of [-1,1]){
        const u=x+k*1.32;
        tube(u,.65,-2.4,u,10.8,-2.4,.185,0x98a3ab);
        for(let i=0;i<4;i++)tube(u,1+i*2.75,-2.4,u,1.4+i*2.75,-2.4,.25,graphite);
        tube(s*(half+2.1),13.7+k*.7,-2.25,s*(half-1.4),16.6+k*.7,-2.25,.12,ivory);
      }
      tube(s*(half+8.9),20.68,0,s*(half-4.3),20.36,0,.17,alloy);
      put(s*(half+.4),15,0,2,10.8,4.2,alloy,s*.86);
      put(s*(half+.4),15,-2.25,.48,8,.3,theme.light,s*.86,true);
      for(let i=0;i<5;i++)put(x,12.5+i*.77,-2.26,3.6,.31,.4,alloy);
      put(s*(half+7.8),9,0,1.6,25,3.6,graphite,-s*.14);
      put(s*(half+9),18,-2,1,5,.35,accent,-s*.14);
    }
    if(bridge){
      catwalk(structures,f,20.22,-2.36);
      put(0,19,0,f.width+10,2.1,4,graphite);
      put(dominant*13,21,0,9,2.2,4,alloy);
      put(dominant*13,21,-2.14,7.5,1.23,.34,graphite);
      for(let i=-2;i<=2;i++)put(dominant*13+i*1.4,21,-2.41,.77,.54,.28,theme.light,0,true);
      put(dominant*15,25,0,.32,8,.32,graphite);
      put(dominant*15,29,0,.47,.67,.47,warning,0,true);
      for(const z of [-2,2])put(0,20,z,f.width+14,.85,.6,alloy);
      for(let i=-Math.floor(half/4.7);i<=Math.floor(half/4.7);i++){
        put(i*4.7,17.76,0,3.8,.35,3.8,alloy);
        put(i*4.7,17.53,0,2.9,.18,2.9,0xc5edff,0,true);
      }
    }
  }
  const nearby=structures.build(scene,steel), lights=launchLights(scene,track);
  return (race:Race)=>{
    nearby(race.player.distance,track.length);
    guidance.uniforms.clock.value=race.time;
    lights(race);
  };
}
