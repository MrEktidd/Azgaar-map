import type { Campaign } from "../rules";
import { Military } from "@/model/political/military-generator";
import { hostile,isLiving,land,cellAt } from "./campaign-pathfinding";
import type { MilitaryCampaign } from "./types";
export function military(c:Campaign):MilitaryCampaign{return c.military??={orders:[],occupations:[],goals:[],engaged:{}};}
export function regiment(state:number,id:number){return isLiving(state)?pack.states[state].military?.find(r=>r.i===id&&!r.n&&Military.getTroops(r.a)>0):undefined;}
export function reconcileMilitary(c:Campaign):void{
  const m=military(c);
  m.orders=m.orders.filter(o=>!!regiment(o.state,o.regiment)&&land(o.destination)&&(!o.targetState||hostile(c,o.state,o.targetState)));
  m.occupations=m.occupations.filter(o=>land(o.cell)&&pack.cells.state[o.cell]===o.owner&&hostile(c,o.occupier,o.owner));
  m.goals=m.goals.filter(g=>hostile(c,g.state,g.enemy));
  for(const key of Object.keys(m.engaged))if(m.engaged[key]<c.turn)delete m.engaged[key];
}
export function secureOccupations(c:Campaign):void{
  const m=military(c);
  m.occupations=m.occupations.filter(o=>pack.states[o.occupier]?.military?.some(r=>!r.n&&Military.getTroops(r.a)>0&&(()=>{const i=cellAt(r);return i!==undefined&&(i===o.cell||pack.cells.c[i].includes(o.cell));})()));
}
