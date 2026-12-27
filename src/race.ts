import { Track, clamp, wrap } from './track';
export type Phase = 'menu'|'countdown'|'racing'|'paused'|'finished';
export interface Controls { throttle:number; brake:number; steer:number; drift:boolean; boost:boolean }
export const IDLE: Controls={throttle:0,brake:0,steer:0,drift:false,boost:false};
export interface Progress { distance:number; nextCheckpoint:number; finishedAt:number|null; lapTimes:number[]; lapStart:number }
export interface Racer extends Progress {
  air:number; altitude:number; previousAltitude:number; landing:number;
  flight:null|{from:number;to:number;lift:number;side:number;y0:number;y1:number};
  id:number; name:string; color:number; lane:number; previousDistance:number; previousLane:number; lateralVelocity:number; speed:number; boost:number; boosting:boolean; drifting:boolean; slip:number; recovery:number; collisionCooldown:number; passedAt:number; targetLane:number; skill:number; aggression:number; maxSpeed:number; impacts:number }
export interface RaceEvent { kind:'collision'|'recover'|'lap'|'finish'|'pass'|'gate'|'launch'|'land'|'miss'; racer:number }
export const CHECKPOINTS=24, LAPS=2;
export function advanceProgress(p:Progress, next:number, length:number, time:number):boolean {
  if (p.finishedAt!==null || next<p.distance || next-p.distance>length/CHECKPOINTS*.8) return false;
  const boundary=p.nextCheckpoint*length/CHECKPOINTS;
  if(next>=boundary) {
    // Only the next ordered boundary may be crossed in a simulation tick.
    if(next>=boundary+length/CHECKPOINTS) return false;
    p.nextCheckpoint++;
    if((p.nextCheckpoint-1)%CHECKPOINTS===0) {
      p.lapTimes.push(time-p.lapStart); p.lapStart=time;
      if(p.lapTimes.length===LAPS) p.finishedAt=time;
    }
  }
  p.distance=next; return true;
}
export function ranking(racers: Racer[]): Racer[] {
  return [...racers].sort((a,b)=> {
    if(a.finishedAt!==null && b.finishedAt!==null) return a.finishedAt-b.finishedAt || a.id-b.id;
    if(a.finishedAt!==null) return -1; if(b.finishedAt!==null) return 1;
    return b.distance-a.distance || a.id-b.id;
  });
}
export function gateLane(time:number, index:number) { return Math.sin(time*.46+index*2.3)*8; }
export const GATES=[.238,.805];
// Holding Shift always engages the turbines. Only the last 130 km/h uses charge.
export const CRUISE_SPEED=144, SUSTAINED=1.5, OVERDRIVE=1.75;
export function speedLimit(r: Racer) {
  if(!r.boosting)return r.maxSpeed;
  const reserve=clamp(r.boost/25,0,1);
  return r.maxSpeed*(SUSTAINED+(OVERDRIVE-SUSTAINED)*reserve*reserve*(3-2*reserve));
}
function lateralLoad(speed:number,curvature:number,drifting:boolean){
  // Magnetic grip increases as the fans spool up. Limit side force to preserve
  // steering authority above 600 km/h, while boost still pushes wide in bends.
  const gripSpeed=Math.min(141,speed*.79);
  return clamp(-curvature*gripSpeed*gripSpeed*(drifting?.42:.30),-35,35);
}
export class Race {
  phase:Phase='menu'; resumePhase:Phase='racing'; time=0; countdown=3.7; racers:Racer[]=[]; events:RaceEvent[]=[]; countdownMark=4;
  constructor(readonly track:Track,readonly pilot='KESTREL 07') { this.reset('menu'); }
  get player() { return this.racers[0]; }
  reset(phase:Phase='countdown') {
    this.phase=phase; this.time=0; this.countdown=3.7; this.countdownMark=4; this.events=[];
    const names=['YOU / '+this.pilot,'NYX','VANTA','SABLE','ION','HEX'];
    const colors=[0xc7edee,0xff6b36,0x63f5c2,0xe8b9ff,0xffcb65,0x719aff];
    this.racers=names.map((name,id)=>({id,name,color:colors[id],distance:-36-Math.floor(id/2)*13,previousDistance:-36-Math.floor(id/2)*13,lane:id%2 ? 5 : -5,flight:null,air:0,altitude:0,previousAltitude:0,landing:0,previousLane:id%2 ? 5 : -5,nextCheckpoint:1,finishedAt:null,lapTimes:[],lapStart:0,lateralVelocity:0,speed:0,boost:100,boosting:false,drifting:false,slip:0,recovery:0,collisionCooldown:0,passedAt:-20,targetLane:id%2?5:-5,skill:.82+id*.025,aggression:.4+id*.1,maxSpeed:id===0?CRUISE_SPEED:120+id*4.2,impacts:0}));
  }
  pause() { if(this.phase==='racing'||this.phase==='countdown') {this.resumePhase=this.phase;this.phase='paused';} }
  resume() { if(this.phase==='paused') this.phase=this.resumePhase; }
  recover(r:Racer, missed=false) {
    if(r.recovery>0 || r.finishedAt!==null) return;
    r.distance=Math.min(r.distance,Math.max(-36,(r.nextCheckpoint-1)*this.track.length/CHECKPOINTS-1));
    // A checkpoint can fall in a gap. Rewind to the run-up in that case
    // and require the same checkpoint to be passed again in flight.
    if(r.flight)r.distance=Math.min(r.distance,r.flight.from);
    const here=wrap(r.distance,this.track.length);
    for(const j of this.track.jumps)if(here>=j.start-2 && here<=j.end+3){
      r.distance-=here-j.start+j.ramp;
      r.nextCheckpoint=Math.floor(r.distance*CHECKPOINTS/this.track.length)+1;
    }
    r.flight=null;r.air=r.altitude=r.previousAltitude=r.landing=0;r.drifting=false;
    r.lane=0;r.speed=20;r.lateralVelocity=0;r.slip=0;r.boosting=false;r.recovery=1.3;r.boost=Math.max(0,r.boost-12);
    r.previousDistance=r.distance;r.previousLane=0;
    this.events.push({kind:missed?'miss':'recover',racer:r.id});
  }
  private fly(r:Racer, next:number) {
    if(!r.flight){
      const lap=Math.floor(r.distance/this.track.length)*this.track.length;
      const j=this.track.jumps.find(j=>r.distance<lap+j.start && next>=lap+j.start);
      if(!j)return;
      const energy=clamp((r.speed-130)/122,0,1);
      // The magnetic launch strip supplies enough forward speed to clear the
      // gap even after a collision. Faster entries extend the landing point.
      r.speed=Math.max(136,r.speed);
      const from=lap+j.start, to=lap+j.end+30+76*energy;
      r.drifting=false;
      r.flight={from,to,side:this.track.sample(from).curvature>=0?1:-1,lift:(to-from)*(.123+.044*energy),
        y0:this.track.sample(from).position.y,y1:this.track.sample(to).position.y};
      this.events.push({kind:'launch',racer:r.id});
    }
    const {from,to,lift,y0,y1}=r.flight;
    if(next>=to){
      const width=this.track.sample(to).width;
      if(Math.abs(r.lane)>width*.5-1){
        this.recover(r,true);
        return;
      }
      r.flight=null;r.air=0;r.altitude=0;r.landing=1;
      if(Math.abs(r.lane)<=6)r.boost=Math.min(100,r.boost+35);
      this.events.push({kind:'land',racer:r.id});
      return;
    }
    // Evaluate the trajectory by distance so boost and braking still work
    // in flight. Gravity pulls the craft back onto the actual landing grade.
    const t=r.air=Math.max(.00001,(next-from)/(to-from));
    r.altitude=Math.max(0,y0+(y1-y0)*t+4*lift*t*(1-t)-this.track.sample(next).position.y);
  }
  ai(r:Racer):Controls {
    const f=this.track.sample(r.distance), future=this.track.sample(r.distance+r.speed*.77);
    const radius=Math.max(Math.abs(f.curvature),Math.abs(future.curvature));
    const corner=clamp((radius-.0024)/.004,0,1);
    const chargeSpeed=SUSTAINED+(OVERDRIVE-SUSTAINED)*clamp(r.boost/25,0,1);
    let target=r.maxSpeed*(chargeSpeed-corner*(chargeSpeed-.99));
    const spread=clamp((r.distance-140)/160,0,1);
    let lane=Math.sin(r.distance/(280+r.skill*50)+r.id*2)*(6+4*spread-r.skill) + (r.id%2?1:-1)*(1.4+1.2*spread);
    for(const other of this.racers) {
      if(other===r) continue;
      const gap=other.distance-r.distance;
      if(gap>0 && gap<65-r.aggression*15 && Math.abs(other.lane-lane)<4.8) {
        lane=other.lane+(r.id%2? -6:6);
        if(gap<14-r.aggression*4) target=Math.min(target,other.speed+2+r.aggression*3);
      }
    }
    GATES.forEach((u,i)=>{const gap=wrap(u*this.track.length-r.distance,this.track.length); if(gap<Math.max(188,r.speed*1.6)) lane=gateLane(this.time+gap/Math.max(35,r.speed),i)>0?-8:8;});
    if(r.flight) lane=(r.id%2?1:-1)*(2+r.id*1.5);
    r.targetLane=clamp(lane,-f.width/2+4,f.width/2-4);
    // Compensate centrifugal drift, then steer toward the chosen passing lane.
    const drift=!r.flight && radius>.0023 && r.speed>90;
    const centrifugal=r.flight?0:lateralLoad(r.speed,f.curvature,drift);
    const steer=clamp((r.targetLane-r.lane)*.23-r.lateralVelocity*.22-centrifugal/(drift?61:56),-1,1);
    return {throttle:1,brake:r.speed>target+12?.62:0,steer,drift,boost:r.speed<target+3};
  }
  step(dt:number, controls:Controls) {
    this.events=[];
    if(this.phase==='countdown'){this.countdown-=dt;if(this.countdown<=0)this.phase='racing';return;}
    if(this.phase!=='racing')return;
    this.time+=dt;
    const oldRank=ranking(this.racers).findIndex(r=>r.id===0);
    for(const r of this.racers) {
      r.previousDistance=r.distance;r.previousLane=r.lane;
      r.previousAltitude=r.altitude;r.landing=Math.max(0,r.landing-dt*2);
      if(r.finishedAt!==null)continue;
      r.collisionCooldown=Math.max(0,r.collisionCooldown-dt);
      if(r.recovery>0){r.recovery-=dt;continue;}
      const c=r.id===0?controls:this.ai(r), f=this.track.sample(r.distance);
      r.drifting=!r.flight && c.drift && r.speed>32 && (Math.abs(c.steer)>.12 || Math.abs(f.curvature)>.001);
      r.boosting=c.boost && c.throttle>0 && c.brake===0;
      // A drift feeds the reserve even while under full thrust.
      const rate=r.drifting?24:c.brake>0?50:r.boosting?-6:34;
      r.boost=clamp(r.boost+rate*dt,0,100);
      const cap=speedLimit(r);
      const thrust=r.boosting?264:125;
      const drive=r.collisionCooldown>.22?.35:1;
      const acceleration=c.throttle*(1-c.brake)*thrust*drive-c.brake*142-5.2-r.speed*(c.throttle?.34:.085);
      // Ease out of a boost instead of snapping immediately to cruising speed.
      if(r.speed>cap)r.speed=Math.max(cap,r.speed-(58+c.brake*183)*dt);
      else r.speed=clamp(r.speed+acceleration*dt,0,cap);
      if(r.flight)r.speed=Math.max(125,r.speed);
      const centrifugal=r.flight?0:lateralLoad(r.speed,f.curvature,r.drifting);
      r.lateralVelocity+=(c.steer*(r.flight?44:r.drifting?61:56)*(Math.min(r.speed/25,1)) + centrifugal -r.lateralVelocity*(r.flight?2.55:r.drifting?2.45:4.3))*dt;
      r.lane+=r.lateralVelocity*dt;
      r.slip+=(clamp(c.steer*(r.drifting?.37:.16)-r.lateralVelocity*.012,-.55,.55)-r.slip)*Math.min(1,dt*7);
      const edge=f.width/2-1.9;
      if(r.flight) {
        r.lane=clamp(r.lane,-32,32);
      } else if(f.u>.47 && f.u<.56) {
        // No wall here. Let steering accumulate across the one-metre shoulder
        // over multiple physics ticks before the craft leaves the bridge.
        if(Math.abs(r.lane)>edge+1) {this.recover(r);continue;}
      } else if(Math.abs(r.lane)>edge) {
        r.lane=clamp(r.lane,-edge,edge);r.lateralVelocity*=-.25;
        if(r.collisionCooldown===0){r.speed*=.72;r.impacts++;r.collisionCooldown=.7;this.events.push({kind:'collision',racer:r.id});}
      }
      const next=r.distance+r.speed*dt;
      this.fly(r,next);
      if(r.recovery>0)continue;
      GATES.forEach((u,i)=>{
        const obstacle=u*this.track.length+Math.floor(r.distance/this.track.length)*this.track.length;
        if(r.distance<obstacle && next>=obstacle && Math.abs(r.lane-gateLane(this.time,i))<5.2) {
          r.speed*=.38;r.impacts++;r.collisionCooldown=.8;this.events.push({kind:'gate',racer:r.id});
        }
      });
      const oldLaps=r.lapTimes.length;
      const fraction=r.speed>0?clamp(((r.nextCheckpoint*this.track.length/CHECKPOINTS)-r.distance)/(r.speed*dt),0,1):1;
      advanceProgress(r,next,this.track.length,this.time-dt+dt*fraction);
      if(r.lapTimes.length>oldLaps)this.events.push({kind:r.finishedAt!==null?'finish':'lap',racer:r.id});
    }
    for(let i=0;i<6;i++)for(let j=i+1;j<6;j++) {
      const a=this.racers[i],b=this.racers[j];
      const separation=Math.abs(a.distance-b.distance), gap=Math.min(separation%this.track.length,this.track.length-separation%this.track.length);
      if(a.recovery>0||b.recovery>0||a.finishedAt!==null||b.finishedAt!==null)continue;
      if(Math.abs(a.altitude-b.altitude)<3 && gap<6.5 && Math.abs(a.lane-b.lane)<4.5) {
        const side=a.lane>=b.lane?1:-1;a.lane+=side*dt*7;b.lane-=side*dt*7;
        if(a.collisionCooldown===0 && b.collisionCooldown===0) {
          const speed=(a.speed+b.speed)*.46;a.speed=speed;b.speed=speed;a.collisionCooldown=b.collisionCooldown=.65;
          a.impacts++;b.impacts++;this.events.push({kind:'collision',racer:a.id},{kind:'collision',racer:b.id});
        }
      }
    }
    const newRank=ranking(this.racers).findIndex(r=>r.id===0);
    if(newRank<oldRank && this.time-this.player.passedAt>4 && this.time>5 && this.player.collisionCooldown===0) {
      this.player.boost=clamp(this.player.boost+25,0,100);this.player.passedAt=this.time;this.events.push({kind:'pass',racer:0});
    }
    if(this.player.finishedAt!==null)this.phase='finished';
  }
}
export function formatTime(time:number) { const min=Math.floor(time/60);return `${String(min).padStart(2,'0')}:${(time%60).toFixed(2).padStart(5,'0')}`; }
