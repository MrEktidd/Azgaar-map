import { Military } from "@/model/political/military-generator";
import { nation,random,type Campaign } from "../rules";
import { baseAt,cellAt,hostile,route } from "./campaign-pathfinding";
import { military,regiment } from "./state";
import { issueOrder,queueOffensive,orderFor } from "./army-orders";
import { concludePeace,peaceInfo } from "./occupation";
import { landUnits,quoteRecruitment,recruitBatch,recruitmentPrice } from "./recruitment";
import { peaceCost } from "./military-rules";
import type { WarLog } from "./types";
export function militaryAI(c:Campaign,id:number,log:WarLog):boolean{
  const s=pack.states[id];if(!s?.i||s.removed||nation(c,id).ap<1)return false;
  const enemies=(s.neighbors??[]).filter(j=>hostile(c,id,j));
  if(!enemies.length)return false;
  const armies=(s.military??[]).filter(r=>regiment(id,r.i)),burgs=pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===id);
  for(const enemy of enemies){
    const info=peaceInfo(c,id,enemy);
    if(info.cells.length&&info.score>=peaceCost(info.cells.length,info.settlements,0)&&info.held.some(o=>o.since<c.turn)&&random(c)<.35){try{log(concludePeace(c,id,enemy,true,0),[id,enemy]);return true;}catch{/* continue */}}
    const threatened=burgs.filter(b=>pack.cells.c[b.cell].some(j=>pack.cells.state[j]===enemy)||military(c).orders.some(o=>o.state===enemy&&o.destination===b.cell));
    const weak=Military.getPower(id)<Military.getPower(enemy)*.85;
    if(weak||!armies.length){
      const b=threatened[0]??burgs.find(b=>b.capital)??burgs[0];
      const units=landUnits().sort((a,b)=>Number(b.type==="levies")-Number(a.type==="levies"));
      if(b)for(const u of units){
        const max=Math.min(60,Math.floor(quoteRecruitment(s,{[u.name]:1},b.cell).available/Math.max(1,u.crew)),Math.floor(nation(c,id).gold/recruitmentPrice(u.name)));
        let count=max;while(count>0&&quoteRecruitment(s,{[u.name]:count},b.cell).reason)count=Math.floor(count/2);
        if(count<1)continue;
        const r=armies.find(r=>baseAt(r)===b.cell&&cellAt(r)===b.cell);
        try{recruitBatch(c,s,{[u.name]:count},b.i,r?.i);log(s.name+" raised "+count+" "+u.name+" to defend its realm.",[id]);return true;}catch{/* may have fought already */}
      }
      if(threatened.length){for(const b of threatened){const r=armies.find(r=>!orderFor(c,r)&&route(c,r,b.cell));if(r){issueOrder(c,id,[r.i],"garrison",b.cell);log(s.name+" dispatched "+r.name+" to protect "+b.name+".",[id]);return true;}}}
      continue;
    }
    if(info.score<=-20)continue;
    if(military(c).orders.some(o=>o.state===id&&o.targetState===enemy&&o.path.length>1))continue;
    if(queueOffensive(c,id,enemy,log))return true;
  }
  return false;
}
