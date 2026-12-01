import { Military,type Regiment } from "@/model/political/military-generator";
import { nation,spendAction,type Campaign } from "../rules";
import { access,baseAt,budget,cellAt,edgeCost,hostile,route,speed } from "./campaign-pathfinding";
import { engage,enemiesAt } from "./engagements";
import { declareWar,occupy,setGoal } from "./occupation";
import { military,reconcileMilitary,regiment,secureOccupations } from "./state";
import { regimentKey,type ArmyOrder,type OrderKind,type WarLog } from "./types";
export function planOrder(c:Campaign,state:number,ids:number[],kind:OrderKind,destination:number,enemy?:number,targetRegiment?:number):ArmyOrder[]{
  if(!ids.length)throw Error("Select at least one regiment.");
  const unique=[...new Set(ids)],plans:ArmyOrder[]=[];
  for(const id of unique){
    const r=regiment(state,id);if(!r)throw Error("Regiment no longer available.");
    const to=kind==="return"?baseAt(r):destination;
    if(to===undefined||!access(c,state,to,enemy))throw Error("Destination is inaccessible or lacks military access.");
    if(kind==="garrison"&&(!pack.cells.burg[to]||pack.cells.state[to]!==state))throw Error("Choose a friendly settlement.");
    if((kind==="attack"||kind==="occupy")&&(!enemy||!hostile(c,state,enemy)))throw Error("Declare war before attacking.");
    if(kind==="occupy"&&pack.cells.state[to]!==enemy)throw Error("Choose enemy territory to occupy.");
    const p=route(c,r,to,enemy);if(!p)throw Error("No legal land route to the destination.");
    plans.push({state,regiment:id,kind,destination:to,issuedTurn:c.turn,targetState:enemy,targetRegiment,path:p.cells});
  }
  return plans;
}
export function issueOrder(c:Campaign,state:number,ids:number[],kind:OrderKind,destination:number,enemy?:number,targetRegiment?:number):void{
  if(nation(c,state).ap<1)throw Error("No yearly moves remaining.");
  const plans=planOrder(c,state,ids,kind,destination,enemy,targetRegiment),m=military(c);
  m.orders=m.orders.filter(o=>o.state!==state||!ids.includes(o.regiment));m.orders.push(...plans);spendAction(c,state);
  if(kind==="occupy"&&enemy)setGoal(c,state,enemy,pack.cells.burg[destination]?"settlement":"territory",[destination]);
}
export function orderFor(c:Campaign,r:Regiment){return military(c).orders.find(o=>o.state===r.state&&o.regiment===r.i);}
export function orderPreview(c:Campaign,state:number,ids:number[],kind:OrderKind,destination:number,enemy?:number){
  const plans=planOrder(c,state,ids,kind,destination,enemy);
  const details=plans.map(p=>{const r=regiment(state,p.regiment)!;const cost=p.path.slice(1).reduce((n,i,k)=>n+edgeCost(p.path[k],i),0);return {path:p.path,days:cost/(speed(r)*8),seasons:Math.ceil(cost/Math.max(.01,budget(c,r)))};});
  return {plans,details};
}
export function queueOffensive(c:Campaign,state:number,enemy:number,log:WarLog):boolean{
  const s=pack.states[state],t=pack.states[enemy];if(!s?.i||!t?.i||s.removed||t.removed||nation(c,state).ap<1)return false;
  // Choose the nearest reachable frontier objective, not the enemy capital by default.
  const targets=Array.from(pack.cells.i).filter(i=>pack.cells.state[i]===enemy&&pack.cells.c[i].some(j=>pack.cells.state[j]===state));
  if(!targets.length)return false;
  const armies=(s.military??[]).filter(r=>regiment(state,r.i)&&!orderFor(c,r));
  if(!armies.length)return false;
  const r=armies.sort((a,b)=>Military.getRegimentPower(b)-Military.getRegimentPower(a))[0],from=cellAt(r);
  if(from===undefined)return false;
  const [x,y]=pack.cells.p[from];targets.sort((a,b)=>Math.hypot(pack.cells.p[a][0]-x,pack.cells.p[a][1]-y)-Math.hypot(pack.cells.p[b][0]-x,pack.cells.p[b][1]-y));
  // The only caller that may initiate a war here is a legacy saved raid.
  if(!hostile(c,state,enemy))declareWar(c,state,enemy);
  for(const target of targets.slice(0,8)){if(!route(c,r,target,enemy))continue;issueOrder(c,state,[r.i],"occupy",target,enemy);log(s.name+" ordered "+r.name+" toward "+t.name+"'s frontier.",[state,enemy]);return true;}
  return false;
}
export function advanceArmies(c:Campaign,log:WarLog):void{
  reconcileMilitary(c);const m=military(c);
  // Snapshot order list; no force gets a second movement budget during this season.
  const queued=[...m.orders];if(queued.length){const offset=c.turn%queued.length;queued.push(...queued.splice(0,offset));}
  for(const o of queued){
    const r=regiment(o.state,o.regiment);if(!r)continue;
    const key=regimentKey(o.state,o.regiment);
    if(m.engaged[key]===c.turn)continue;
    let destination=o.destination;
    if(o.kind==="attack"&&o.targetState!==undefined&&o.targetRegiment!==undefined){
      const target=regiment(o.targetState,o.targetRegiment),at=target&&cellAt(target);
      if(at===undefined){m.orders=m.orders.filter(x=>x!==o);continue;}destination=at;
    }
    const p=route(c,r,destination,o.targetState,o.withdrawFrom);if(!p){m.orders=m.orders.filter(x=>x!==o);log(r.name+" could not continue its march.",[o.state]);continue;}
    o.path=p.cells;o.destination=destination;let remaining=budget(c,r),arrived=p.cells.length===1;
    for(let k=1;k<p.cells.length;k++){
      const from=p.cells[k-1],to=p.cells[k],fullCost=edgeCost(from,to);
      const previous=o.edgeProgress?.from===from&&o.edgeProgress.to===to?Math.min(fullCost,o.edgeProgress.spent):0,cost=fullCost-previous;
      if(cost>remaining){o.edgeProgress={from,to,spent:previous+remaining};break;}
      const owner=pack.cells.state[to],occupation=m.occupations.find(x=>x.cell===to&&hostile(c,o.state,x.occupier)),enemy=hostile(c,o.state,owner)?owner:occupation?.occupier??enemiesAt(c,o.state,to)[0];
      if(enemy&&!engage(c,r,enemy,to,log))break;
      if(!regiment(o.state,o.regiment))break;
      Military.move(o.state,o.regiment,...pack.cells.p[to]);o.edgeProgress=undefined;remaining-=cost;arrived=k===p.cells.length-1;
      if(occupation&&owner===o.state){m.occupations=m.occupations.filter(x=>x!==occupation);log(r.name+" liberated "+(pack.burgs[pack.cells.burg[to]]?.name??"cell "+to)+".",[o.state,occupation.occupier]);}
      // Interception ends this regiment's movement for the season.
      if(m.engaged[key]===c.turn)break;
    }
    const current=cellAt(r);if(current!==undefined){const i=p.cells.indexOf(current);if(i>=0)o.path=p.cells.slice(i);}
    if(arrived){
      if(p.cells.length===1&&o.targetState&&hostile(c,o.state,o.targetState)&&!engage(c,r,o.targetState,destination,log))continue;
      if(o.kind==="occupy"&&o.targetState&&!m.occupations.some(x=>x.cell===destination&&x.occupier===o.state)&&occupy(c,o.state,destination))log(r.name+" occupied "+(pack.burgs[pack.cells.burg[destination]]?.name??"cell "+destination)+".",[o.state,o.targetState]);
      if(o.kind==="march"||o.kind==="return"||o.kind==="attack")m.orders=m.orders.filter(x=>x!==o);
      else o.path=[destination]; // garrison, defend, occupy remain stationed
    }
  }
  reconcileMilitary(c);secureOccupations(c);
}
