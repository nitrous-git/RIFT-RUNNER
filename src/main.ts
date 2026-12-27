import './style.css';
import * as T from 'three';
import { Track, type CircuitId, clamp, wrap } from './track';
import { Race, ranking, formatTime, GATES } from './race';
import { World } from './world';
import { Input } from './input';
import { AudioEngine } from './audio';

import { loadPod } from './pod';
import { Optics } from './optics';

const vehicles=[
  {id:'mantis',name:'MANTIS 09',type:'VECTOR TURBINES'},
  {id:'kestrel',name:'KESTREL 07',type:'ION TURBINES'}
] as const;
type Vehicle=typeof vehicles[number];
const circuits = [
  {id:'spindle',name:'THE SPINDLE',region:'ORBITAL REFINERY'},
  {id:'desert',name:'SUNDER MESA',region:'RED SAND CANYONS'},
  {id:'industrial',name:'IRON TIDE',region:'THERMAL SHIPYARDS'}
] as const;
const tracks=circuits.map(c=>new Track(c.id));
const selected=new URLSearchParams(location.search).get('circuit');
const initial=tracks.find(t=>t.id===selected)??tracks[0];
function routeIcon(track:Track){
  const pts=track.frames.filter((_,i)=>i%12===0);
  const path=pts.map(f=>f.position.x.toFixed(0)+','+f.position.z.toFixed(0)).join(' ');
  return `<svg aria-hidden="true" viewBox="-1570 -1360 2940 2370"><polygon points="${path}" fill="none" stroke="currentColor" stroke-width="112" stroke-linejoin="round"/><circle cx="0" cy="0" r="180" fill="currentColor"/></svg>`;
}
interface Settings { volume:number; muted:boolean; motion:boolean; quality:'low'|'high' }
const app=document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML=`<div class="loading" id="loading">INITIALIZING FLIGHT SYSTEMS…</div><canvas id="scene" aria-label="Three-dimensional anti-gravity race"></canvas>
<section class="screen menu" id="menu">
  <header class="topline"><div class="brand"><i></i><i></i><i></i> RIFTLINE <span>/</span> RACING</div><div class="build">AG SERIES &nbsp;&nbsp; / &nbsp;&nbsp; OPEN CLASS</div></header>
  <div class="menu-content">
    <h1>RIFT<em>//</em><span>RUNNER</span></h1>
    <div class="eyebrow">SELECT CIRCUIT</div>
    <div class="circuits">${circuits.map(({id,name,region},i)=>`<button type="button" data-track="${id}" aria-pressed="${initial.id===id}"><b>0${i+1}</b>${routeIcon(tracks[i])}<span>${name}<small>${region}</small></span><i>${(tracks[i].length/1000).toFixed(2)} KM</i></button>`).join('')}</div>
    <div class="garage" aria-label="Select vehicle">${vehicles.map(v=>`<button type="button" data-vehicle="${v.id}"><i></i>${v.name}</button>`).join('')}</div>
    <div class="menu-actions"><button id="play" class="action primary play">START RACE <b>↗</b></button></div>
    <button class="small-link" data-action="controls">FLIGHT CONTROLS</button><span style="margin:0 14px;color:#587581">/</span><button class="small-link" data-action="settings">SETTINGS</button>
  </div>
  <div class="world-caption"><strong><span id="model-name"></span></strong><p id="model-type"></p></div>
  <footer class="bottomline"><span>2 LAPS &nbsp; / &nbsp; 6 PILOTS</span><span>WASD PILOT &nbsp;·&nbsp; SPACE DRIFT &nbsp;·&nbsp; SHIFT BOOST</span></footer>
</section>
<section class="hud hidden" id="hud" aria-label="Race telemetry">
  <div class="hud-top"><div class="hud-left"><div><div class="hud-label">POSITION</div><div class="position"><span id="position">6</span><small> / 6</small></div></div><div><div class="hud-label">LAP</div><div class="lap"><span id="lap">1</span><small> / 2</small></div></div></div><div class="clock"><div class="hud-label">RACE TIME</div><strong id="timer">00:00.00</strong><br><button id="pause-button" class="pause-button" aria-label="Pause race">Ⅱ &nbsp; ESC</button></div></div>
  <div class="leaderboard" id="leaderboard"></div><div class="turn-guide" id="turn-guide"><span id="instruction">PREPARE FOR LAUNCH</span><div class="landing-meter" id="landing-meter" aria-hidden="true"><i id="aim"></i></div></div><div class="notice" id="notice" aria-live="polite"></div><div class="center-message" id="countdown"></div>
  <div class="hud-bottom"><div><div class="sector-no" id="sector-no">SECTOR 01 / 03</div><div class="sector" id="sector">IGNITION DOCKS</div><div class="route"><span id="route"></span></div><div class="guide">W ACCELERATE &nbsp; A / D STEER &nbsp; SPACE DRIFT &nbsp; SHIFT BOOST</div></div><div class="telemetry"><div class="speed"><span id="speed">000</span><small>KM/H</small></div><div class="boost-head"><span id="boost-label">SURGE / SHIFT</span><span id="boost-value">100%</span></div><div class="boost-meter"><span id="boost"></span></div></div></div>
  <div class="touch-controls"><div class="touch-cluster"><button data-key="KeyA" aria-label="Steer left">◀</button><button data-key="KeyD" aria-label="Steer right">▶</button><button data-key="Space">DRIFT</button></div><div class="touch-cluster"><button data-key="ShiftLeft">BOOST</button><button data-key="KeyS">BRAKE</button><button data-key="KeyW">THRUST</button></div></div>
</section>
<div class="impact" id="impact"></div>
<section class="screen modal hidden" id="pause"><div class="panel"><div class="eyebrow">FLIGHT SUSPENDED</div><h2>Take a breath.</h2><p>The circuit will wait. Your race clock is paused.</p><div class="stack"><button class="action primary" data-action="resume">RESUME RACE ↗</button><button class="action" data-action="restart">RESTART RACE</button><button class="action" data-action="settings">SETTINGS</button><button class="action" data-action="controls">FLIGHT CONTROLS</button><button class="action" data-action="quit">MAIN MENU</button></div></div></section>
<section class="screen modal hidden" id="settings"><div class="panel"><div class="eyebrow">FLIGHT SYSTEMS</div><h2>Make it yours.</h2><label class="settings-row"><span>Master volume<small>Engines, effects & original synth score</small></span><input id="volume" type="range" min="0" max="100" aria-label="Master volume"></label><label class="settings-row"><span>Mute sound</span><input type="checkbox" id="mute"></label><label class="settings-row"><span>Reduced motion<small>Less camera roll, shake & boost FOV</small></span><input type="checkbox" id="motion"></label><label class="settings-row"><span>Render quality<small>High enables soft shadows, HDR and bloom</small></span><select id="quality"><option value="high">High</option><option value="low">Low</option></select></label><div class="actions"><button class="action primary" data-action="back">BACK</button></div></div></section>
<section class="screen modal hidden" id="controls"><div class="panel"><div class="eyebrow">PILOT BRIEFING</div><h2>Own your line.</h2><div class="controls-grid"><span><b class="key">W</b> <b class="key">↑</b></span><span>Throttle — hold to accelerate</span><span><b class="key">S</b> <b class="key">↓</b></span><span>Brake — slow before tight turns</span><span><b class="key">A D</b> <b class="key">← →</b></span><span>Steer across the track</span><span><b class="key">SPACE</b></span><span>Drift + steer to recharge surge</span><span><b class="key">SHIFT</b></span><span>Hold for unlimited boost</span><span><b class="key">R</b></span><span>Recover to your last checkpoint</span><span><b class="key">ESC</b></span><span>Pause / resume</span></div><p>Countersteer into bends to resist outward drift. Pass either side of amber shutters. Hold Shift with throttle to sustain 778 km/h. Surge adds up to 130 km/h. Drift, pass cleanly or release boost to refill. Ramps launch automatically. Steer in the air and land on the center stripe for +35 surge. Stay centered on the exposed bridge.</p><div class="actions"><button class="action primary" data-action="back">GOT IT</button></div></div></section>
<section class="screen modal hidden" id="results"><div class="panel"><div class="eyebrow">CIRCUIT COMPLETE</div><h2 id="result-title">Across the fracture.</h2><div class="result-place" id="result-place"></div><div class="result-stats"><div><div class="stat-label">RACE TIME</div><strong id="result-time"></strong></div><div><div class="stat-label">BEST LAP</div><strong id="result-lap"></strong></div></div><table class="result-table" aria-label="Finishing standings"><tbody id="result-rows"></tbody></table><p id="result-note"></p><div class="actions"><button class="action primary" data-action="restart">RACE AGAIN ↗</button><button class="action" data-action="quit">MAIN MENU</button></div></div></section>`;
const element=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E;

