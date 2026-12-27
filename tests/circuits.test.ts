import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { addLandscape } from '../src/landscapes';
import { CHECKPOINTS, LAPS, Race } from '../src/race';
import { Track } from '../src/track';

const circuits = (['spindle', 'desert', 'industrial'] as const).map(id => new Track(id));

it('uses three distinct routes with their own sectors', () => {
  const routes = circuits.map(t => t.point(t.length / 4).toArray().map(Math.round).join(','));
  expect(new Set(routes).size).toBe(3);
  expect(new Set(circuits.flatMap(t => t.sectors)).size).toBe(9);
});

for (const track of circuits) {
  describe(track.id, () => {
    it('wraps continuously with a level grid and gradual changes in banking', () => {
      expect(track.sample(-.01).position.distanceTo(track.sample(.01).position)).toBeLessThan(.03);
      expect(Math.abs(track.sample(-36).bank)).toBeLessThan(.01);
      const deltas = track.frames.map((f, i) => Math.abs(f.bank - track.frames[(i+1)%track.resolution].bank));
      expect(Math.max(...deltas)).toBeLessThan(.03);
      expect(track.frames.every(f => Math.abs(f.rotation.lengthSq()-1)<1e-5)).toBe(true);
      expect(track.sector(track.length * .5)).toBe(1);
      expect(track.sector(track.length * .95)).toBe(2);
      expect(track.sector(track.length)).toBe(0);
    });

    it('allows all six drivers to complete both laps through ordered checkpoints', () => {
      const race = new Race(track);
      race.reset('racing');
      // The race ends when the player finishes. Pace the test driver behind the field.
      race.player.maxSpeed = 75;
      for(let step=0;step<300*60 && race.phase==='racing';step++) {
        race.step(1/60, race.ai(race.player));
      }
      expect(race.phase).toBe('finished');
      expect(race.racers).toHaveLength(6);
      for(const r of race.racers) {
        expect(r.nextCheckpoint).toBe(CHECKPOINTS * LAPS + 1);
        expect(r.lapTimes).toHaveLength(LAPS);
        expect(Number.isFinite(r.finishedAt)).toBe(true);
      }
    });

    if (track.id !== 'spindle') {
      it('leaves the racing line and chase camera clear of scenery', () => {
        const scene = new T.Scene();
        const animate = addLandscape(scene, track);
        expect(scene.children.length).toBeGreaterThan(0);
        const ray = new T.Raycaster();
        // Probe across both rails, excluding the intentional raceway barriers and gates.
        for (let d=0;d<track.length;d+=40) {
          animate(d/100, d);
          scene.updateMatrixWorld(true);
          const f = track.sample(d);
          ray.far = f.width + 4;
          for (const height of [1.5, 9]) {
            ray.set(track.point(d,-ray.far/2,height),f.right);
            expect(ray.intersectObjects(scene.children, true)).toHaveLength(0);
          }
        }
      });
    }
  });
}
