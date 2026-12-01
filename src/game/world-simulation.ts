// Native world adapter. No DOM/UI dependencies: both future ruler and director modes use this.
import { Accounts } from "@/model/economy/accounts";
import { Markets } from "@/model/economy/markets-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Production } from "@/model/economy/production-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { Stability } from "@/model/political/stability";
import { States, type State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { creditTurn, frontier, frontierBrush, pathBetween, nation, random, type Campaign, type TurnBaseline, type TaskKind } from "./rules";
import type { Facts } from "./director";
import { economicSignals } from "./economy-intel";
import { pactActive } from "./diplomacy";
import { canFieldArmy, fightCampaignBattle } from "./campaign-battles";
import { knownRadius, regionDistances } from "./regional-rules";
import type { LocalIncident } from "./rules";

export const livingStates=()=>pack.states.filter(s=>s.i&&!s.removed);
export const towns=(id:number)=>pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===id);
export const isLand=(i:number)=>pack.cells.h[i]>=20;
export const landOwner=(i:number)=>pack.cells.state[i];
export const capitalOf=(s:State)=>pack.burgs[s.capital]?.capital&&pack.burgs[s.capital]?.state===s.i?pack.burgs[s.capital]:towns(s.i).find(b=>b.capital);
export const isMarket=(id:number)=>pack.markets.some(m=>m.centerBurgId===id);
export const claimPreview=(s:State,i:number,n:number)=>frontierBrush(i,n,s.i,j=>pack.cells.c[j],landOwner,isLand);
export const cedeTo=(s:State,i:number)=>isLand(i)&&landOwner(i)===s.i&&i!==pack.burgs[s.capital]?.cell&&i!==s.center?pack.cells.c[i].map(landOwner).find(id=>id&&id!==s.i&&s.diplomacy?.[id]==="Enemy"):undefined;
export const canFound=(i:number)=>isLand(i)&&!landOwner(i)&&!pack.cells.burg[i];

