// Campaign battles: the native simulation is the authority, playback is strictly read-only.
import { DEFAULT_BATTLE_SETTINGS } from "@/data/battle-options";
import { Battles, type BattleRegiment } from "@/model/political/battle/battle";
import { BattleRules, SIDES } from "@/model/political/battle/battle-rules";
import { Battlefields } from "@/model/political/battle/battlefield";
import { BattleSite } from "@/model/political/battle/battle-site";
import { BattleTime } from "@/model/political/battle/time";
import { BattleWeather } from "@/model/political/battle/weather";
import { BattleReplays } from "@/model/political/battle/replay";
import { Military, type Regiment } from "@/model/political/military-generator";
import { Stability } from "@/model/political/stability";
import { States, type State } from "@/model/political/states-generator";
import { VERSION } from "@/services/versioning";
import { getLatitude } from "@/utils/common-utils";
import { random, type Campaign } from "./rules";
import { director } from "./director";

export function landForces(s:State):Regiment[]{
  const units=new Set(options.map.military.units.filter(u=>u.type!=="naval"&&u.type!=="aviation").map(u=>u.name));
  return (s.military??[]).filter(r=>!r.n&&Object.entries(r.u).some(([name,p])=>units.has(name)&&Military.getTroops(p)>0));
}
export function canFieldArmy(s:State):boolean{return landForces(s).length>0;}
export function landTroopCount(s:State):number{return landForces(s).reduce((sum,r)=>sum+Object.values(troops(r,r.x,r.y).troops).reduce((n,count)=>n+count,0),0);}
function troops(r:Regiment,x:number,y:number):BattleRegiment{
  const units=new Set(options.map.military.units.filter(u=>u.type!=="naval"&&u.type!=="aviation").map(u=>u.name));
  return {state:r.state,i:r.i,name:r.name,icon:r.icon??"",troops:Object.fromEntries(Object.entries(r.u).filter(([name,p])=>units.has(name)&&Military.getTroops(p)>0).map(([name,p])=>[name,Military.getTroops(p)])),upkeep:Military.getBattleUpkeep(r.state),stability:Stability.get(r.state)?.stability??.5,distance:Math.round(Math.hypot(x-r.bx,y-r.by)*options.map.units.distance.scale)};
}
export type CampaignBattleResult={winner:number|null;event?:number;message:string};
export function fightCampaignBattle(c:Campaign,attacker:State,defender:State,at?:number,participants?:{attackers:Regiment[];defenders:Regiment[];supply?:(r:Regiment)=>number}):CampaignBattleResult{
  const a=participants?.attackers??landForces(attacker),d=participants?.defenders??landForces(defender);
  if(!a.length)throw Error("The attacker needs a land fighting force.");
  if(!d.length){
    States.setRelation(attacker.i,defender.i,"Enemy");
    return {winner:attacker.i,message:attacker.name+" encountered no defending land army in "+defender.name+"."};
  }
  const capital=pack.burgs[defender.capital];
  const cell=at??(capital?.i&&!capital.removed?capital.cell:d[0].cell);
  const [x,y]=pack.cells.p[cell],place=BattleSite.getPlaceName(cell);
  const seed=Math.floor(random(c)*2**31),g=pack.cells.g[cell];
  const climate=BattleWeather.getClimate(grid.cells.prec[g]??0,grid.cells.temp[g]??15,cell);
  const burg=pack.burgs[pack.cells.burg[cell]],power=(rs:Regiment[])=>rs.reduce((n,r)=>n+Military.getRegimentPower(r),0);
  const type=burg?.i&&burg.walls?"siege":!burg?.i&&Battlefields.hidesTroops(pack.cells.biome[cell])&&BattleSite.hasRoad(cell)&&power(d)<power(a)*.75?"ambush":"field";
  const participating=(r:Regiment)=>{const t=troops(r,x,y);t.upkeep*=participants?.supply?.(r)??1;return t;};
  const battle=Battles.create({type,name:BattleRules.getName(type,place),place,x,y,cell,axis:Math.atan2(y-a[0].y,x-a[0].x),field:Battlefields.createMapField(x,y),units:options.map.military.units,populationScale:options.map.units.population.scale,attackers:a.map(participating),defenders:d.map(participating),seed,hour:BattleTime.getHour(seed),latitude:getLatitude(y,options.map.geography.coordinates,options.map.graph.height),...climate,
    settings:{...DEFAULT_BATTLE_SETTINGS,maxRounds:120,planTicks:120}});
  // Native end conditions include the bounded round limit; no separate random winner.
  while(!battle.result)Battles.tick(battle);
  const result=Battles.getResult(battle),winner=result.winner==="attackers"?attacker.i:result.winner==="defenders"?defender.i:null;
  const losses:{regiment:Regiment;remaining:Record<string,number>}[]=[];
  let casualties=0;
  for(const side of SIDES)for(const data of battle[side].regiments){
    const regiment=(side==="attackers"?a:d).find(r=>r.i===data.i&&r.state===data.state)!;
    const dead=Battles.getLosses(battle,data),captured=Battles.getCaptured(battle,data);
    const remaining=Object.fromEntries(Object.entries(regiment.u).map(([name,p])=>{
      const before=Military.getTroops(p),after=Math.max(0,before-(dead[name]??0)-(captured[name]??0));
      casualties+=before-after;return [name,after];
    }));
    losses.push({regiment,remaining});
  }
  States.setRelation(attacker.i,defender.i,"Enemy");
  const event=BattleReplays.keep(battle,climate,VERSION);
  for(const {regiment,remaining} of losses)Military.setUnits(regiment.state,regiment.i,remaining);
  const message=battle.name+": "+(winner?pack.states[winner].name+" won":"no decisive victor")+" · "+casualties+" troops lost or captured.";
  const history=director(c).battles??=[];
  history.unshift({event,year:c.year,attacker:attacker.i,defender:defender.i,message});
  history.splice(50);
  return {winner,event,message};
}
