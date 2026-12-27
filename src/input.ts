import type { Controls } from './race';
export class Input {
  keys=new Set<string>();touch=new Set<string>();
  readonly onDown=(e:KeyboardEvent)=>{if(['INPUT','SELECT','TEXTAREA'].includes((e.target as HTMLElement)?.tagName))return;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();this.keys.add(e.code);if(!e.repeat)this.command(e.code);};
  readonly onUp=(e:KeyboardEvent)=>this.keys.delete(e.code);
  readonly onBlur=()=>{this.clear();this.command('Blur');};
  readonly onVisibility=()=>{if(document.hidden)this.onBlur();};
  constructor(readonly command:(key:string)=>void){window.addEventListener('keydown',this.onDown);window.addEventListener('keyup',this.onUp);window.addEventListener('blur',this.onBlur);document.addEventListener('visibilitychange',this.onVisibility);}
  read():Controls{const has=(...keys:string[])=>keys.some(k=>this.keys.has(k)||this.touch.has(k));return{throttle:has('KeyW','ArrowUp')?1:0,brake:has('KeyS','ArrowDown')?1:0,steer:(has('KeyA','ArrowLeft')?1:0)-(has('KeyD','ArrowRight')?1:0),drift:has('Space'),boost:has('ShiftLeft','ShiftRight')};}
  clear(){this.keys.clear();this.touch.clear();}
  dispose(){window.removeEventListener('keydown',this.onDown);window.removeEventListener('keyup',this.onUp);window.removeEventListener('blur',this.onBlur);document.removeEventListener('visibilitychange',this.onVisibility);}
}
