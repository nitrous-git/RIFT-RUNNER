import * as THREE from 'three';

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const wrap = (v: number, n: number) => ((v % n) + n) % n;
export function seededRandom(seed: number) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export interface Frame { position: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3; rotation: THREE.Quaternion; curvature: number; width: number; bank: number; u: number }
export const SECTORS = ['IGNITION DOCKS', 'SKYBREAK CAUSEWAY', 'FRACTURE VAULT'];
export type CircuitId = 'spindle' | 'desert' | 'industrial';
const sectors: Record<CircuitId, string[]> = {
  spindle: SECTORS,
  desert: ['REDLINE MESA', 'SUNSPIRE', 'THE NARROWS'],
  industrial: ['TURBINE ROW', 'THERMAL LIFT', 'CINDER WORKS']
};
const routes: Record<CircuitId, number[][]> = {
  spindle: [[0,40,0],[0,40,350],[160,62,660],[530,120,820],[950,175,700],[1210,210,350],[1170,190,-90],[920,130,-470],[560,75,-650],[290,25,-1050],[-140,10,-1230],[-530,35,-990],[-690,90,-570],[-530,90,-230],[-220,55,-180]],
  // Head counter-clockwise around the mesa, climb the pass, then descend through the slot canyon.
  desert: [
    [0,33,0],[0,32,330],[-165,56,620],[-490,66,705],[-840,48,592],
    [-1170,34,630],[-1420,55,531],[-1480,74,245],[-1280,101,-55],
    [-1170,150,-457],[-980,170,-839],[-598,148,-990],[-212,88,-928],
    [124,42,-1070],[470,28,-1020],[671,39,-773],[585,59,-505],
    [331,38,-436],[83,29,-286]
  ],
  // A winding dockside slalom gives way to the elevated heat exchanger bypass.
  industrial: [
    [0,66,0],[0,66,355],[158,80,635],[463,92,708],[782,76,540],
    [900,63,260],[1142,56,104],[1275,59,-133],[1120,90,-337],
    [776,151,-400],[442,209,-653],[80,242,-760],[-275,228,-612],
    [-593,154,-620],[-921,102,-846],[-1220,75,-777],[-1356,54,-503],
    [-1220,47,-247],[-893,53,-215],[-613,48,-383],[-286,60,-405],[-68,66,-258]
  ]
};
export interface Jump { start:number; end:number; ramp:number; rise:number }
const launches:Record<CircuitId,number[]>={
  spindle:[.115,.389,.893],
  desert:[.153,.383,.584],
  industrial:[.136,.390,.585]
};

export class Track {
  readonly jumps:Jump[];
  readonly sectors: string[];
  readonly curve: THREE.CatmullRomCurve3;
  readonly length: number;
  readonly frames: Frame[] = [];
  readonly resolution = 2400;
  constructor(readonly id: CircuitId = 'spindle') {
    this.sectors = sectors[id];
    const pts = routes[id];
    this.curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), true, 'centripetal');
    this.curve.arcLengthDivisions = 6000;
    this.curve.updateArcLengths(); this.length = this.curve.getLength();
    // Snap both lips to the two-frame spacing of the deck and barrier meshes.
    const stride=2*this.length/this.resolution;
    const snap=(metres:number)=>Math.round(metres/stride)*stride;
    this.jumps=launches[id].map((u,i)=>{
      const start=snap(u*this.length);
      return {start,end:start+snap([184,256,316][i]),ramp:snap(144),rise:21+4*i};
    });
    for (let i=0;i<this.resolution;i++) {
      const u = i/this.resolution, tangent = this.curve.getTangentAt(u).normalize();
      const a = this.curve.getTangentAt(wrap(u-0.001,1)), b = this.curve.getTangentAt(wrap(u+0.001,1));
      const curvature = (b.x*a.z-b.z*a.x)/(0.002*this.length);
      const d=u*this.length, position=this.curve.getPointAt(u);
      for(const jump of this.jumps){
        const x=d-jump.start;
        if(x < -jump.ramp || d>jump.end)continue;
        // The physical takeoff is a quadratic kicker. In the void the spline
        // remains a continuous reference for steering and the flight arc.
        if(x<=0) {
          const t=1+x/jump.ramp;
          position.y+=jump.rise*t*t;
          tangent.y+=2*t*jump.rise/jump.ramp;
        }else{
          const t=x/(jump.end-jump.start);
          position.y+=jump.rise*(1-t*t*(3-2*t));
          tangent.y+=2*jump.rise/jump.ramp*(1-THREE.MathUtils.smoothstep(x,0,70));
        }
        tangent.normalize();
      }
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0), tangent).normalize();
      const up = new THREE.Vector3().crossVectors(tangent, right).normalize();
      const rotation = new THREE.Quaternion();
      const smooth = (t:number) => {t=clamp(t,0,1);return t*t*(3-2*t);};
      const narrowing = smooth((u-.45)/.025)*(1-smooth((u-.55)/.025));
      this.frames.push({ position, tangent, right, up, rotation, curvature, width:48-12*narrowing, bank:0, u });
    }
    // Smooth abrupt spline-knot transitions in the deck and camera only.
    // Preserve the unsmoothed curvature used by steering, centrifugal drift and AI.
    const radius = Math.round(55*this.resolution/this.length);
    const basis = new THREE.Matrix4();
    for (let i=0;i<this.resolution;i++) {
      const f = this.frames[i];
      let turn = 0;
      for(let j=-radius;j<=radius;j++) {
        turn += this.frames[wrap(i+j,this.resolution)].curvature * (radius+1-Math.abs(j));
      }
      const grid = THREE.MathUtils.smoothstep(Math.min(f.u,1-f.u)*this.length,35,130);
      f.bank = grid * clamp(turn * 95 / ((radius+1)**2), -.48, .48);
      for(const jump of this.jumps){
        const x=f.u*this.length;
        f.bank*=THREE.MathUtils.smoothstep(Math.max(jump.start-x,x-jump.end-100),0,120);
      }
      f.right.applyAxisAngle(f.tangent,f.bank);
      f.up.crossVectors(f.tangent,f.right).normalize();
      f.rotation.setFromRotationMatrix(basis.makeBasis(f.right,f.up,f.tangent));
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
