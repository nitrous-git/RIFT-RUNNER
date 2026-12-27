import './style.css';
import * as T from 'three';
import { Track, SECTORS, clamp, wrap } from './track';
import { Race, ranking, formatTime, GATES } from './race';
import { World } from './world';
import { Input } from './input';
import { AudioEngine } from './audio';

interface Settings { volume:number; muted:boolean; motion:boolean; quality:'low'|'high' }
const app=document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML=`<div class="loading" id="loading">INITIALIZING THE SPINDLE…</div><canvas id="scene" aria-label="Three-dimensional anti-gravity race"></canvas>
<section class="screen menu" id="menu">
  <header class="topline"><div class="brand">RIFT<span class="slash">//</span>RUNNER</div><div class="build"><span class="status-dot"></span>FRACTURE CIRCUIT &nbsp; / &nbsp; V0.1</div></header>
  <div class="menu-content"><div class="eyebrow">THE RIFTLINE CIRCUIT</div><h1>CHASE THE<span>IMPOSSIBLE.</span></h1><div class="subtitle">RIFT // RUNNER</div><p class="description">Six pilots. One fractured world.<br>Find your line through the ruins of a gravity refinery. Make every overtake count.</p>
  <div class="race-info"><div><span>CIRCUIT 01</span>THE SPINDLE</div><div><span>FORMAT</span>2 LAPS · 6 PILOTS</div><div><span>YOUR CRAFT</span>VANTA-7</div></div>
  <div class="menu-actions"><button id="play" class="action primary play">ENTER THE CIRCUIT <b>↗</b></button></div><button class="small-link" data-action="controls">FLIGHT CONTROLS</button><span style="margin:0 14px;color:#587581">/</span><button class="small-link" data-action="settings">SETTINGS</button></div>
  <div class="world-caption"><div class="number">01</div><strong>THE SPINDLE</strong><p>ABANDONED GRAVITY REFINERY</p></div>
  <footer class="bottomline"><span>WASD PILOT &nbsp;·&nbsp; SPACE DRIFT &nbsp;·&nbsp; SHIFT BOOST</span><span>ORIGINAL ANTI-GRAVITY RACING &nbsp; // &nbsp; RIFTLINE</span></footer>
</section>
<section class="hud hidden" id="hud" aria-label="Race telemetry">
  <div class="hud-top"><div class="hud-left"><div><div class="hud-label">POSITION</div><div class="position"><span id="position">6</span><small> / 6</small></div></div><div><div class="hud-label">LAP</div><div class="lap"><span id="lap">1</span><small> / 2</small></div></div></div><div class="clock"><div class="hud-label">RACE TIME</div><strong id="timer">00:00.00</strong><br><button id="pause-button" class="pause-button" aria-label="Pause race">Ⅱ &nbsp; ESC</button></div></div>
  <div class="leaderboard" id="leaderboard"></div><div class="turn-guide" id="turn-guide">PREPARE FOR LAUNCH</div><div class="notice" id="notice" aria-live="polite"></div><div class="center-message" id="countdown"></div>
  <div class="hud-bottom"><div><div class="sector-no" id="sector-no">SECTOR 01 / 03</div><div class="sector" id="sector">IGNITION DOCKS</div><div class="route"><span id="route"></span></div><div class="guide">W ACCELERATE &nbsp; A / D STEER &nbsp; SPACE DRIFT &nbsp; SHIFT BOOST</div></div><div class="telemetry"><div class="speed"><span id="speed">000</span><small>KM/H</small></div><div class="boost-head"><span id="boost-label">BOOST / SHIFT</span><span id="boost-value">65%</span></div><div class="boost-meter"><span id="boost"></span></div></div></div>
  <div class="touch-controls"><div class="touch-cluster"><button data-key="KeyA" aria-label="Steer left">◀</button><button data-key="KeyD" aria-label="Steer right">▶</button><button data-key="Space">DRIFT</button></div><div class="touch-cluster"><button data-key="ShiftLeft">BOOST</button><button data-key="KeyS">BRAKE</button><button data-key="KeyW">THRUST</button></div></div>
</section>
<div class="impact" id="impact"></div>
<section class="screen modal hidden" id="pause"><div class="panel"><div class="eyebrow">FLIGHT SUSPENDED</div><h2>Take a breath.</h2><p>The circuit will wait. Your race clock is paused.</p><div class="stack"><button class="action primary" data-action="resume">RESUME RACE ↗</button><button class="action" data-action="restart">RESTART RACE</button><button class="action" data-action="settings">SETTINGS</button><button class="action" data-action="controls">FLIGHT CONTROLS</button><button class="action" data-action="quit">MAIN MENU</button></div></div></section>
<section class="screen modal hidden" id="settings"><div class="panel"><div class="eyebrow">FLIGHT SYSTEMS</div><h2>Make it yours.</h2><label class="settings-row"><span>Master volume<small>Engines, effects & original synth score</small></span><input id="volume" type="range" min="0" max="100" aria-label="Master volume"></label><label class="settings-row"><span>Mute sound</span><input type="checkbox" id="mute"></label><label class="settings-row"><span>Reduced motion<small>Less camera roll, shake & boost FOV</small></span><input type="checkbox" id="motion"></label><label class="settings-row"><span>Render quality<small>Lower resolution for lighter GPU load</small></span><select id="quality"><option value="high">High</option><option value="low">Low</option></select></label><div class="actions"><button class="action primary" data-action="back">BACK</button></div></div></section>
<section class="screen modal hidden" id="controls"><div class="panel"><div class="eyebrow">VANTA-7 / PILOT BRIEFING</div><h2>Own your line.</h2><div class="controls-grid"><span><b class="key">W</b> <b class="key">↑</b></span><span>Throttle — hold to accelerate</span><span><b class="key">S</b> <b class="key">↓</b></span><span>Brake — slow before tight turns</span><span><b class="key">A D</b> <b class="key">← →</b></span><span>Steer across the track</span><span><b class="key">SPACE</b></span><span>Drift + steer to charge boost</span><span><b class="key">SHIFT</b></span><span>Boost — spend charge for speed</span><span><b class="key">R</b></span><span>Recover to your last checkpoint</span><span><b class="key">ESC</b></span><span>Pause / resume</span></div><p>Countersteer into bends to resist outward drift. Pass either side of amber shutters. The Skybreak bridge has exposed edges: falling costs progress and boost. Clean overtakes recharge your boost.</p><div class="actions"><button class="action primary" data-action="back">GOT IT</button></div></div></section>
<section class="screen modal hidden" id="results"><div class="panel"><div class="eyebrow">CIRCUIT COMPLETE</div><h2 id="result-title">Across the fracture.</h2><div class="result-place" id="result-place"></div><div class="result-stats"><div><div class="stat-label">RACE TIME</div><strong id="result-time"></strong></div><div><div class="stat-label">BEST LAP</div><strong id="result-lap"></strong></div></div><table class="result-table" aria-label="Finishing standings"><tbody id="result-rows"></tbody></table><p id="result-note"></p><div class="actions"><button class="action primary" data-action="restart">RACE AGAIN ↗</button><button class="action" data-action="quit">MAIN MENU</button></div></div></section>`;
const element=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E;

