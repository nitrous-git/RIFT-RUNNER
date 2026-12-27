import type { Racer } from './race';
export class AudioEngine {
  context:AudioContext|null=null;master:GainNode|null=null;engine:OscillatorNode|null=null;engine2:OscillatorNode|null=null;engineGain:GainNode|null=null;noiseGain:GainNode|null=null;noise:AudioBufferSourceNode|null=null;filter:BiquadFilterNode|null=null;
  volume=.45; muted=false; lastBeat=-1;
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
    this.engine?.frequency.setTargetAtTime(40+r.speed*1.25+(r.boosting?70:0),t,.08);this.engine2?.frequency.setTargetAtTime(62+r.speed*1.89,t,.08);
    this.engineGain?.gain.setTargetAtTime(active?.025+r.speed*.00035:0,t,.08);this.filter?.frequency.setTargetAtTime(350+r.speed*11,t,.1);
    this.noiseGain?.gain.setTargetAtTime(active?(r.drifting?.065:r.boosting?.05:r.speed*.0002):0,t,.05);
    const beat=Math.floor(time*2.8);if(active&&beat!==this.lastBeat){this.lastBeat=beat;const notes=[55,55,65.406,55,82.407,73.416,65.406,49];this.tone(notes[Math.floor(beat/2)%8],.24,'triangle',.09);if(beat%2===0)this.tone(50,.1,'sine',.16);if(beat%4===2)this.tone(185,.07,'triangle',.035);}
  }
  dispose(){this.engine?.stop();this.engine2?.stop();this.noise?.stop();void this.context?.close();}
}
