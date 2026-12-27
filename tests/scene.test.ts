import { afterAll, describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { Track } from '../src/track';
import { Race } from '../src/race';
import { addRaceway } from '../src/raceway';
import { World } from '../src/world';
// Canvas drawings are stubbed only for CPU scene-graph validation, not visual verification.
const context={
  canvas:{},save(){},restore(){},translate(){},scale(){},
  fillRect(){},strokeRect(){},fillText(){}
};
vi.stubGlobal('document',{createElement:()=>({width:0,height:0,getContext:()=>context})});
afterAll(()=>vi.unstubAllGlobals());
describe('raceway jump geometry',()=>{
  for(const id of ['spindle','desert','industrial'] as const){
    it(id+' interrupts both rails and the full deck, with solid launch and landing surfaces',()=>{
      const track=new Track(id),race=new Race(track),scene=new T.Scene();
      const update=addRaceway(scene,track);
      scene.updateMatrixWorld(true);
      expect(track.jumps).toHaveLength(3);
      for(const {start,end,ramp} of track.jumps){
        race.player.distance=start;
        update(race);
        for(const d of [start-ramp*.8,start-.4,start+5,start+29,(start+end)/2,end-8,end+.4,end+35,end+105]){
          const f=track.sample(d), gap=d>start && d<end;
          for(const lane of [-.46,0,.46]){
            const origin=track.point(d,lane*f.width,40);
            const ray=new T.Raycaster(origin,f.up.clone().negate(),0,100);
            const hits=ray.intersectObjects(scene.children,true);
            if(gap){
              expect(hits).toHaveLength(0);
            }else{
              // Ignore painted guidance when checking the deck itself. A
              // stray decal must not make a missing solid landing pass.
              const solid=hits.find(h=>h.object instanceof T.Mesh && !h.object.material.transparent);
              expect(Math.abs((solid?.distance??Infinity)-40)).toBeLessThan(.22);
            }
          }
        }
        // Shoot outward from just inside each rail to avoid catching the lip
        // fascia, approach markings or the tall beacons behind the rails.
        for(const d of [start-10,start+10,(start+end)/2,end-10,end+10]){
          const f=track.sample(d);
          for(const side of [-1,1]){
            const origin=track.point(d,side*(f.width/2-2),.68);
            const ray=new T.Raycaster(origin,f.right.clone().multiplyScalar(side),0,3);
            const hits=ray.intersectObjects(scene.children,true);
            if(d>start && d<end)expect(hits).toHaveLength(0);
            else expect(hits.length).toBeGreaterThan(0);
          }
        }
      }
    });
  }
});

describe('scene lifecycle and transforms',()=>{
  it('keeps geometry finite and reuses craft resources across restarts',()=>{
    const track=new Track(),race=new Race(track),world=new World(track);
    world.update(race,1/60,0);
    const count=()=>{let nodes=0;world.scene.traverse(()=>nodes++);return nodes;};
    const initial=count(),crafts=world.crafts.map(x=>x.group.uuid);
    for(let trial=0;trial<4;trial++){
      race.reset('racing');for(let i=0;i<180;i++){race.step(1/60,race.ai(race.player));world.update(race,1/60,i/60,.5);}
      expect(count()).toBe(initial);expect(world.crafts.map(x=>x.group.uuid)).toEqual(crafts);
    }
    world.scene.updateMatrixWorld(true);
    world.scene.traverse(o=>{
      expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true);
      if(o instanceof T.Mesh || o instanceof T.Points) {
        expect(Array.from(o.geometry.attributes.position.array).every(Number.isFinite)).toBe(true);
        if(o instanceof T.InstancedMesh)expect(Array.from(o.instanceMatrix.array).every(Number.isFinite)).toBe(true);
      }
    });
    expect(world.crafts).toHaveLength(6);world.dispose();
  });
});