class GameApp {
  track=new Track();race=new Race(this.track);world=new World(this.track);audio=new AudioEngine();input:Input;
  renderer:T.WebGLRenderer;camera=new T.PerspectiveCamera(67,innerWidth/innerHeight,.3,14000);
  settings:Settings={volume:.45,muted:false,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,quality:'high'};
  last=0;accumulator=0;animation=0;visualTime=0;hudClock=0;impact=0;noticeUntil=0;modal:string|null=null;lastPhase='';lastCount=4;cameraReady=false;gateWarning=false;
  readonly resize=()=>{this.renderer.setSize(innerWidth,innerHeight);this.camera.aspect=innerWidth/innerHeight;this.camera.updateProjectionMatrix();};
  readonly frame=(now:number)=>{const delta=Math.min((now-this.last)/1000||0,.1);this.last=now;
    const active=this.race.phase==='racing'||this.race.phase==='countdown';
    this.visualTime+=(this.race.phase==='paused'||this.modal?0:delta);
    this.accumulator+=delta;while(this.accumulator>=1/60){this.race.step(1/60,this.input.read());this.events();this.accumulator-=1/60;}
    if(this.race.phase!==this.lastPhase){this.syncScreens();this.lastPhase=this.race.phase;}
    this.world.update(this.race,this.race.phase==='paused'||this.modal?0:delta,this.visualTime,this.race.phase==='racing'?this.accumulator*60:1);
    this.updateCamera(delta);this.audio.update(this.race.player,active,this.race.time);
    this.impact=Math.max(0,this.impact-delta*2);element('impact').style.opacity=String(this.impact);
    this.hudClock+=delta;if(this.hudClock>.06){this.updateHUD();this.hudClock=0;}
    this.renderer.render(this.world.scene,this.camera);this.animation=requestAnimationFrame(this.frame);
  };
  constructor(){
    try{const saved=JSON.parse(localStorage.getItem('rift-settings')??'{}') as Partial<Settings>;if(typeof saved.volume==='number')this.settings.volume=clamp(saved.volume,0,1);if(typeof saved.muted==='boolean')this.settings.muted=saved.muted;if(typeof saved.motion==='boolean')this.settings.motion=saved.motion;if(saved.quality==='low'||saved.quality==='high')this.settings.quality=saved.quality;}catch{ /* Private browsing may disable persistence. */ }
    this.renderer=new T.WebGLRenderer({canvas:element<HTMLCanvasElement>('scene'),antialias:true,powerPreference:'high-performance'});
    this.renderer.outputColorSpace=T.SRGBColorSpace;this.renderer.toneMapping=T.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.1;
    this.input=new Input(key=>this.command(key));this.bindUI();this.applySettings();this.resize();window.addEventListener('resize',this.resize);
    element('loading').remove();this.syncScreens();this.animation=requestAnimationFrame(this.frame);
    if(import.meta.hot)import.meta.hot.dispose(()=>this.dispose());
  }
  bindUI(){
    element('play').addEventListener('click',()=>this.start());element('pause-button').addEventListener('click',()=>this.pause());
    document.querySelectorAll<HTMLButtonElement>('[data-action]').forEach(b=>b.addEventListener('click',()=>{
      switch(b.dataset.action){case'resume':this.resume();break;case'restart':this.start();break;case'quit':this.quit();break;case'back':this.closeModal();break;case'settings':case'controls':this.openModal(b.dataset.action);break;}
    }));
    element<HTMLInputElement>('volume').value=String(this.settings.volume*100);element<HTMLInputElement>('mute').checked=this.settings.muted;element<HTMLInputElement>('motion').checked=!this.settings.motion;element<HTMLSelectElement>('quality').value=this.settings.quality;
    for(const id of ['volume','mute','motion','quality'])element(id).addEventListener('input',()=>{this.settings={volume:Number(element<HTMLInputElement>('volume').value)/100,muted:element<HTMLInputElement>('mute').checked,motion:!element<HTMLInputElement>('motion').checked,quality:element<HTMLSelectElement>('quality').value as 'low'|'high'};this.applySettings();void this.audio.start().catch(()=>{});});
    document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach(b=>{b.addEventListener('pointerdown',e=>{e.preventDefault();b.setPointerCapture(e.pointerId);this.input.touch.add(b.dataset.key!);});for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,()=>this.input.touch.delete(b.dataset.key!));});
  }
  applySettings(){this.renderer.setPixelRatio(Math.min(devicePixelRatio,this.settings.quality==='high'?1.6:1));this.resize();this.audio.volume=this.settings.volume;this.audio.muted=this.settings.muted;this.audio.apply();try{localStorage.setItem('rift-settings',JSON.stringify(this.settings));}catch{/* Settings still work without storage. */}}
  start(){void this.audio.start().catch(()=>{});this.input.clear();this.race.reset();this.modal=null;this.lastCount=4;this.noticeUntil=0;this.impact=0;this.gateWarning=false;this.accumulator=0;this.cameraReady=false;this.audio.lastBeat=-1;this.syncScreens();(document.activeElement as HTMLElement)?.blur();}
  pause(){this.race.pause();this.input.clear();this.syncScreens();}
  resume(){this.race.resume();this.input.clear();this.syncScreens();void this.audio.start().catch(()=>{});}
  quit(){this.race.reset('menu');this.modal=null;this.input.clear();this.cameraReady=false;this.syncScreens();}
  command(key:string){
    if(key==='Blur'){this.pause();return;}
    if(key==='Escape'){if(this.modal)this.closeModal();else if(this.race.phase==='paused')this.resume();else this.pause();}
    if(key==='Enter'&&!this.modal){if(this.race.phase==='menu'||this.race.phase==='finished')this.start();else if(this.race.phase==='paused')this.resume();}
    if(key==='KeyR'&&this.race.phase==='racing'){this.race.recover(this.race.player);this.toast('RECOVERY / CHECKPOINT RESET',2);this.audio.tone(110,.3);}
  }
  openModal(id:string){this.modal=id;this.syncScreens();}
  closeModal(){this.modal=null;this.syncScreens();}
  syncScreens(){const p=this.race.phase;for(const id of ['menu','hud','pause','settings','controls','results'])element(id).classList.add('hidden');
    if(this.modal)element(this.modal).classList.remove('hidden');
    else if(p==='menu')element('menu').classList.remove('hidden');
    else if(p==='finished'){this.results();element('results').classList.remove('hidden');}
    else {element('hud').classList.remove('hidden');if(p==='paused')element('pause').classList.remove('hidden');}
    const scope=this.modal??(p==='paused'?'pause':p==='finished'?'results':p==='menu'?'menu':null);if(scope)element(scope).querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});
  }
  toast(text:string,duration=2){element('notice').textContent=text;this.noticeUntil=this.race.time+duration;}
  events(){for(const event of this.race.events){if(event.racer!==0)continue;switch(event.kind){case'collision':case'gate':this.impact=.8;this.audio.tone(72,.2,'sawtooth',.2);if(event.kind==='gate')this.toast('SHUTTER IMPACT / SPEED LOST',1.4);break;case'recover':this.toast('RECOVERY / CHECKPOINT RESET');break;case'lap':this.toast('FINAL LAP / MAKE IT COUNT',3);this.audio.tone(660,.3);break;case'pass':this.toast('CLEAN OVERTAKE / +9 BOOST',1.5);this.audio.tone(880,.12);break;case'finish':this.audio.tone(1046,.7,'triangle',.2);break;}}}
  updateCamera(dt:number){const p=this.race.player,f=this.track.sample(p.distance);const pos=this.track.point(p.distance,p.lane,1.5),desired=new T.Vector3(),look=new T.Vector3();
    if(this.race.phase==='menu') {const a=Math.sin(this.visualTime*.11)*.1;desired.copy(pos).addScaledVector(f.right,18+a*6).addScaledVector(f.up,7.5).addScaledVector(f.tangent,13);look.copy(pos).addScaledVector(f.right,-5).addScaledVector(f.up,2.1);this.camera.fov=52;}
    else {const extra=this.settings.motion?p.speed*.025:0;desired.copy(pos).addScaledVector(f.tangent,-18-extra).addScaledVector(f.up,7.2);look.copy(this.track.point(p.distance+28,p.lane*.55,2));
      const targetFov=67+(this.settings.motion?p.speed*.075+(p.boosting?5:0):0);this.camera.fov+=(targetFov-this.camera.fov)*Math.min(1,dt*5);
      if(this.settings.motion&&this.impact>0)desired.addScaledVector(f.right,Math.sin(this.visualTime*83)*this.impact*.45);
    }
    const damping=1-Math.exp(-dt*9);if(!this.cameraReady){this.camera.position.copy(desired);this.cameraReady=true;}else this.camera.position.lerp(desired,damping);
    const up=this.settings.motion?f.up:new T.Vector3(0,1,0);this.camera.up.lerp(up,Math.min(1,dt*4));this.camera.lookAt(look);this.camera.updateProjectionMatrix();
  }
  updateHUD(){const p=this.race.player,rank=ranking(this.race.racers),sector=this.track.sector(p.distance);element('position').textContent=String(rank.findIndex(r=>r.id===0)+1);element('lap').textContent=String(Math.min(2,p.lapTimes.length+1));element('timer').textContent=formatTime(this.race.time);element('speed').textContent=String(Math.round(p.speed*3.6)).padStart(3,'0');element('boost').style.width=`${p.boost}%`;element('boost-value').textContent=`${Math.floor(p.boost)}%`;element('boost-label').textContent=p.boosting?'BOOST ACTIVE':p.drifting?'DRIFT / CHARGING':'BOOST / SHIFT';element('hud').classList.toggle('boosting',p.boosting);
    element('sector').textContent=SECTORS[sector];element('sector-no').textContent=`SECTOR 0${sector+1} / 03`;element('route').style.width=`${wrap(p.distance,this.track.length)/this.track.length*100}%`;
    element('leaderboard').innerHTML=rank.map((r,i)=>`<div class="leader-row ${r.id===0?'you':''}"><b>${i+1}</b><span>${r.id===0?'VANTA-7':r.name}</span><i>${r.id===0?'YOU':r.finishedAt!==null?'FIN':`${Math.abs(r.distance-p.distance)<1?'':r.distance>p.distance?'+':'−'}${Math.round(Math.abs(r.distance-p.distance))}m`}</i></div>`).join('');
    const count=element('countdown');if(this.race.phase==='countdown'){const n=Math.max(1,Math.ceil(this.race.countdown));count.innerHTML=`${n}<small>HOLD W / READY TO LAUNCH</small>`;if(n!==this.lastCount){this.audio.tone(n===1?660:440,.13);this.lastCount=n;}}else if(this.race.time<1.2&&this.race.phase==='racing')count.innerHTML='GO<small>FIND YOUR LINE</small>';else count.textContent='';
    if(this.race.time>this.noticeUntil)element('notice').textContent='';
    let guidance='FULL THROTTLE';const future=this.track.sample(p.distance+p.speed*1.2+30);if(Math.abs(future.curvature)>.0015)guidance=future.curvature>0?'TURN RIGHT ››':'‹‹ TURN LEFT';if(Math.abs(future.curvature)>.004)guidance='TIGHT BEND / BRAKE';
    const gate=GATES.some(u=>wrap(u*this.track.length-p.distance,this.track.length)<155);if(gate)guidance='⚠ MOVING SHUTTER / PICK A SIDE';if(gate&&!this.gateWarning&&this.race.phase==='racing')this.audio.tone(330,.3,'triangle',.15);this.gateWarning=gate;if(future.u>.47&&future.u<.56)guidance='⚠ EXPOSED EDGE / HOLD YOUR LINE';if(p.recovery>0)guidance='REACQUIRING TRACK…';if(this.race.phase==='countdown')guidance='MAGNETIC DRIVE / ARMED';element('turn-guide').textContent=guidance;
  }
  results(){const p=this.race.player,rank=ranking(this.race.racers),place=rank.findIndex(r=>r.id===0)+1;const suffix=['ST','ND','RD','TH','TH','TH'][place-1];element('result-title').textContent=place===1?'The circuit is yours.':'Across the fracture.';element('result-place').innerHTML=`${String(place).padStart(2,'0')}<small> ${suffix} / 6</small>`;element('result-time').textContent=formatTime(p.finishedAt??this.race.time);element('result-lap').textContent=formatTime(Math.min(...p.lapTimes));element('result-rows').innerHTML=rank.map((r,i)=>`<tr class="${r.id===0?'you':''}"><td>${String(i+1).padStart(2,'0')}</td><td>${r.name}</td><td>${r.finishedAt!==null?formatTime(r.finishedAt):`${Math.round(2*this.track.length-r.distance)}m TO FINISH`}</td></tr>`).join('');element('result-note').textContent=`${p.impacts} impacts · Lap 1 ${formatTime(p.lapTimes[0])} · Lap 2 ${formatTime(p.lapTimes[1])}. Unfinished rivals are ranked by progress at your finish.`;}
  dispose(){cancelAnimationFrame(this.animation);window.removeEventListener('resize',this.resize);this.input.dispose();this.world.dispose();this.renderer.dispose();this.audio.dispose();}
}
try {new GameApp();}catch(error){console.error(error);app.innerHTML=`<div class="error"><h1>Flight systems unavailable</h1><p>This game needs WebGL 2 and hardware acceleration. Try a current desktop browser with graphics acceleration enabled.</p><p id="error-detail"></p><button onclick="location.reload()">Retry</button></div>`;element('error-detail').textContent=error instanceof Error?error.message:String(error);}
