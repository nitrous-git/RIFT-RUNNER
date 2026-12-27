import { describe, it, expect } from 'vitest';
import { Track, seededRandom } from '../src/track';
import { Race, CRUISE_SPEED, SUSTAINED, OVERDRIVE, advanceProgress, ranking, IDLE, CHECKPOINTS, LAPS, gateLane } from '../src/race';
import type { Progress } from '../src/race';
const track=new Track();
const progress=():Progress=>({distance:0,nextCheckpoint:1,finishedAt:null,lapTimes:[],lapStart:0});

describe('The Spindle geometry',()=>{
  it('preserves arc-length sampling along the racing line beneath the ramps',()=>{
    for(let d=0;d<track.length-10;d+=10){
      // Measure progress on the route. The raised deck adds vertical travel.
      const a=track.sample(d).position,b=track.sample(d+10).position;
      if(track.jumps.some(j=>d+10>=j.start-j.ramp && d<=j.end)){
        a.y=track.curve.getPointAt(d/track.length).y;
        b.y=track.curve.getPointAt((d+10)/track.length).y;
      }
      const span=a.distanceTo(b);
      expect(span).toBeGreaterThan(9.8);expect(span).toBeLessThan(10.2);
    }
  });
  it('has orthonormal, nondegenerate frames and no vertical singularity',()=>{for(const f of track.frames){expect(f.right.length()).toBeCloseTo(1,5);expect(f.up.length()).toBeCloseTo(1,5);expect(f.tangent.dot(f.right)).toBeCloseTo(0,5);expect(f.tangent.dot(f.up)).toBeCloseTo(0,5);expect(Math.abs(f.tangent.y)).toBeLessThan(.9);expect(f.rotation.length()).toBeCloseTo(1,5);}});
  it('closes continuously across the seam',()=>{const a=track.sample(track.length-.01),b=track.sample(.01);expect(a.position.distanceTo(b.position)).toBeLessThan(.03);expect(a.rotation.angleTo(b.rotation)).toBeLessThan(.01);expect(a.width).toBe(b.width);});
  it('repeats seeded scenery consistently',()=>{const a=seededRandom(3017),b=seededRandom(3017);expect(Array.from({length:100},a)).toEqual(Array.from({length:100},b));});
});
describe('checkpoint integrity',()=>{
  it('rejects backwards movement and skipped checkpoints',()=>{const p=progress();expect(advanceProgress(p,-5,2400,1)).toBe(false);expect(advanceProgress(p,300,2400,2)).toBe(false);expect(p.nextCheckpoint).toBe(1);expect(p.distance).toBe(0);});
  it('requires all checkpoints for exactly two laps',()=>{const p=progress();for(let d=10;d<=4800;d+=10)expect(advanceProgress(p,d,2400,d/100)).toBe(true);expect(p.nextCheckpoint).toBe(49);expect(p.lapTimes).toEqual([24,24]);expect(p.finishedAt).toBe(48);expect(advanceProgress(p,4810,2400,50)).toBe(false);});
  it('does not count crossing the initial grid as a lap',()=>{const race=new Race(track);for(let i=0;i<120;i++)advanceProgress(race.player,race.player.distance+1,track.length,i/60);expect(race.player.lapTimes).toHaveLength(0);});
  it('ranks finished racers first, resolves ties, then uses legal distance',()=>{const race=new Race(track),[a,b,c]=race.racers;a.distance=20;b.distance=100;c.finishedAt=30;expect(ranking([a,b,c]).map(r=>r.id)).toEqual([2,1,0]);a.finishedAt=30;expect(ranking([c,a]).map(r=>r.id)).toEqual([0,2]);});
});
describe('simulation integration',()=>{
  it('freezes countdown, race timers and rivals while paused',()=>{const r=new Race(track);r.reset();r.step(1,IDLE);r.pause();const snapshot=JSON.stringify(r);r.step(5,IDLE);expect(JSON.stringify(r)).toBe(snapshot);r.resume();expect(r.phase).toBe('countdown');r.phase='racing';r.step(1/60,{...IDLE,throttle:1});r.pause();const positions=r.racers.map(x=>x.distance),time=r.time;r.step(5,IDLE);expect(r.time).toBe(time);expect(r.racers.map(x=>x.distance)).toEqual(positions);});
  it('charges drift, spends boost, clamps energy and responds to steering/braking',()=>{const r=new Race(track);r.phase='racing';const p=r.player;p.speed=75;p.boost=50;const lane=p.lane;for(let i=0;i<30;i++)r.step(1/60,{throttle:1,brake:0,steer:.4,drift:true,boost:false});expect(p.lane).toBeGreaterThan(lane);expect(p.boost).toBeGreaterThan(50);const b=p.boost;for(let i=0;i<60;i++)r.step(1/60,{throttle:1,brake:0,steer:0,drift:false,boost:true});expect(p.boost).toBeLessThan(b);const speed=p.speed;r.step(.05,{...IDLE,brake:1});expect(p.speed).toBeLessThan(speed);expect(p.boost).toBeGreaterThanOrEqual(0);expect(p.boost).toBeLessThanOrEqual(100);});
  it('recovers backwards to the last checkpoint without gaining progress',()=>{const r=new Race(track);r.phase='racing';for(let i=0;i<400;i++)advanceProgress(r.player,r.player.distance+1,track.length,i/60);const before=r.player.distance,cp=r.player.nextCheckpoint;r.recover(r.player);expect(r.player.distance).toBeLessThanOrEqual(before);expect(r.player.nextCheckpoint).toBe(cp);expect(r.player.recovery).toBeGreaterThan(0);expect(r.player.lane).toBe(0);});
  it('penalizes wall contact and falls at exposed edges',()=>{const r=new Race(track);r.phase='racing';r.player.speed=80;r.player.lane=30;r.step(1/60,IDLE);expect(r.player.impacts).toBe(1);expect(r.player.speed).toBeLessThan(65);r.player.distance=track.length*.5;r.player.nextCheckpoint=13;r.player.lane=20;r.step(1/60,IDLE);expect(r.player.recovery).toBeGreaterThan(0);});
  it('can steer off an exposed bridge at 60 Hz, recover and continue',()=>{
    const r=new Race(track);r.reset('racing');
    const p=r.player;
    for(let i=0;i<60*60 && p.distance<track.length*.48;i++)r.step(1/60,r.ai(p));
    expect(p.distance).toBeGreaterThanOrEqual(track.length*.48);
    const impacts=p.impacts;
    for(let i=0;i<120 && p.recovery<=0;i++){
      r.step(1/60,{...IDLE,throttle:1,boost:true,drift:true,steer:1});
    }
    expect(p.recovery).toBeGreaterThan(0);
    expect(p.impacts).toBe(impacts);
    expect(p.lane).toBe(0);
    for(let i=0;i<60*15 && p.distance<track.length*.57;i++)r.step(1/60,r.ai(p));
    expect(p.distance).toBeGreaterThanOrEqual(track.length*.57);
  });
  it('does not gain starting-grid distance by recovering',()=>{const r=new Race(track),before=r.player.distance;r.recover(r.player);expect(r.player.distance).toBeLessThanOrEqual(before);});
  it('eases down from boost speed instead of snapping',()=>{const r=new Race(track);r.phase='racing';r.player.speed=150;r.step(1/60,{...IDLE,throttle:1});expect(r.player.speed).toBeGreaterThan(149);expect(r.player.speed).toBeLessThan(150);});
  it('lets all five rivals finish ahead of a slower player without teleporting',()=>{const r=new Race(track);r.reset('racing');r.player.maxSpeed=75;for(let i=0;i<60*250 && r.phase==='racing';i++)r.step(1/60,r.ai(r.player));expect(r.phase).toBe('finished');expect(r.racers.every(x=>x.finishedAt!==null)).toBe(true);expect(ranking(r.racers).at(-1)?.id).toBe(0);});
  it('moves shutters across the track',()=>{expect(gateLane(1,0)).not.toBeCloseTo(gateLane(5,0));expect(Math.abs(gateLane(60,1))).toBeLessThanOrEqual(8);});
  it('completes and retries a two-lap race with all six simulated drivers',()=>{
    const r=new Race(track);const reports:unknown[]=[];
    for(let trial=0;trial<2;trial++){
      r.reset('racing');
      // Test-only driver issues the same Controls consumed by the player. No checkpoint shortcuts.
      for(let frame=0;frame<60*300 && r.phase==='racing';frame++){
        r.step(1/60,r.ai(r.player));
        for(const racer of r.racers){expect(Number.isFinite(racer.distance)).toBe(true);expect(racer.boost).toBeGreaterThanOrEqual(0);expect(racer.boost).toBeLessThanOrEqual(100);}
      }
      expect(r.phase).toBe('finished');expect(r.player.nextCheckpoint).toBe(CHECKPOINTS*LAPS+1);expect(r.player.lapTimes).toHaveLength(2);expect(r.player.finishedAt).toBeGreaterThan(2*track.length/(CRUISE_SPEED*OVERDRIVE));expect(r.player.finishedAt).toBeLessThan(240);expect(r.racers).toHaveLength(6);
      expect(r.racers.every(x=>x.distance>track.length)).toBe(true);
      reports.push({trial,trackLength:Math.round(track.length),time:r.player.finishedAt,racers:r.racers.map(x=>({name:x.name,distance:Math.round(x.distance),impacts:x.impacts,finishedAt:x.finishedAt}))});
    }
    console.log('Full race reports',JSON.stringify(reports));
    expect(reports[0]).toEqual({...reports[1] as object,trial:0});
    r.reset();expect(r.time).toBe(0);expect(r.player.boost).toBe(100);expect(r.player.finishedAt).toBeNull();expect(r.player.lapTimes).toHaveLength(0);expect(r.player.nextCheckpoint).toBe(1);
  });
});