/** Use graph distance, rural suitability and resource access rather than a fixed pixel radius. */
export function settlementSite(id:number,i:number):boolean{
  if(!isLand(i)||landOwner(i)!==id||pack.cells.burg[i])return false;
  if(pack.cells.pop[i]<=0&&pack.cells.s[i]<=0&&!pack.cells.good[i])return false;
  if(pack.cells.c[i].some(j=>pack.cells.burg[j]))return false;
  return true;
}
export function settlementScore(i:number):number{
  return pack.cells.s[i]+Math.sqrt(Math.max(0,pack.cells.pop[i]))*3+(pack.cells.good[i]?18:0)+(pack.cells.r[i]?8:0)+(pack.cells.t[i]===1?5:0);
}
export function expansionSize(s:State):number{
  const people=Math.max(0,(s.rural||0)+(s.urban||0)*options.map.units.population.urbanization.rate)*options.map.units.population.scale;
  return Math.max(1,Math.min(15,Math.round(3+Math.sqrt(people)/30+((s.cells??0)<10?3:0))));
}
export function stateTrails(id:number){
  return pack.routes.filter(r=>r.group==="trails"&&r.points.length>1&&r.points.every(p=>landOwner(p[2])===id));
}
export function roadAt(id:number,i:number){
  return stateTrails(id).find(r=>r.points.some(p=>p[2]===i));
}
export function investRoad(c:Campaign,s:State,routeId:number):void{
  const r=stateTrails(s.i).find(r=>r.i===routeId);
  if(!r)throw Error("Choose an existing trail within this kingdom");
  const n=nation(c,s.i),cost=40;
  if(n.gold<cost)throw Error("Road investment requires 40 gold");
  Routes.setGroup(r.i,"roads");n.gold-=cost;
}
/** Player trails are explicit. AI can choose a separate transport investment in its own turn. */
export function routePairs(id:number):[number,number][]{
  const bs=towns(id), pairs:[number,number][]=[];
  // Prefer isolated settlements; do not repeatedly build links between already connected towns.
  for(const b of bs){
    if(Routes.isConnected(b.cell))continue;
    const other=bs.filter(t=>t.i!==b.i&&t.feature===b.feature).sort((a,z)=>Math.hypot(a.x-b.x,a.y-b.y)-Math.hypot(z.x-b.x,z.y-b.y))[0];
    if(other)pairs.push([b.i,other.i]);
  }
  return pairs;
}
export function snapshot(state:number):TurnBaseline{
  const s=pack.states[state], land=Array.from(pack.cells.i).filter(i=>landOwner(i)===state);
  return {state,land,burgs:towns(state).map(b=>b.i),markets:pack.markets.filter(m=>pack.burgs[m.centerBurgId]?.state===state).map(m=>m.i),
    trails:stateTrails(state).map(r=>r.i),roads:pack.routes.filter(r=>r.group==="roads"&&r.points.every(p=>landOwner(p[2])===state)).map(r=>r.i),
    development:Object.fromEntries(land.map(i=>[i,Development.ofCell(i)])),troops:(s?.military??[]).reduce((n,r)=>n+Military.getTroops(r.a),0),
    nations:livingStates().map(s=>s.i),neighbors:s?.neighbors??[]};
}
export function measuredProgress(base:TurnBaseline,kind:TaskKind,now=snapshot(base.state),migrations:number[]=[]):number{
  const before=new Set(base.land);
  switch(kind){
    case "expand":return now.land.filter(i=>!before.has(i)).length;
    case "settle":return now.burgs.filter(i=>!base.burgs.includes(i)).length;
    case "market":return now.markets.filter(i=>!base.markets.includes(i)).length;
    case "trail":return (now.trails??[]).filter(i=>!(base.trails??now.trails??[]).includes(i)).length;
    case "road":return now.roads.filter(i=>!base.roads.includes(i)).length;
    case "recruit":return Math.max(0,now.troops-base.troops)>0?1:0;
    case "develop":return Object.entries(base.development).some(([i,v])=>landOwner(Number(i))===base.state&&Development.ofCell(Number(i))>v)?1:0;
    case "secede":return livingStates().filter(s=>!base.nations.includes(s.i)&&base.burgs.includes(s.capital)).length;
    case "cede":return base.land.filter(i=>landOwner(i)!==base.state&&landOwner(i)>0&&pack.states[base.state]?.diplomacy?.[landOwner(i)]==="Enemy").length;
    case "voyage":return 0; // explicit expeditions have committed progress
    case "found":return livingStates().filter(s=>!base.nations.includes(s.i)&&!before.has(s.center)&&(migrations.includes(s.i)||pack.cells.c[s.center].some(j=>landOwner(j)===base.state))).length;
  }
}
export function recruitmentOptions(s:State):{name:string;count:number}[]{
  const scale=options.map.units.population.scale;
  const people=((s.rural||0)+(s.urban||0)*options.map.units.population.urbanization.rate)*scale;
  const serving=(s.military??[]).reduce((sum,r)=>sum+Object.entries(r.u).reduce((n,[name,p])=>n+Military.getTroops(p)*(options.map.military.units.find(u=>u.name===name)?.crew||1),0),0);
  const consumed=Accounts.getConsumption(s.i);
  return options.map.military.units.filter(u=>u.type!=="naval").flatMap(u=>{
    const count=Math.min(100,Math.floor((people*.025-serving)/Math.max(1,u.crew)));
    if(count<1||u.goods?.length&&!u.goods.some(g=>(consumed[g]||0)>0))return [];
    const equipped=Math.floor(count*(Military.getEquipped(s.i,{[u.name]:count/scale})[u.name]??0));
    return equipped>0?[{name:u.name,count:equipped}]:[];
  });
}
export function recruitmentPrice(unit:string):number{
  const u=options.map.military.units.find(u=>u.name===unit);
  return Math.max(1,Math.ceil((u?.crew??1)/4)+(u?.goods?.length??0));
}
export function affordableRecruitment(c:Campaign,s:State):{name:string;count:number}[]{
  return recruitmentOptions(s).map(u=>({...u,count:Math.min(u.count,Math.max(0,Math.floor(nation(c,s.i).gold/recruitmentPrice(u.name))))})).filter(u=>u.count>0);
}
export function recruitCampaign(c:Campaign,s:State,unit:string,count:number,burgId:number,regiment?:number):void{
  const cost=recruitmentPrice(unit)*count;
  if(!Number.isInteger(count)||count<1||nation(c,s.i).gold<cost)throw Error("Not enough gold or invalid recruitment quantity");
  recruitNative(s,unit,count,burgId,regiment);nation(c,s.i).gold-=cost;
}
export function recruitNative(s:State,unit:string,count:number,burgId:number,regiment?:number):void{
  const available=recruitmentOptions(s).find(u=>u.name===unit);
  if(!available||!Number.isInteger(count)||count<1||count>available.count)throw Error("Not enough manpower or equipment");
  const b=pack.burgs[burgId];
  if(!b?.i||b.removed||b.state!==s.i)throw Error("Choose an owned settlement");
  const existing=regiment===undefined?undefined:s.military?.find(r=>r.i===regiment&&!r.n);
  if(regiment!==undefined&&(!existing||existing.cell!==b.cell))throw Error("Choose the settlement where this regiment is based.");
  const id=existing?.i??Military.add(s.i,b.x,b.y);
  const units=Object.fromEntries(Object.entries(existing?.u??{}).map(([name,p])=>[name,Military.getTroops(p)]));
  units[unit]=(units[unit]||0)+count;
  Military.setUnits(s.i,id,units);
}
export function foundNative(i:number,market=true):number{
  if(!isLand(i)||landOwner(i))throw Error("Choose neutral land");
  const [x,y]=pack.cells.p[i];
  if(!pack.cells.culture[i]){
    const existing=pack.cells.c[i].map(j=>pack.cells.culture[j]).find(id=>id&&pack.cultures[id]&&!pack.cultures[id].removed);
    const culture=existing??Cultures.add(x,y);Cultures.setCells(culture,[i]);
  }
  const id=States.add(x,y);
  const s=pack.states[id];
  if(market&&!isMarket(s.capital))Markets.addMarket(s.capital);
  return id;
}
export function secedeNative(s:State,burgId:number):number{
  const b=pack.burgs[burgId];
  if(!b?.i||b.removed||b.capital||b.state!==s.i)throw Error("Choose a non-capital settlement in this kingdom");
  const oldCapital=capitalOf(s)?.cell;
  const cells=frontier(b.cell,4,j=>pack.cells.c[j],j=>landOwner(j)===s.i&&j!==oldCapital&&isLand(j));
  const id=States.add(b.x,b.y);
  const extra=cells.filter(j=>j!==b.cell);
  if(extra.length)States.setCells(id,extra);
  if(!isMarket(b.i))Markets.addMarket(b.i);
  return id;
}
export function applyLosses(s:State,fraction:number):void{
  for(const r of s.military??[])if(!r.n)Military.setUnits(s.i,r.i,Object.fromEntries(Object.entries(r.u).map(([name,p])=>[name,Math.floor(Military.getTroops(p)*(1-fraction))])));
}
type Sites={frontier:number[];empty:number[];market:number[];develop:number[];rebels:number[];cede:number[]};
const sites=():Sites=>({frontier:[],empty:[],market:[],develop:[],rebels:[],cede:[]});
export type WorldNation={state:State;facts:Facts;sites:Sites};
export function surveyWorld(economicState?:number):WorldNation[]{
  const migration=Array.from(pack.cells.i).some(canFound);
  const byId=new Map(livingStates().map(s=>[s.i,{state:s,sites:sites()}]));
  for(const i of pack.cells.i){
    if(!isLand(i))continue;
    const owner=landOwner(i);
    if(!owner){
      for(const id of new Set(pack.cells.c[i].map(landOwner)))byId.get(id)?.sites.frontier.push(i);
      continue;
    }
    const entry=byId.get(owner);if(!entry)continue;
    if(settlementSite(owner,i))entry.sites.empty.push(i);
    if(Development.isPeopled(i)&&Development.ofCell(i)<100)entry.sites.develop.push(i);
    if(cedeTo(entry.state,i))entry.sites.cede.push(i);
  }
  for(const b of pack.burgs)if(b?.i&&!b.removed&&b.state){
    const entry=byId.get(b.state);if(!entry)continue;
    if(!isMarket(b.i))entry.sites.market.push(b.i);
    if(!b.capital)entry.sites.rebels.push(b.i);
  }
  return [...byId.values()].map(({state:s,sites:a})=>{
    const out=Accounts.getOutput(s.i),used=Accounts.getConsumption(s.i);
    const has=(kind:"food"|"construction")=>options.map.goods.some(g=>(g.demandCoverage?.[kind]??0)>0&&((out[g.i]||0)>0||(used[g.i]||0)>0));
    // At very low development food can be subsistence rather than recorded market output.
    const food=has("food")||(s.rural||0)>0;
    const building=has("construction");
    const signals=s.i===economicState?economicSignals(s.i):undefined;
    return {state:s,sites:a,facts:{id:s.i,frontier:a.frontier.length,empty:(s.cells??0)>=Math.max(10,towns(s.i).length*8)?a.empty.length:0,land:s.cells??0,expansion:expansionSize(s),roads:stateTrails(s.i).length,trails:routePairs(s.i).length,migration,market:a.market.length,recruit:recruitmentOptions(s).length>0,develop:a.develop.length,rebels:a.rebels.length,cede:a.cede.length,prosperity:Accounts.ofState(s.i)?.prosperity??.4,stability:Stability.get(s.i)?.stability??.5,food,building,...(signals?{foodImported:signals.foodImported,lowNeeds:signals.lowNeeds,importDependence:signals.dependence,exportable:signals.exportable}:{})}};
  });
}
export function rerunEconomy():void{Pack.markChanged();Markets.expand();Production.regenerate();Pack.markChanged();}
type Log=(message:string,ids?:number[])=>void;
const pick=<T>(c:Campaign,a:T[])=>a[Math.floor(random(c)*a.length)];
const scoreSite=settlementScore;
export function simulateYear(c:Campaign,featured:number,log:Log):void{
  const world=surveyWorld();
  const neutral=Array.from(pack.cells.i).filter(i=>isLand(i)&&!landOwner(i)&&pack.cells.culture[i]&&pack.cells.s[i]>0);
  // All countries receive natural population and economic updates; only non-featured countries choose autonomous actions.
  for(const {state:s,facts:f,sites:a} of world){
    if(s.removed||s.i===featured)continue;
    const roll=random(c), n=nation(c,s.i);
    const neighbors=(s.neighbors??[]).map(id=>pack.states[id]).filter(t=>t?.i&&!t.removed);
    const enemies=neighbors.filter(t=>s.diplomacy?.[t.i]==="Enemy"&&!pactActive(c,s.i,t.i));
    const other=pick(c,neighbors);
    try{
      if(enemies.length&&roll<.17){
        const enemy=pick(c,enemies), ours=Military.getPower(s.i), theirs=Military.getPower(enemy.i);
        if(canFieldArmy(s)){
          if(ours>theirs*3&&enemy.cells&&enemy.cells<=4&&random(c)<.22){
            States.merge(s.i,[enemy.i]);log(s.name+" annexed "+enemy.name,[s.i,enemy.i]);continue;
          }
          const cell=pick(c,Array.from(pack.cells.i).filter(i=>landOwner(i)===enemy.i&&cedeTo(enemy,i)===s.i));
          if(cell!==undefined){
            const result=fightCampaignBattle(c,s,enemy,cell);
            if(result.winner===s.i){States.setCells(s.i,[cell]);log(result.message+" "+s.name+" captured a frontier cell.",[s.i,enemy.i]);}
            else log(result.message,[s.i,enemy.i]);
            continue;
          }
        }
      }
      if(other&&roll<.22&&!pactActive(c,s.i,other.i)){
        const relation=s.diplomacy?.[other.i];
        const next=relation==="Enemy"?"Neutral":relation==="Ally"?"Friendly":relation==="Rival"?"Enemy":relation==="Friendly"?"Ally":f.stability<.45?"Rival":"Friendly";
        States.setRelation(s.i,other.i,next);log(s.name+" and "+other.name+": "+next,[s.i,other.i]);continue;
      }
      if(f.stability<.45&&a.rebels.length&&roll<.30){
        const b=pick(c,a.rebels),id=secedeNative(s,b);nation(c,id);log(pack.burgs[b].name+" broke away from "+s.name,[s.i,id]);continue;
      }
      if(n.gold< -250&&f.stability<.25&&roll<.37){
        const name=s.name;States.remove(s.i);log(name+" collapsed",[s.i]);continue;
      }
      const border=a.frontier.filter(i=>canFound(i)&&pack.cells.c[i].some(j=>landOwner(j)===s.i)).sort((x,y)=>scoreSite(y)-scoreSite(x));
      if(border.length&&roll<((s.cells??0)<10?.82:.48+f.prosperity*.20)){
        const cells=claimPreview(s,border[0],1+Math.floor(random(c)*expansionSize(s)));if(cells.length){States.setCells(s.i,cells);log(s.name+" expanded by "+cells.length+" cells",[s.i]);continue;}
      }
      if(f.food&&f.empty&&roll<.74){
        const i=a.empty.filter(i=>settlementSite(s.i,i)).sort((x,y)=>scoreSite(y)-scoreSite(x))[0];
        if(i!==undefined){const [x,y]=pack.cells.p[i],b=Burgs.add(x,y);log(s.name+" founded "+pack.burgs[b].name,[s.i]);continue;}
      }
      if(f.trails&&roll<.76){const pair=routePairs(s.i)[0];if(pair){const from=pack.burgs[pair[0]],to=pack.burgs[pair[1]],path=pathBetween(from.cell,to.cell,j=>pack.cells.c[j],j=>isLand(j)&&landOwner(j)===s.i);if(path.length>1){Routes.create(path.map(j=>j===from.cell?[from.x,from.y]:j===to.cell?[to.x,to.y]:pack.cells.p[j]),"trails");log(s.name+" built a trail between "+from.name+" and "+to.name,[s.i]);continue;}}}
      if(f.building&&a.market.length&&roll<.77){
        const b=a.market.find(id=>!isMarket(id)&&pack.burgs[id]?.state===s.i&&!pack.burgs[id].removed);
        if(b!==undefined){Markets.addMarket(b);log(s.name+" opened a market",[s.i]);continue;}
      }
      if(f.building&&f.roads&&n.gold>=40&&roll<.81){const road=stateTrails(s.i)[0];if(road){investRoad(c,s,road.i);log(s.name+" invested in a road",[s.i]);continue;}}
      if(f.recruit&&roll<.85){
        const choice=pick(c,affordableRecruitment(c,s)),capital=capitalOf(s);
        if(choice&&capital){const existing=s.military?.find(r=>!r.n&&r.cell===capital.cell);recruitCampaign(c,s,choice.name,choice.count,capital.i,existing?.i);log(s.name+" recruited "+choice.count+" "+choice.name,[s.i]);continue;}
      }
      if(a.develop.length&&roll<.91){
        const i=pick(c,a.develop.filter(i=>landOwner(i)===s.i&&Development.isPeopled(i)));
        if(i!==undefined)Development.setCells(Math.min(100,Development.ofCell(i)+1),[i]);
      }
    }catch(error){console.warn("KingdomOS autonomous action skipped",s.i,error);}
  }
  if(c.director?.mode!=="ruler"&&neutral.length&&random(c)<.12){
    const candidates=neutral.filter(i=>!landOwner(i)&&pack.cells.c[i].every(j=>!landOwner(j)));
    const i=pick(c,candidates);
    if(i!==undefined)try{const id=foundNative(i);nation(c,id);log(pack.states[id].name+" emerged independently",[id]);}catch(e){console.warn("Autonomous founding skipped",e);}
  }
  States.collectStatistics();
  rerunEconomy();
  const rates=new Map<number,number>();
  for(const s of livingStates()){
    creditTurn(c,s.i,s.economy.treasury);
    rates.set(s.i,Math.max(-.02,Math.min(.025,((Accounts.ofState(s.i)?.prosperity??.4)-.35)*.05)));
  }
  for(const i of pack.cells.i)pack.cells.pop[i]*=1+(rates.get(landOwner(i))??0);
  for(const b of pack.burgs)if(b?.i&&!b.removed&&b.state)b.population=(b.population||0)*(1+(rates.get(b.state)??0));
  States.collectStatistics();
}

