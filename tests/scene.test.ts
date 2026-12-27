import { afterAll, describe, expect, it, vi } from 'vitest';
import * as T from 'three';
import { Track } from '../src/track';
import { Race } from '../src/race';
import { World } from '../src/world';
// Canvas drawings are stubbed only for CPU scene-graph validation, not visual verification.
const context={
  canvas:{},save(){},restore(){},translate(){},scale(){},
  fillRect(){},strokeRect(){},fillText(){}
};
vi.stubGlobal('document',{createElement:()=>({width:0,height:0,getContext:()=>context})});
afterAll(()=>vi.unstubAllGlobals());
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