class GameApp {
  track=initial;race:Race;world:World;optics:Optics;
  vehicle:Vehicle;pod:T.Group;
  surge=0;launch=0;previousSpeed=0;cameraOffset=new T.Vector3();
  audio=new AudioEngine();input:Input;
  renderer:T.WebGLRenderer;camera=new T.PerspectiveCamera(67,innerWidth/innerHeight,.3,14000);
  settings:Settings={volume:.45,muted:false,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,quality:'high'};
  last=0;accumulator=0;animation=0;visualTime=0;hudClock=0;impact=0;noticeUntil=0;modal:string|null=null;lastPhase='';lastCount=4;cameraReady=false;gateWarning=false;
  readonly resize=()=>{this.optics.resize();this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();};
  readonly frame=(now:number)=>{const delta=Math.min((now-this.last)/1000||0,.1);this.last=now;
    const active=this.race.phase==='racing'||this.race.phase==='countdown';
    this.visualTime+=(this.race.phase==='paused'||this.modal?0:delta);
    this.accumulator+=delta;while(this.accumulator>=1/60){this.race.step(1/60,this.input.read());this.events();this.accumulator-=1/60;}
    if(this.race.phase!==this.lastPhase){this.syncScreens();this.lastPhase=this.race.phase;}
    this.world.update(this.race,this.race.phase==='paused'||this.modal?0:delta,this.visualTime,this.race.phase==='racing'?this.accumulator*60:1);
    this.updateCamera(delta);this.audio.update(this.race.player,active,this.race.time);
    this.impact=Math.max(0,this.impact-delta*2);element('impact').style.opacity=String(this.impact);
    this.hudClock+=delta;if(this.hudClock>.06){this.updateHUD();this.hudClock=0;}
    const rush=this.settings.motion&&this.race.phase==='racing'
      ?clamp((this.race.player.speed-62)/250+this.surge*.44+this.launch*.18,0,1.1):0;
    this.optics.render(this.world.scene,this.camera,delta,rush,this.world.crafts[0].group,this.visualTime,this.world.sky.direction);this.animation=requestAnimationFrame(this.frame);
  };
  constructor(readonly fleet:T.Group[]){
    if(!fleet.length)throw new Error('Unable to load the vehicle models.');
    const requested=new URLSearchParams(location.search).get('craft');
    this.pod=fleet.find(v=>v.name===requested)??fleet[0];
    this.vehicle=vehicles.find(v=>v.id===this.pod.name)!;
    this.race=new Race(this.track,this.vehicle.name);
    this.world=new World(this.track,this.pod,fleet);
    this.updateGarage();
    try{const saved=JSON.parse(localStorage.getItem('rift-settings')??'{}') as Partial<Settings>;if(typeof saved.volume==='number')this.settings.volume=clamp(saved.volume,0,1);if(typeof saved.muted==='boolean')this.settings.muted=saved.muted;if(typeof saved.motion==='boolean')this.settings.motion=saved.motion;if(saved.quality==='low'||saved.quality==='high')this.settings.quality=saved.quality;}catch{ /* Private browsing may disable persistence. */ }
    this.renderer=new T.WebGLRenderer({canvas:element<HTMLCanvasElement>('scene'),antialias:true,powerPreference:'high-performance'});
    this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.03;
    this.optics=new Optics(this.renderer);
    this.world.sky.bake(this.renderer);
    this.input=new Input(key=>this.command(key));this.bindUI();this.applySettings();this.resize();window.addEventListener('resize',this.resize);
    element('loading').remove();this.syncScreens();this.animation=requestAnimationFrame(this.frame);
    if(import.meta.hot)import.meta.hot.dispose(()=>this.dispose());
  }
  choose(id:CircuitId){
    if(id===this.track.id||this.race.phase!=='menu')return;
    const track=tracks.find(t=>t.id===id)!;
    const next=new World(track,this.pod,this.fleet);
    this.world.dispose();
    this.world=next;this.track=track;this.race=new Race(track,this.vehicle.name);
    this.world.motion=this.settings.motion;this.world.sky.bake(this.renderer);
    this.cameraReady=false;this.accumulator=0;
    document.querySelectorAll<HTMLButtonElement>('[data-track]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.track===id)));
    const url=new URL(location.href);url.searchParams.set('circuit',id);history.replaceState(null,'',url);
  }
  updateGarage(){
    document.querySelectorAll<HTMLButtonElement>('[data-vehicle]').forEach(b=>{
      b.disabled=!this.fleet.some(m=>m.name===b.dataset.vehicle);
      b.setAttribute('aria-pressed',String(this.vehicle.id===b.dataset.vehicle));
    });
    element('model-name').textContent=this.vehicle.name;
    element('model-type').textContent=this.vehicle.type+'   /   AG POD';
  }
  selectPod(id:string){
    const model=this.fleet.find(v=>v.name===id);
    if(!model||this.pod===model||this.race.phase!=='menu')return;
    this.pod=this.world.model=model;
    this.vehicle=vehicles.find(v=>v.id===id)!;
    this.race=new Race(this.track,this.vehicle.name);
    this.world.crafts[0]?.fit(model,this.race.player);
    this.updateGarage();
    const url=new URL(location.href);url.searchParams.set('craft',id);history.replaceState(null,'',url);
  }
  bindUI(){
    document.querySelectorAll<HTMLButtonElement>('[data-vehicle]').forEach(b=>b.addEventListener('click',()=>{
      this.selectPod(b.dataset.vehicle!);
      element('play').focus({preventScroll:true});
    }));
    document.querySelectorAll<HTMLButtonElement>('[data-track]').forEach(b=>b.addEventListener('click',()=>{this.choose(b.dataset.track as CircuitId);element('play').focus({preventScroll:true});}));
    element('play').addEventListener('click',()=>this.start());element('pause-button').addEventListener('click',()=>this.pause());
    document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(b=>b.addEventListener('click',()=>{
      switch(b.dataset.action){case'resume':this.resume();break;case'restart':this.start();break;case'quit':this.quit();break;case'back':this.closeModal();break;case'settings':case'controls':this.openModal(b.dataset.action);break;}
    }));
    element<HTMLInputElement>('volume').value=String(this.settings.volume*100);element<HTMLInputElement>('mute').checked=this.settings.muted;element<HTMLInputElement>('motion').checked=!this.settings.motion;element<HTMLSelectElement>('quality').value=this.settings.quality;
    for(const id of ['volume','mute','motion','quality'])element(id).addEventListener('input',()=>{this.settings={volume:Number(element<HTMLInputElement>('volume').value)/100,muted:element<HTMLInputElement>('mute').checked,motion:!element<HTMLInputElement>('motion').checked,quality:element<HTMLSelectElement>('quality').value as 'low'|'high'};this.applySettings();void this.audio.start().catch(()=>{});});
    document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(b=>{b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);this.input.touch.add(b.dataset.key!);});for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>this.input.touch.delete(b.dataset.key!));});
  }
  applySettings(){this.world.motion=this.settings.motion;this.optics.configure(this.settings.quality==='high');this.audio.volume=this.settings.volume;this.audio.muted=this.settings.muted;this.audio.apply();try{localStorage.setItem('rift-settings',JSON.stringify(this.settings));}catch{/* Settings still work without storage. */}}
  start(){void this.audio.start().catch(()=>{});this.input.clear();this.race.reset();this.modal=null;this.lastCount=4;this.noticeUntil=0;this.impact=0;this.gateWarning=false;this.accumulator=0;this.cameraReady=false;this.surge=this.launch=this.previousSpeed=0;this.audio.lastBeat=-1;this.syncScreens();(document.activeElement as HTMLElement)?.blur();}
  pause(){this.race.pause();this.input.clear();this.syncScreens();}
  resume(){this.race.resume();this.input.clear();this.syncScreens();void this.audio.start().catch(()=>{});}
  quit(){this.surge=0;this.impact=0;this.race.reset('menu');this.modal=null;this.input.clear();this.cameraReady=false;this.syncScreens();}
  command(key:string){
    if(key==='Blur'){this.pause();return;}
    if(key==='Escape'){if(this.modal)this.closeModal();else if(this.race.phase==='paused')this.resume();else this.pause();}
    if(this.race.phase==='menu'&&!this.modal&&(key==='ArrowLeft'||key==='ArrowRight'||key==='ArrowUp'||key==='ArrowDown')){
      this.choose(tracks[wrap(tracks.indexOf(this.track)+(['ArrowLeft','ArrowUp'].includes(key)?-1:1),tracks.length)].id);
      element('play').focus({preventScroll:true});
    }
    if(key==='Enter'&&!this.modal&&!(document.activeElement instanceof HTMLButtonElement)){if(this.race.phase==='menu'||this.race.phase==='finished')this.start();else if(this.race.phase==='paused')this.resume();}
    if(key==='KeyR'&&this.race.phase==='racing'){this.race.recover(this.race.player);this.toast('RECOVERY / CHECKPOINT RESET',2);this.audio.tone(110,.3);}
  }
  openModal(id:string){this.modal=id;this.syncScreens();}
  closeModal(){this.modal=null;this.syncScreens();}
  syncScreens(){const p=this.race.phase;for(const id of ['menu','hud','pause','settings','controls','results'])element(id).classList.add('hidden');
    if(this.modal)element(this.modal).classList.remove('hidden');
    else if(p==='menu')element('menu').classList.remove('hidden');
    else if(p==='finished'){this.results();element('results').classList.remove('hidden');}
    else {element('hud').classList.remove('hidden');if(p==='paused')element('pause').classList.remove('hidden');}
    const scope=this.modal??(p==='paused'?'pause':p==='finished'?'results':p==='menu'?'menu':null);if(scope)(scope==='menu'?element('play'):element(scope).querySelector<HTMLButtonElement>('button'))?.focus({preventScroll:true});
  }
  toast(text:string,duration=2){element('notice').textContent=text;this.noticeUntil=this.race.time+duration;}
  events(){for(const event of this.race.events){if(event.racer!==0)continue;switch(event.kind){case'launch':this.audio.tone(166,.28,'triangle',.12);this.noticeUntil=0;break;
    case'land':{
      const p=this.race.player;
      this.toast(Math.abs(p.lane)<=6?'PRECISION LANDING  /  +35 SURGE':'TOUCHDOWN',1.1);
      this.audio.tone(58,.24,'sine',.34);
      if(Math.abs(p.lane)<=6)this.audio.tone(620,.15,'triangle',.08);
      break;
    }
    case'miss':this.toast('MISSED LANDING  /  RECOVERY',1.3);break;
    case'collision':case'gate':this.impact=.8;this.audio.tone(72,.2,'sawtooth',.2);if(event.kind==='gate')this.toast('SHUTTER IMPACT / SPEED LOST',1.4);break;case'recover':this.toast('RECOVERY / CHECKPOINT RESET');break;case'lap':this.toast('FINAL LAP / MAKE IT COUNT',3);this.audio.tone(660,.3);break;case'pass':this.toast('CLEAN OVERTAKE / +25 SURGE',1.5);this.audio.tone(880,.12);break;case'finish':this.audio.tone(1046,.7,'triangle',.2);break;}}}
  updateCamera(dt:number){
    const p=this.race.player, f=this.track.sample(p.distance);
    const origin=this.world.crafts[0].group.position, motion=this.settings.motion;
    const menu=this.race.phase==='menu';
    const aspect=this.camera.aspect;
    const desired=new T.Vector3(),look=new T.Vector3();
    const acceleration=(p.speed-this.previousSpeed)/Math.max(1/120,dt);
    this.previousSpeed=p.speed;
    this.launch=T.MathUtils.damp(this.launch,motion?clamp(acceleration*.006,0,1):0,8,dt);
    this.surge=T.MathUtils.damp(this.surge,motion&&p.boosting&&!menu?1:0,8,dt);
    if(menu){
      const a=motion?Math.sin(this.visualTime*.17)*.12:0;
      const compact=aspect<=1||innerWidth<=700;
      const distance=15.5;
      desired.copy(f.right).multiplyScalar(-Math.cos(.69+a)*distance).addScaledVector(f.up,4.1+a).addScaledVector(f.tangent,-Math.sin(.69+a)*distance);
      look.copy(origin).addScaledVector(f.tangent,1.1);
      const right=new T.Vector3().crossVectors(desired,f.up).normalize();
      if(compact){
        const framing=Math.max(.8,1.09/aspect);
        look.addScaledVector(f.up,-3.7*framing);
        this.camera.fov=T.MathUtils.radToDeg(2*Math.atan(.404*framing));
      }else{
        look.addScaledVector(right,3.6);
        this.camera.fov=T.MathUtils.radToDeg(2*Math.atan(.404*Math.max(.84,1.78/aspect)));
      }
    }else{
      // Smooth the local chase offset only. Damping the world position causes speed-dependent lag.
      const extra=motion?p.speed*.0015+this.launch*.74:0;
      const portrait=Math.max(0,1.12/aspect-1);
      desired.copy(f.tangent).multiplyScalar(-11.5-extra-portrait*6).addScaledVector(f.up,5.86+portrait*2-this.launch*.3);
      desired.addScaledVector(f.right,motion?-p.lateralVelocity*.047:0);
      look.copy(this.track.point(p.distance+22,p.lane*.8,2.42));
      const arc=Math.sin(p.air*Math.PI);
      if(p.flight || p.landing>0){
        // Follow the ship's height, keeping the far lip and the horizon visible.
        const glide=p.flight?T.MathUtils.smoothstep(p.air,0,.36):p.landing*p.landing;
        const slope=p.flight?T.MathUtils.lerp((p.flight.y1-p.flight.y0)/(p.flight.to-p.flight.from),
          f.tangent.y,T.MathUtils.smoothstep(p.air,.66,1)):f.tangent.y;
        const viewSlope=slope-.24;
        // Open a sightline past the engines on the ascent. Settle back on
        // the driving line well before the landing strip.
        if(motion && p.flight){
          const offset=Math.sin(Math.PI*Math.min(1,p.air/.86));
          desired.addScaledVector(f.right,p.flight.side*offset*offset*5.7);
        }
        const lift=motion?arc*3.1:arc*1.25;
        desired.y+=lift+3.1*glide;
        desired.addScaledVector(f.tangent,-arc*(motion?3.8:1.5));
        look.y=T.MathUtils.lerp(look.y+p.altitude,origin.y+22*viewSlope+1,glide);
        if(motion)desired.y-=Math.sin(p.landing*Math.PI)*p.landing*.92;
      }
      const fov=60+(motion?p.speed*.036+this.surge*4.2+this.launch*3+arc*4+(p.drifting?2:0):0);
      this.camera.fov=this.cameraReady?T.MathUtils.damp(this.camera.fov,fov,6,dt):fov;
    }
    if(!this.cameraReady)this.cameraOffset.copy(desired);
    else this.cameraOffset.lerp(desired,1-Math.exp(-dt*15));
    this.camera.position.copy(origin).add(this.cameraOffset);
    if(motion&&this.impact>0)this.camera.position.addScaledVector(f.right,Math.sin(this.visualTime*83)*this.impact*.23);
    const up=new T.Vector3(0,1,0).lerp(f.up,menu?.83:motion?.72:.45).normalize();
    if(this.cameraReady)this.camera.up.lerp(up,1-Math.exp(-dt*7));else this.camera.up.copy(up);
    this.cameraReady=true;this.camera.lookAt(look);this.camera.updateProjectionMatrix();
  }
  updateHUD(){const p=this.race.player,rank=ranking(this.race.racers),sector=this.track.sector(p.distance);element('position').textContent=String(rank.findIndex(r=>r.id===0)+1);element('lap').textContent=String(Math.min(2,p.lapTimes.length+1));element('timer').textContent=formatTime(this.race.time);element('speed').textContent=String(Math.round(p.speed*3.6)).padStart(3,'0');element('boost').style.width=`${p.boost}%`;element('boost-value').textContent=`${Math.floor(p.boost)}%`;element('boost-label').textContent=p.drifting?'DRIFT / RECHARGE':p.boosting?(p.boost>.01?'BOOST + SURGE':'BOOST / UNLIMITED'):'SURGE / SHIFT';element('hud').classList.toggle('boosting',p.boosting);
    element('sector').textContent=this.track.sectors[sector];element('sector-no').textContent=`SECTOR 0${sector+1} / 03`;element('route').style.width=`${wrap(p.distance,this.track.length)/this.track.length*100}%`;
    element('leaderboard').innerHTML=rank.map((r,i)=>`<div class="leader-row ${r.id===0?'you':''}"><b>${i+1}</b><span>${r.id===0?this.vehicle.name:r.name}</span><i>${r.id===0?'YOU':r.finishedAt!==null?'FIN':`${Math.abs(r.distance-p.distance)<1?'':r.distance>p.distance?'+':'−'}${Math.round(Math.abs(r.distance-p.distance))}m`}</i></div>`).join('');
    const count=element('countdown');if(this.race.phase==='countdown'){const n=Math.max(1,Math.ceil(this.race.countdown));count.innerHTML=`${n}<small>HOLD W / READY TO LAUNCH</small>`;if(n!==this.lastCount){this.audio.tone(n===1?660:440,.13);this.lastCount=n;}}else if(this.race.time<1.2&&this.race.phase==='racing')count.innerHTML='GO<small>FIND YOUR LINE</small>';else count.textContent='';
    if(this.race.time>this.noticeUntil)element('notice').textContent='';
    let guidance='FULL THROTTLE';const future=this.track.sample(p.distance+p.speed*.91+24);if(Math.abs(future.curvature)>.0015)guidance=future.curvature<0?'TURN RIGHT ››':'‹‹ TURN LEFT';if(Math.abs(future.curvature)>.004)guidance='TIGHT BEND / BRAKE';
    const gate=GATES.some(u=>wrap(u*this.track.length-p.distance,this.track.length)<Math.max(155,p.speed*1.62));if(gate)guidance='⚠ MOVING SHUTTER / PICK A SIDE';if(gate&&!this.gateWarning&&this.race.phase==='racing')this.audio.tone(330,.3,'triangle',.15);this.gateWarning=gate;if(future.u>.47&&future.u<.56)guidance='⚠ EXPOSED EDGE / HOLD YOUR LINE';const local=wrap(p.distance,this.track.length);
    const ramp=this.track.jumps.find(j=>local<=j.start && j.start-local<Math.max(220,p.speed*1.48));
    if(ramp)guidance='JUMP IN '+Math.ceil(ramp.start-local)+' M  /  BOOST';
    if(p.flight){
      const distance=Math.floor(p.distance-p.flight.from);
      // Estimate the touchdown lane on release, including lateral momentum.
      const remaining=(p.flight.to-p.distance)/Math.max(125,p.speed);
      const lane=p.lane+p.lateralVelocity*(1-Math.exp(-2.55*remaining))/2.55;
      const warning=Math.abs(lane)>18;
      element('aim').style.left=clamp(50-lane*50/23,0,100)+'%';
      element('landing-meter').classList.toggle('off-line',warning);
      guidance=warning?(lane>0?'AIR  /  STEER RIGHT >>':'<< STEER LEFT  /  AIR'):'AIRBORNE   /   '+distance+' M';
    }
    element('turn-guide').classList.toggle('airborne',!!p.flight);
    element('turn-guide').classList.toggle('jump',!!(p.flight||ramp)&&p.recovery<=0);
    if(p.recovery>0)guidance='REACQUIRING TRACK…';if(this.race.phase==='countdown')guidance='MAGNETIC DRIVE / ARMED';element('instruction').textContent=guidance;
  }
  results(){const p=this.race.player,rank=ranking(this.race.racers),place=rank.findIndex(r=>r.id===0)+1;const suffix=['ST','ND','RD','TH','TH','TH'][place-1];element('result-title').textContent=place===1?'The circuit is yours.':'Across the fracture.';element('result-place').innerHTML=`${String(place).padStart(2,'0')}<small> ${suffix} / 6</small>`;element('result-time').textContent=formatTime(p.finishedAt??this.race.time);element('result-lap').textContent=formatTime(Math.min(...p.lapTimes));element('result-rows').innerHTML=rank.map((r,i)=>`<tr class="${r.id===0?'you':''}"><td>${String(i+1).padStart(2,'0')}</td><td>${r.name}</td><td>${r.finishedAt!==null?formatTime(r.finishedAt):`${Math.round(2*this.track.length-r.distance)}m TO FINISH`}</td></tr>`).join('');element('result-note').textContent=`${p.impacts} impacts · Lap 1 ${formatTime(p.lapTimes[0])} · Lap 2 ${formatTime(p.lapTimes[1])}. Unfinished rivals are ranked by progress at your finish.`;}
  dispose(){cancelAnimationFrame(this.animation);window.removeEventListener('resize',this.resize);this.input.dispose();this.world.dispose();this.optics.dispose();this.renderer.dispose();this.audio.dispose();}
}
Promise.all(vehicles.map(v=>loadPod(v.id).catch(error=>{console.warn(v.name,error);return null;})))
  .then(models=>new GameApp(models.filter((v):v is T.Group=>v!==null))).catch(error=>{console.error(error);app.innerHTML=`<div class="error"><h1>Flight systems unavailable</h1><p>This game needs WebGL 2 and hardware acceleration. Try a current desktop browser with graphics acceleration enabled.</p><p id="error-detail"></p><button onclick="location.reload()">Retry</button></div>`;element('error-detail').textContent=error instanceof Error?error.message:String(error);});