describe('Kestrel turbine tuning',()=>{
  it('launches past 400 km/h within 1.2 seconds and reaches cruise under throttle',()=>{
    const race=new Race(track);race.reset('racing');
    const gas={...IDLE,throttle:1};
    for(let i=0;i<72;i++)race.step(1/60,gas);
    expect(race.player.speed*3.6).toBeGreaterThan(400);
    for(let i=0;i<30;i++)race.step(1/60,gas);
    expect(race.player.speed).toBe(CRUISE_SPEED);
  });
  it('builds boost from rest, respects the cap and brakes out of overdrive',()=>{
    const race=new Race(track);race.reset('racing');
    for(let i=0;i<78;i++)race.step(1/60,{...IDLE,boost:true,throttle:1});
    expect(race.player.speed).toBe(CRUISE_SPEED*OVERDRIVE);
    expect(race.player.boost).toBeCloseTo(92.2);
    for(let i=0;i<32;i++)race.step(1/60,{...IDLE,brake:1});
    expect(race.player.speed).toBeLessThan(CRUISE_SPEED);
  });
});

describe('sustained afterburner',()=>{
  it('never cuts throttle with empty reserve and restores peak power by drifting',()=>{
    const race=new Race(track);race.reset('racing');
    const p=race.player; p.boost=0; p.speed=CRUISE_SPEED*SUSTAINED;
    for(let i=0;i<60;i++) {
      race.step(1/60,{...IDLE,boost:true,throttle:1});
      expect(p.boosting).toBe(true);expect(p.speed).toBe(CRUISE_SPEED*SUSTAINED);
    }
    for(let i=0;i<30;i++)race.step(1/60,{...IDLE,boost:true,drift:true,steer:.45,throttle:1});
    expect(p.boosting).toBe(true);expect(p.boost).toBeGreaterThan(11);
    expect(p.speed).toBeGreaterThan(CRUISE_SPEED*SUSTAINED);
  });
  it('recovers charge on lift and immediately drops boost on brake',()=>{
    const race=new Race(track);race.reset('racing');
    const p=race.player;p.boost=0;p.speed=CRUISE_SPEED*SUSTAINED;
    race.step(1/60,{...IDLE,throttle:1,boost:true,brake:1});
    expect(p.boosting).toBe(false);
    for(let i=0;i<60;i++)race.step(1/60,{...IDLE,throttle:1});
    expect(p.boost).toBeGreaterThan(34);
  });
});
