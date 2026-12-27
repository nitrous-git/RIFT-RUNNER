import * as THREE from 'three';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const wrap = (v: number, n: number) => ((v % n) + n) % n;
export function seededRandom(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export interface Frame { position: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; rotation: THREE.Quaternion; curvature: number; width: number; bank: number; u: number }
export const SECTORS = ['IGNITION DOCKS', 'SKYBREAK CAUSEWAY', 'FRACTURE VAULT'];
export class Track {
  readonly curve: THREE.CatmullRomCurve3;
  readonly length: number;
  readonly frames: Frame[] = [];
  readonly resolution = 2400;
  constructor() {
    const pts = [[0,40,0],[0,40,350],[160,62,660],[530,120,820],[950,175,700],[1210,210,350],[1170,190,-90],[920,130,-470],[560,75,-650],[290,25,-1050],[-140,10,-1230],[-530,35,-990],[-690,90,-570],[-530,90,-230],[-220,55,-180]];
    this.curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), true, 'centripetal');
    this.curve.arcLengthDivisions = 6000;
    this.curve.updateArcLengths(); this.length = this.curve.getLength();
    for (let i=0;i<this.resolution;i++) {
      const u = i/this.resolution, tangent = this.curve.getTangentAt(u).normalize();
      const a = this.curve.getTangentAt(wrap(u-0.001,1)), b = this.curve.getTangentAt(wrap(u+0.001,1));
      const curvature = (b.x*a.z-b.z*a.x)/(0.002*this.length);
      const bank = clamp(curvature * 95, -.48, .48);
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0), tangent).normalize().applyAxisAngle(tangent, bank);
      const up = new THREE.Vector3().crossVectors(tangent, right).normalize();
      const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,tangent));
      const smooth = (t:number) => {t=clamp(t,0,1);return t*t*(3-2*t);};
      const narrowing = smooth((u-.45)/.025)*(1-smooth((u-.55)/.025));
      this.frames.push({ position:this.curve.getPointAt(u), tangent, right, up, rotation, curvature, width:32-10*narrowing, bank, u });
    }
  }
  sample(distance: number): Frame {
    const t=wrap(distance,this.length)/this.length*this.resolution, i=Math.floor(t), f=t-i;
    const a=this.frames[i], b=this.frames[(i+1)%this.resolution];
    return {position:a.position.clone().lerp(b.position,f), tangent:a.tangent.clone().lerp(b.tangent,f).normalize(), right:a.right.clone().lerp(b.right,f).normalize(), up:a.up.clone().lerp(b.up,f).normalize(), rotation:a.rotation.clone().slerp(b.rotation,f), curvature:a.curvature+(b.curvature-a.curvature)*f, width:a.width+(b.width-a.width)*f, bank:a.bank+(b.bank-a.bank)*f, u:wrap(distance,this.length)/this.length};
  }
  point(distance: number, lane=0, height=0) { const f=this.sample(distance); return f.position.addScaledVector(f.right,lane).addScaledVector(f.up,height); }
  sector(distance: number) { return Math.min(2,Math.floor(wrap(distance,this.length)/this.length*3)); }
}
