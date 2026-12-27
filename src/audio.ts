import type { Racer } from './race';
export class AudioEngine {
  context:AudioContext|null=null;master:GainNode|null=null;engine:OscillatorNode|null=null;engine2:OscillatorNode|null=null;engineGain:GainNode|null=null;noiseGain:GainNode|null=null;noise:AudioBufferSourceNode|null=null;filter:BiquadFilterNode|null=null;
  volume=.45; muted=false; lastBeat=-1;
  private overdrive=false;
  // A filtered pressure transient, independent of the score and the race clock.
  private ignition(t:number){
    const c=this.context;
    if(!c||!this.master||!this.noise)return;
    const band=c.createBiquadFilter(),gain=c.createGain();
    band.type='bandpass';band.Q.value=1.1;
    band.frequency.setValueAtTime(180,t);
    band.frequency.exponentialRampToValueAtTime(1650,t+.1);
    band.frequency.exponentialRampToValueAtTime(340,t+.53);
    gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(.38,t+.055);
    gain.gain.exponentialRampToValueAtTime(.001,t+.55);
    const burst=c.createBufferSource();burst.buffer=this.noise.buffer;
    burst.connect(band).connect(gain).connect(this.master);
    burst.start(t);burst.stop(t+.6);
    burst.onended=()=>{burst.disconnect();band.disconnect();gain.disconnect();};
  }
  async start(){
    if(!this.context){
      const c=new AudioContext();this.context=c;this.master=c.createGain();this.master.connect(c.destination);
      this.engineGain=c.createGain();this.engineGain.gain.value=0;this.filter=c.createBiquadFilter();this.filter.type='lowpass';this.filter.frequency.value=500;this.engineGain.connect(this.filter);this.filter.connect(this.master);
      this.engine=c.createOscillator();this.engine.type='sawtooth';this.engine.connect(this.engineGain);this.engine.start();
      this.engine2=c.createOscillator();this.engine2.type='triangle';this.engine2.connect(this.engineGain);this.engine2.start();
      const buffer=c.createBuffer(1,c.sampleRate*2,c.sampleRate),a=buffer.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
      this.noise=c.createBufferSource();this.noise.buffer=buffer;this.noise.loop=true;const hp=c.createBiquadFilter();hp.type='highpass';hp.frequency.value=2500;this.noiseGain=c.createGain();this.noiseGain.gain.value=0;this.noise.connect(hp);hp.connect(this.noiseGain);this.noiseGain.connect(this.master);this.noise.start();
    }
    await this.context.resume();this.apply();
  }
  apply(){if(this.context&&this.master)this.master.gain.setTargetAtTime(this.muted?0:this.volume,this.context.currentTime,.05);}
  tone(hz:number,duration=.14,type:OscillatorType='sine',gain=.13){const c=this.context;if(!c||!this.master)return;const o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(hz,c.currentTime);g.gain.setValueAtTime(0,c.currentTime);g.gain.linearRampToValueAtTime(gain,c.currentTime+.008);g.gain.exponentialRampToValueAtTime(.0001,c.currentTime+duration);o.connect(g);g.connect(this.master);o.start();o.stop(c.currentTime+duration+.01);o.onended=()=>{o.disconnect();g.disconnect();};}
  update(r:Racer,active:boolean,time:number){const c=this.context;if(!c)return;const t=c.currentTime;
    if(active&&r.boosting&&!this.overdrive)this.ignition(t);
    this.overdrive=active&&r.boosting;
    this.engine?.frequency.setTargetAtTime(37+r.speed*.84+(r.boosting?32:0),t,.08);this.engine2?.frequency.setTargetAtTime(60+r.speed*1.3,t,.08);
    this.engineGain?.gain.setTargetAtTime(active?.025+r.speed*.00025:0,t,.08);this.filter?.frequency.setTargetAtTime(325+r.speed*8,t,.1);
    this.noiseGain?.gain.setTargetAtTime(active?(r.drifting?.065:r.boosting?.05:r.speed*.0002):0,t,.05);
    const beat=Math.floor(time*2.8);if(active&&beat!==this.lastBeat){this.lastBeat=beat;const notes=[55,55,65.406,55,82.407,73.416,65.406,49];this.tone(notes[Math.floor(beat/2)%8],.24,'triangle',.09);if(beat%2===0)this.tone(50,.1,'sine',.16);if(beat%4===2)this.tone(185,.07,'triangle',.035);}
  }
  dispose(){this.engine?.stop();this.engine2?.stop();this.noise?.stop();void this.context?.close();}
}
