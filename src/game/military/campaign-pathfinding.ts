import { Pack } from "@/model/graph/pack-generator";
import { Military,type Regiment } from "@/model/political/military-generator";
import { getKmInDistanceUnit } from "@/model/units";
import { pactActive } from "../diplomacy";
import type { Campaign } from "../rules";
import { cheapestPath,marchBudget } from "./military-rules";
export const cellAt=(r:Regiment)=>Pack.findCell(r.x,r.y);
export const baseAt=(r:Regiment)=>Pack.findCell(r.bx,r.by);
export const isLiving=(id:number)=>!!pack.states[id]?.i&&!pack.states[id].removed;
export const land=(i:number)=>i>=0&&i<pack.cells.i.length&&pack.cells.h[i]>=20;
export const hostile=(c:Campaign,a:number,b:number)=>a!==b&&isLiving(a)&&isLiving(b)&&pack.states[a].diplomacy?.[b]==="Enemy"&&!pactActive(c,a,b);
export function access(c:Campaign,id:number,i:number,enemy?:number,withdrawFrom?:number):boolean{
  if(!land(i))return false;
  const owner=pack.cells.state[i];return !owner||owner===id||owner===withdrawFrom&&pactActive(c,id,owner)||owner===enemy&&hostile(c,id,owner)||pack.states[id]?.diplomacy?.[owner]==="Ally"&&isLiving(owner);
}
export function edgeCost(a:number,b:number):number{
  const [x,y]=pack.cells.p[a],[u,v]=pack.cells.p[b],km=Math.hypot(x-u,y-v)*options.map.units.distance.scale*(getKmInDistanceUnit()||1);
  const road=!!pack.cells.routes?.[a]?.[b];
  const biome=pack.biomes?.[pack.cells.biome[b]]?.cost??10;
  const terrain=Math.max(1,Math.min(12,biome/10))*(1+Math.max(0,pack.cells.h[b]-50)/50);
  const river=pack.cells.r[a]!==pack.cells.r[b]&&pack.cells.r[b]&&!road?1.35:1;
  return Math.max(.01,km*(road?Math.max(.75,terrain*.45):terrain)*river);
}
export function route(c:Campaign,r:Regiment,to:number,enemy?:number,withdrawFrom?:number){
  const from=cellAt(r);return from===undefined||r.n?null:cheapestPath(from,to,i=>pack.cells.c[i],i=>access(c,r.state,i,enemy,withdrawFrom),edgeCost);
}
export function speed(r:Regiment):number{
  const speeds=options.map.military.units.filter(u=>u.type!=="naval"&&u.type!=="aviation"&&Military.getTroops(r.u[u.name])>0).map(u=>u.speed);
  return speeds.length?Math.max(.1,Math.min(...speeds)):0;
}
export function supply(c:Campaign,r:Regiment):{label:string;factor:number}{
  const from=cellAt(r);if(from===undefined)return {label:"Isolated",factor:.55};
  // Bounded network search to a friendly burg; no supply across enemy or neutral territory.
  const queue=[from],seen=new Set(queue);let end=0;
  for(let depth=0;depth<=8&&end<queue.length;depth++){
    const limit=queue.length;while(end<limit){const i=queue[end++],b=pack.burgs[pack.cells.burg[i]];
      if(b?.i&&!b.removed&&b.state===r.state)return {label:depth<=3?"Supplied":"Extended",factor:depth<=3?1:.8};
      for(const j of pack.cells.c[i])if(!seen.has(j)&&land(j)&&(pack.cells.state[j]===r.state||c.military?.occupations.some(o=>o.cell===j&&o.occupier===r.state))){seen.add(j);queue.push(j);}
    }
  }return {label:"Isolated",factor:.55};
}
export const budget=(c:Campaign,r:Regiment)=>marchBudget(speed(r),supply(c,r).factor);
