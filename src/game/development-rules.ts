// The event grants two points to one cell. Preview and execution share this rule.
export const DEVELOPMENT_GAIN=2;
export function nextDevelopment(level:number):number{return Math.min(100,level+DEVELOPMENT_GAIN);}
export function nextEra<T extends {level:number}>(level:number,eras:readonly T[]):T|undefined{
  return eras.filter(e=>e.level>level).sort((a,b)=>a.level-b.level)[0];
}
export function crossedThreshold(level:number,next:number,threshold:number):boolean{return threshold>level&&threshold<=next;}
