import { States } from "@/model/political/states-generator";
import { Events } from "@/model/story/events";
import { nation,type Campaign } from "../rules";
import { pactActive } from "../diplomacy";
import { military,reconcileMilitary,secureOccupations } from "./state";
import { hostile,land,cellAt,baseAt,route } from "./campaign-pathfinding";
import { peaceCost,warScore } from "./military-rules";
export function occupy(c:Campaign,state:number,cell:number):boolean{
  const owner=pack.cells.state[cell];if(!land(cell)||!hostile(c,state,owner))return false;
  const m=military(c);m.occupations=m.occupations.filter(o=>o.cell!==cell);
  m.occupations.push({cell,owner,occupier:state,since:c.turn});return true;
}
export function declareWar(c:Campaign,state:number,enemy:number):number{
  if(state===enemy||!pack.states[state]?.i||!pack.states[enemy]?.i||pack.states[state].removed||pack.states[enemy].removed||pactActive(c,state,enemy))throw Error("War is not permitted.");
  if(!["Enemy","Rival","Suspicion"].includes(pack.states[state].diplomacy?.[enemy]??"Neutral"))throw Error("Improve or change diplomatic relations before declaring war.");
  States.setRelation(state,enemy,"Enemy");
  return Events.list({type:"war",state,against:enemy,ongoing:true})[0]?.i??0;
}
export function setGoal(c:Campaign,state:number,enemy:number,kind:"territory"|"settlement"|"tribute"|"defensive",cells:number[]):void{
  if(!hostile(c,state,enemy))throw Error("Declare war first.");
  if(cells.some(i=>!land(i)||pack.cells.state[i]!==enemy))throw Error("Goal must be enemy territory.");
  const war=Events.list({type:"war",state,against:enemy,ongoing:true})[0]?.i??0,m=military(c);
  m.goals=m.goals.filter(g=>g.state!==state||g.enemy!==enemy);m.goals.push({war,state,enemy,kind,cells});
}
export function peaceInfo(c:Campaign,state:number,enemy:number){
  const m=military(c),held=m.occupations.filter(o=>o.occupier===state&&o.owner===enemy),lost=m.occupations.filter(o=>o.owner===state&&o.occupier===enemy);
  const war=Events.list({type:"war",state,against:enemy,ongoing:true})[0];
  const battles=war?Events.list({type:"battle",parent:war.i}):[];
  let wins=0,losses=0;for(const b of battles)if(b.type==="battle"&&b.winner){const side=b.winner==="attackers"?b.attackers:b.defenders;if(side.includes(state))wins++;else losses++;}
  const towns=(xs:typeof held)=>xs.filter(o=>pack.cells.burg[o.cell]).length;
  const score=warScore(held.length-lost.length,towns(held)-towns(lost),wins,losses);
  const centers=new Set(pack.states.filter(s=>s?.i&&!s.removed).flatMap(s=>[s.center,pack.burgs[s.capital]?.cell]));
  // Transfer only occupied cells connected to existing territory; no disconnected land grabs.
  const remaining=new Set(held.filter(o=>!centers.has(o.cell)).map(o=>o.cell)),cells:number[]=[];
  let changed=true;while(changed){changed=false;for(const i of remaining)if(pack.cells.c[i].some(j=>pack.cells.state[j]===state||cells.includes(j))){cells.push(i);remaining.delete(i);changed=true;}}
  return {score,held,lost,wins,losses,cells,settlements:cells.filter(i=>pack.cells.burg[i]).length,war:war?.i};
}
export function concludePeace(c:Campaign,state:number,enemy:number,annex:boolean,gold:number):string{
  reconcileMilitary(c);secureOccupations(c);
  if(!hostile(c,state,enemy))throw Error("No active war.");
  const info=peaceInfo(c,state,enemy),cells=annex?info.cells:[],settlements=annex?info.settlements:0;
  if(annex&&!cells.length)throw Error("No connected, transferable occupied territory.");
  if(!Number.isInteger(gold)||gold<0||gold>nation(c,enemy).gold&&gold>0)throw Error("Enemy cannot afford the requested reparations.");
  if(peaceCost(cells.length,settlements,gold)>Math.max(0,info.score))throw Error("Insufficient war score for these terms.");
  if(!annex&&!gold&&info.score<-20)throw Error("The enemy refuses white peace while winning decisively.");
  if(cells.length)States.setCells(state,cells);
  nation(c,enemy).gold-=gold;nation(c,state).gold+=gold;States.setRelation(state,enemy,"Neutral");
  (c.director??= {mode:"ruler",last:0,seen:{},opportunity:null,completed:0}).pacts??=[];
  c.director.pacts.push({a:state,b:enemy,until:c.turn+3});
  reconcileMilitary(c);
  // Retreat along legal land routes under the truce; never teleport a regiment on peace.
  for(const [side,other] of [[state,enemy],[enemy,state]])for(const r of pack.states[side].military??[]){
    const at=cellAt(r),base=baseAt(r);if(r.n||!r.a||at===undefined||pack.cells.state[at]!==other)continue;
    const candidates=[...(base!==undefined&&pack.cells.state[base]===side?[base]:[]),...pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===side).map(b=>b.cell)];
    for(const target of [...new Set(candidates)]){const p=route(c,r,target,undefined,other);if(!p)continue;const m=military(c);m.orders=m.orders.filter(o=>o.state!==side||o.regiment!==r.i);m.orders.push({state:side,regiment:r.i,kind:"return",destination:target,issuedTurn:c.turn,withdrawFrom:other,path:p.cells});break;}
  }
  return pack.states[state].name+" made peace with "+pack.states[enemy].name+(cells.length?", annexing "+cells.length+" cells":"")+(gold?", receiving "+gold+" G":"")+".";
}
