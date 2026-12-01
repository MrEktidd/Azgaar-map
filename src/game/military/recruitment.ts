import { Military,type Regiment } from "@/model/political/military-generator";
import { Accounts } from "@/model/economy/accounts";
import { getCellPopulation } from "@/model/units";
import type { State } from "@/model/political/states-generator";
import { nation,spendAction,type Campaign } from "../rules";
import { baseAt,cellAt } from "./campaign-pathfinding";
import { military } from "./state";
import { regimentKey } from "./types";
export function landUnits(){return options.map.military.units.filter(u=>u.type!=="naval"&&u.type!=="aviation");}
export function crewCount(r:Regiment):number{return Object.entries(r.u).reduce((n,[name,p])=>n+Military.getTroops(p)*(options.map.military.units.find(u=>u.name===name)?.crew??1),0);}
export function manpower(s:State):number{
  const people=((s.rural||0)+(s.urban||0)*options.map.units.population.urbanization.rate)*options.map.units.population.scale;
  return Math.max(0,Math.floor(people*.025-(s.military??[]).reduce((n,r)=>n+crewCount(r),0)));
}
export function localManpower(s:State,cell:number):number{
  // Each owned settlement has a small recruiting catchment (burg plus adjacent owned countryside).
  const people=[cell,...pack.cells.c[cell]].filter(i=>pack.cells.state[i]===s.i).reduce((n,i)=>n+getCellPopulation(i,pack).reduce((a,b)=>a+b,0),0);
  const serving=(s.military??[]).filter(r=>baseAt(r)===cell).reduce((n,r)=>n+crewCount(r),0);
  return Math.max(0,Math.floor(people*.025-serving));
}
export function recruitmentPrice(unit:string):number{
  const u=options.map.military.units.find(u=>u.name===unit);
  return Math.max(1,Math.ceil((u?.crew??1)/4)+(u?.goods?.length??0));
}
export function quoteRecruitment(s:State,counts:Record<string,number>,cell?:number){
  const roster=landUnits(),scale=options.map.units.population.scale,existing:Record<string,number>={};
  for(const r of s.military??[])for(const [name,points] of Object.entries(r.u))existing[name]=(existing[name]??0)+Military.getTroops(points)/scale;
  let cost=0,people=0,total=0,reason="";
  const affected=new Set<number>(),consumed=Accounts.getConsumption(s.i);
  for(const [name,n] of Object.entries(counts)){
    const unit=roster.find(u=>u.name===name);
    if(!unit||!Number.isInteger(n)||n<0){reason="Invalid unit or quantity";continue;}
    if(!n)continue;
    total+=n;people+=n*Math.max(1,unit.crew);cost+=n*recruitmentPrice(name);existing[name]=(existing[name]??0)+n/scale;
    for(const id of unit.goods??[])affected.add(id);
    if(unit.goods?.length&&!unit.goods.some(id=>(consumed[id]??0)>0))reason="No recorded equipment for "+name;
  }
  const equipped=affected.size?Military.getEquipped(s.i,existing):{};
  for(const u of options.map.military.units)if((existing[u.name]??0)>0&&u.goods?.some(id=>affected.has(id))&&(equipped[u.name]??0)<.999999)reason="Shared equipment capacity exceeded ("+u.name+")";
  const available=Math.min(manpower(s),cell===undefined?Infinity:localManpower(s,cell));
  if(people>available)reason="Not enough available manpower";
  if(total>100)reason="Maximum 100 military units per recruitment action";
  if(!total)reason="Choose at least one unit";
  return {cost,people,total,available,reason};
}
export function recruitmentOptions(s:State):{name:string;count:number}[]{
  const max=manpower(s);
  return landUnits().flatMap(u=>{
    let lo=0,hi=Math.min(100,Math.floor(max/Math.max(1,u.crew)));
    while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(quoteRecruitment(s,{[u.name]:mid}).reason)hi=mid-1;else lo=mid;}
    return lo?[{name:u.name,count:lo}]:[];
  });
}
export function recruitBatch(c:Campaign,s:State,counts:Record<string,number>,burgId:number,regimentId?:number,spend=true):number{
  const b=pack.burgs[burgId];if(!b?.i||b.removed||b.state!==s.i)throw Error("Choose an owned settlement");
  const q=quoteRecruitment(s,counts,b.cell),n=nation(c,s.i);
  if(q.reason)throw Error(q.reason);if(n.gold<q.cost)throw Error("Not enough gold");
  if(spend&&n.ap<1)throw Error("No yearly moves remaining");
  const existing=regimentId===undefined?undefined:s.military?.find(r=>r.i===regimentId&&!r.n);
  if(regimentId!==undefined&&(!existing||baseAt(existing)!==b.cell||cellAt(existing)!==b.cell))throw Error("Reinforcements require the regiment at its own base.");
  if(existing&&military(c).engaged[regimentKey(s.i,existing.i)]===c.turn)throw Error("A regiment that fought this season cannot recruit again yet.");
  const id=existing?.i??Military.add(s.i,b.x,b.y);
  const units=Object.fromEntries(Object.entries(existing?.u??{}).map(([name,p])=>[name,Military.getTroops(p)]));
  for(const [name,count] of Object.entries(counts))if(count)units[name]=(units[name]??0)+count;
  Military.setUnits(s.i,id,units);n.gold-=q.cost;if(spend)spendAction(c,s.i);return id;
}
