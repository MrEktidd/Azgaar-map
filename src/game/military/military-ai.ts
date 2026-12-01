import { Military } from "@/model/political/military-generator";
import { nation,random,type Campaign } from "../rules";
import { hostile } from "./campaign-pathfinding";
import { military } from "./state";
import { queueOffensive } from "./army-orders";
import { concludePeace,peaceInfo } from "./occupation";
import type { WarLog } from "./types";
export function militaryAI(c:Campaign,id:number,log:WarLog):boolean{
  const s=pack.states[id];if(!s?.i||s.removed||nation(c,id).ap<1)return false;
  const enemies=(s.neighbors??[]).filter(j=>hostile(c,id,j));
  if(!enemies.length)return false;
  for(const enemy of enemies){
    const info=peaceInfo(c,id,enemy);
    if(info.score>=24&&info.cells.length&&random(c)<.25){try{log(concludePeace(c,id,enemy,true,0),[id,enemy]);return true;}catch{/* continue */}}
    if(info.score<=-20||Military.getPower(id)<Military.getPower(enemy)*.4)continue;
    if(military(c).orders.some(o=>o.state===id&&o.targetState===enemy))continue;
    if(queueOffensive(c,id,enemy,log))return true;
  }
  return false;
}