export function knownRegion(id:number){
  const state=pack.states[id],capital=state?.i&&!state.removed?capitalOf(state):undefined;
  const radius=knownRadius(capital?Development.ofCell(capital.cell):0);
  const seeds=Array.from(pack.cells.i).filter(i=>landOwner(i)===id&&id>0);
  const cells=regionDistances(seeds,radius,i=>pack.cells.c[i],isLand);
  const nations=new Set([...cells.keys()].map(landOwner).filter(i=>i>0&&i!==id&&pack.states[i]?.i&&!pack.states[i].removed));
  return {radius,cells,nations};
}
export function troopCount(s:State):number{return (s.military??[]).reduce((n,r)=>n+Military.getTroops(r.a),0);}
/** New nearby settlements arise as independent tribal polities, not player colonies. */
export function spawnLocalRival(c:Campaign,player:number,log:Log,initial=false):number|undefined{
  if(!pack.states[player]?.i||pack.states[player].removed)return;
  const region=knownRegion(player);
  if(region.nations.size>=3||(!initial&&random(c)>(region.nations.size===0?.65:.24)))return;
  const candidates=[...region.cells].filter(([i,d])=>d>=3&&d<=region.radius-1&&canFound(i)&&pack.cells.pop[i]>0&&pack.cells.c[i].every(j=>!landOwner(j))).map(([i])=>i);
  const viable=candidates.map(i=>({i,land:frontier(i,5,j=>pack.cells.c[j],j=>canFound(j)&&region.cells.has(j))})).filter(v=>v.land.length>=5);
  if(!viable.length)return;
  viable.sort((a,b)=>settlementScore(b.i)-settlementScore(a.i));
  const selected=pick(c,viable.slice(0,Math.min(20,viable.length)));
  try{
    const id=foundNative(selected.i),state=pack.states[id];nation(c,id);States.setCells(id,selected.land.filter(i=>i!==selected.i));
    raiseLocalLevies(c,state);
    States.setRelation(player,id,"Rival");
    log(state.name+" emerged nearby with "+state.cells+" cells, one settlement and "+troopCount(state)+" troops",[player,id]);
    return id;
  }catch(error){console.warn("Nearby founding skipped",error);return;}
}
function raiseLocalLevies(c:Campaign,state:State):void{
  const capital=capitalOf(state);
  const choice=recruitmentOptions(state).find(u=>options.map.military.units.some(t=>t.name===u.name&&t.type==="levies"));
  if(capital&&choice)recruitNative(state,choice.name,Math.min(choice.count,8+Math.floor(random(c)*17)),capital.i);
}
export function localIncident(c:Campaign,player:number):LocalIncident|undefined{
  const state=pack.states[player];if(!state?.i||state.removed)return;
  const known=knownRegion(player).nations, stability=Stability.get(player)?.stability??.5;
  const rebels=towns(player).filter(b=>!b.capital);
  if(rebels.length&&c.turn>3&&random(c)<Math.max(.015,(.55-stability)*.30)){
    return {kind:"rebellion",actor:player,target:player,burg:pick(c,rebels).i};
  }
  const hostile=[...known].map(id=>pack.states[id]).filter(s=>["Rival","Enemy"].includes(state.diplomacy?.[s.i]??"Neutral")&&canFieldArmy(s)&&!pactActive(c,player,s.i));
  if(hostile.length&&c.turn>=2&&random(c)<(c.turn===2?.75:.30))return {kind:"raid",actor:pick(c,hostile).i,target:player};
}
export function skirmish(c:Campaign,attackerId:number,defenderId:number,log:Log):string{
  const attacker=pack.states[attackerId],defender=pack.states[defenderId];
  if(!attacker?.i||attacker.removed||!defender?.i||defender.removed||attackerId===defenderId)throw Error("A combatant no longer exists.");
  if(pactActive(c,attackerId,defenderId))throw Error("A non-aggression pact is in force.");
  const result=fightCampaignBattle(c,attacker,defender);
  let message=result.message;
  if(result.winner!==null){
    const loser=result.winner===attackerId?defenderId:attackerId;
    const from=nation(c,loser),loot=Math.max(0,Math.min(25,Math.floor(from.gold)));
    from.gold-=loot;nation(c,result.winner).gold+=loot;
    if(loot)message+=" "+pack.states[result.winner].name+" took "+loot+" G.";
  }
  log(message,[attackerId,defenderId]);return message;
}
export function resolveIncident(c:Campaign,choice:"fight"|"pay"|"ignore",log:Log):void{
  const event=c.director?.incident;if(!event||event.resolved)return;
  const target=pack.states[event.target],actor=pack.states[event.actor];
  if(!target?.i||target.removed||!actor?.i||actor.removed){event.resolved="The event lapsed.";return;}
  if(event.kind==="raid"){
    if(choice==="pay"){
      const n=nation(c,target.i);if(n.gold<25)throw Error("You need 25 G to pay tribute.");
      n.gold-=25;nation(c,actor.i).gold+=25;event.resolved=target.name+" paid tribute to "+actor.name+" and avoided battle.";log(event.resolved,[target.i,actor.i]);return;
    }
    if(pactActive(c,actor.i,target.i)){event.resolved="The raid was called off under a non-aggression pact.";log(event.resolved,[target.i,actor.i]);return;}
    if(!canFieldArmy(actor)){event.resolved="The raiders disbanded before attacking.";return;}
    event.resolved=skirmish(c,actor.i,target.i,log);
  }else{
    const b=event.burg===undefined?undefined:pack.burgs[event.burg];
    if(!b?.i||b.removed||b.capital||b.state!==target.i){event.resolved="The dispute lapsed.";return;}
    if(choice==="pay"){
      const n=nation(c,target.i);if(n.gold<40)throw Error("You need 40 G to negotiate a settlement.");
      n.gold-=40;event.resolved=target.name+" negotiated a settlement at "+b.name+".";log(event.resolved,[target.i]);return;
    }
    const id=secedeNative(target,b.i);nation(c,id);raiseLocalLevies(c,pack.states[id]);States.setRelation(target.i,id,"Enemy");
    event.resolved=pack.states[id].name+" broke away from "+target.name+", beginning a civil conflict.";log(event.resolved,[target.i,id]);
  }
}
