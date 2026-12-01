import { Military } from "@/model/political/military-generator";
import { nation,spendAction,type Campaign } from "../rules";
import { baseAt,cellAt,land } from "./campaign-pathfinding";
import { military,regiment } from "./state";
import { regimentKey } from "./types";
export function manageRegiment(c:Campaign,state:number,id:number,action:"split"|"merge"|"base"|"disband",other?:number):void{
  const r=regiment(state,id),m=military(c);if(!r)throw Error("Regiment no longer exists.");
  if(nation(c,state).ap<1)throw Error("No yearly moves remaining.");
  const i=cellAt(r);if(i===undefined||!land(i)||pack.cells.state[i]!==state||!pack.cells.burg[i])throw Error("Regiment management requires a friendly settlement.");
  if(m.engaged[regimentKey(state,id)]===c.turn)throw Error("Regiment has already fought this season.");
  if(action==="split"){
    const newId=Military.split(state,id,0);Military.move(state,newId,r.x,r.y);
    m.orders=m.orders.filter(o=>o.state!==state||![id,newId].includes(o.regiment));
  }else if(action==="merge"){
    const target=other===undefined?undefined:regiment(state,other);
    if(!target||target.i===id||cellAt(target)!==i||baseAt(target)!==baseAt(r)||m.engaged[regimentKey(state,target.i)]===c.turn)throw Error("Merge requires co-located regiments with the same base and no battle this season.");
    Military.attach(state,id,state,target.i);m.orders=m.orders.filter(o=>o.state!==state||![id,target.i].includes(o.regiment));
  }else if(action==="base"){Military.setBase(state,id,r.x,r.y);r.cell=i;m.orders=m.orders.filter(o=>o.state!==state||o.regiment!==id);}
  else{Military.setUnits(state,id,Object.fromEntries(Object.keys(r.u).map(name=>[name,0])));m.orders=m.orders.filter(o=>o.state!==state||o.regiment!==id);}
  spendAction(c,state);
}
