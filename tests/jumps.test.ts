import { describe, expect, it } from 'vitest';
import { CHECKPOINTS, CRUISE_SPEED, IDLE, LAPS, OVERDRIVE, Race, SUSTAINED } from '../src/race';
import { Track, type Jump } from '../src/track';

const tick=1/60;
const boost={...IDLE,throttle:1,boost:true};

// Place the pilot one metre from a lip with the correct checkpoint history.
// The other five racers remain behind on the starting grid.
function launch(track:Track, jump:Jump, multiplier:number, lane=0) {
  const race=new Race(track);
  race.reset('racing');
  const p=race.player;
  p.distance=jump.start-1;
  p.nextCheckpoint=Math.floor(p.distance*CHECKPOINTS/track.length)+1;
  p.lane=lane;
  p.speed=CRUISE_SPEED*multiplier;
  p.boost=multiplier===SUSTAINED?0:80;
  race.step(tick,{...boost,boost:multiplier>1});
  expect(race.events.some(e=>e.racer===0 && e.kind==='launch')).toBe(true);
  return race;
}

for(const id of ['spindle','desert','industrial'] as const) {
  const track=new Track(id);
  describe(id+' jumps',()=>{
    it('clears every gap at cruise and rewards faster entries with longer, higher flights',()=>{
      expect(track.jumps).toHaveLength(3);
      for(const jump of track.jumps){
        let lastPeak=0,lastTouchdown=jump.end;
        for(const speed of [1,SUSTAINED,OVERDRIVE]){
          const race=launch(track,jump,speed), p=race.player;
          let peak=0;
          for(let i=0;i<240 && p.flight;i++){
            peak=Math.max(peak,p.altitude);
            race.step(tick,{...boost,boost:speed>1});
          }
          expect(race.events.some(e=>e.racer===0 && e.kind==='land')).toBe(true);
          expect(p.impacts).toBe(0);
          expect(p.altitude).toBe(0);
          expect(p.distance).toBeGreaterThan(lastTouchdown);
          expect(peak).toBeGreaterThan(lastPeak);
          lastPeak=peak;
          lastTouchdown=p.distance;
        }
      }
    });

    it('holds airborne progress through pause, steers without drift and clears flight on restart',()=>{
      const race=launch(track,track.jumps[0],OVERDRIVE), p=race.player;
      const steer={...boost,steer:1,drift:true};
      for(let i=0;i<24;i++)race.step(tick,steer);
      expect(p.lane).toBeGreaterThan(1);
      expect(p.drifting).toBe(false);
      expect(p.altitude).toBeGreaterThan(5);
      const before=[p.distance,p.air,p.altitude,p.lane,p.boost];
      race.pause();
      for(let i=0;i<60;i++)race.step(tick,steer);
      expect([p.distance,p.air,p.altitude,p.lane,p.boost]).toEqual(before);
      race.resume();
      race.step(tick,steer);
      expect(p.air).toBeGreaterThan(before[1]);
      race.reset();
      expect(race.player.flight).toBeNull();
      expect([race.player.altitude,race.player.previousAltitude,race.player.landing]).toEqual([0,0,0]);
    });

    it('gives the center landing bonus only inside the precision zone',()=>{
      for(const lane of [0,10,-10]){
        const race=launch(track,track.jumps[0],SUSTAINED,lane);
        for(let i=0;i<180 && race.player.flight;i++)race.step(tick,boost);
        expect(race.player.landing).toBe(1);
        expect(race.player.boost).toBe(lane===0?35:0);
      }
    });

    it('retries before takeoff even if a checkpoint lies between the far lip and touchdown',()=>{
      const j=track.jumps[0], race=launch(track,j,SUSTAINED,15), p=race.player;
      const launchCheckpoint=p.nextCheckpoint;
      for(let i=0;i<180 && p.flight;i++)race.step(tick,{...boost,steer:1});
      expect(race.events.some(e=>e.racer===0 && e.kind==='miss')).toBe(true);
      expect(p.recovery).toBeGreaterThan(0);
      expect(p.flight).toBeNull();
      expect(p.altitude).toBe(0);
      expect(p.distance).toBeLessThan(j.start);
      expect(p.nextCheckpoint).toBeLessThanOrEqual(launchCheckpoint);
    });

    it('rewinds safely from above a gap and allows a second attempt',()=>{
      const j=track.jumps[0], race=launch(track,j,SUSTAINED), p=race.player;
      for(let i=0;i<120 && p.distance<j.end-10;i++)race.step(tick,boost);
      expect(p.altitude).toBeGreaterThan(0);
      race.recover(p);
      expect(p.distance).toBeLessThan(j.start);
      expect((p.nextCheckpoint-1)*track.length/CHECKPOINTS).toBeLessThan(j.start);
      for(let i=0;i<600 && p.landing===0;i++)race.step(tick,race.ai(p));
      expect(p.distance).toBeGreaterThan(j.end);
      expect(p.landing).toBe(1);
    });

    it('takes all six pilots through each launch and landing on both laps',()=>{
      const race=new Race(track);
      race.reset('racing');
      race.player.maxSpeed=75; // Finish after the rivals, so all flights are simulated.
      const launches=race.racers.map(()=>0),landings=race.racers.map(()=>0);
      for(let i=0;i<180*60 && race.phase==='racing';i++){
        race.step(tick,race.ai(race.player));
        for(const e of race.events){
          if(e.kind==='launch')launches[e.racer]++;
          if(e.kind==='land')landings[e.racer]++;
        }
      }
      expect(race.phase).toBe('finished');
      expect(launches).toEqual(race.racers.map(()=>LAPS*track.jumps.length));
      expect(landings).toEqual(launches);
    });
  });
}
