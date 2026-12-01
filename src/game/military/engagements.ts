import { Military,type Regiment } from "@/model/political/military-generator";
import { fightCampaignBattle,landForces } from "../campaign-battles";
import type { Campaign } from "../rules";
import { cellAt,hostile,supply,land } from "./campaign-pathfinding";
import { military } from "./state";
import { regimentKey,type WarLog } from "./types";
export function nearbyForces(c:Campaign,state:number,cell:number):Regiment[]{
  const s=pack.states[state];if(!s?.i||s.removed)return [];
  return landForces(s).filter(r=>{const i=cellAt(r);return i!==undefined&&(i===cell||pack.cells.c[cell].includes(i))&&military(c).engaged[regimentKey(state,r.i)]!==c.turn;});
}
export function enemiesAt(c:Campaign,state:number,cell:number):number[]{
  return pack.states.filter(s=>s?.i&&hostile(c,state,s.i)&&landForces(s).some(r=>cellAt(r)===cell)).map(s=>s.i);
}
export function engage(c:Campaign,reg:Regiment,enemy:number,cell:number,log:WarLog):boolean{
  if(!hostile(c,reg.state,enemy))return false;
  const m=military(c),key=regimentKey(reg.state,reg.i);
  if(m.engaged[key]===c.turn)return false;
  const a=nearbyForces(c,reg.state,cell),d=nearbyForces(c,enemy,cell);
  if(!a.some(r=>r.i===reg.i))return false;
  // A force already engaged this season cannot be bypassed by a second battle.
  const blocking=landForces(pack.states[enemy]).some(r=>{const i=cellAt(r);return i!==undefined&&(i===cell||pack.cells.c[cell].includes(i));});
  if(!d.length)return !blocking;
  const result=fightCampaignBattle(c,pack.states[reg.state],pack.states[enemy],cell,{attackers:a,defenders:d,supply:r=>supply(c,r).factor});
  for(const r of [...a,...d])m.engaged[regimentKey(r.state,r.i)]=c.turn;
  const losers=result.winner===reg.state?d:result.winner===enemy?a:[];
  for(const r of losers){
    if(!Military.getTroops(r.a))continue;
    const i=cellAt(r);if(i===undefined)continue;
    const next=pack.cells.c[i].find(j=>land(j)&&pack.cells.state[j]===r.state&&j!==cell&&!enemiesAt(c,r.state,j).length);
    if(next!==undefined)Military.move(r.state,r.i,...pack.cells.p[next]);
  }
  log(result.message,[reg.state,enemy]);return result.winner===reg.state&&Military.getTroops(reg.a)>0;
}
