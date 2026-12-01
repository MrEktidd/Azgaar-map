import { States, type State, type TariffRule } from "@/model/political/states-generator";
import { Military } from "@/model/political/military-generator";
import { Taxes } from "@/model/economy/taxes";
import { nation, type Campaign } from "./rules";
import { director } from "./director";
import { concludePeace } from "./military/occupation";
export type DiplomaticAction="improve"|"trade"|"peace"|"alliance"|"pact"|"tribute";
export const diplomaticCost:Record<DiplomaticAction,number>={improve:15,trade:25,peace:25,alliance:50,pact:30,tribute:0};
export function relationOptions(relation:string):DiplomaticAction[]{
  if(relation==="Enemy")return ["peace","tribute"];
  if(relation==="Rival"||relation==="Suspicion")return ["improve","pact","tribute"];
  if(relation==="Neutral")return ["improve","trade","pact"];
  if(relation==="Friendly")return ["trade","alliance","pact"];
  if(relation==="Ally")return ["trade"];
  return [];
}
export function pactActive(c:Campaign,a:number,b:number):boolean{
  return (director(c).pacts??[]).some(p=>p.until>c.turn&&((p.a===a&&p.b===b)||(p.a===b&&p.b===a)));
}
function freeTrade(s:State,partner:number):TariffRule[]{
  // Preserve unrelated partners and good-specific native rules. A broad embargo cannot safely be overridden.
  if(s.economy.tariffs.some(t=>t.rate==="embargo"&&t.states==="all"))throw Error("A general embargo prevents an agreement. Review native tariffs first.");
  const rules=s.economy.tariffs.flatMap(t=>{
    if(t.states==="all"||!t.states.includes(partner))return [t];
    const others=t.states.filter(i=>i!==partner);return others.length?[{...t,states:others}]:[];
  });
  return [...rules,{states:[partner],goods:"all",rate:0}];
}
export function diplomacy(c:Campaign,a:State,b:State,action:DiplomaticAction):string{
  const d=director(c),relation=a.diplomacy?.[b.i]??"Neutral";
  if(d.diplomacyUsed)throw Error("Diplomatic action already used this year.");
  if(!relationOptions(relation).includes(action))throw Error("This proposal is not available in the current relationship.");
  if(pactActive(c,a.i,b.i)&&(action==="pact"||action==="tribute"))throw Error("A non-aggression pact is already in effect.");
  const cost=diplomaticCost[action],treasury=nation(c,a.i);
  if(treasury.gold<cost)throw Error("Not enough gold for diplomacy.");
  let text="";
  if(action==="trade"){
    if(options.map.goods.every(g=>Taxes.findTariff(a.i,b.i,g.i)===0&&Taxes.findTariff(b.i,a.i,g.i)===0))throw Error("These nations already trade without tariffs.");
    const one=freeTrade(a,b.i),two=freeTrade(b,a.i);
    States.setTariffs(a.i,one);States.setTariffs(b.i,two);text="signed a bilateral tariff-free trade agreement with";
  }else if(action==="pact"){
    if(relation==="Rival"||relation==="Suspicion")States.setRelation(a.i,b.i,"Neutral");
    (d.pacts??=[]).push({a:a.i,b:b.i,until:c.turn+5});text="signed a five-year non-aggression pact with";
  }else if(action==="tribute"){
    if(Military.getPower(a.i)<=Military.getPower(b.i)*1.5||Military.getPower(a.i)<=0)throw Error("Your military is not strong enough to demand tribute.");
    const other=nation(c,b.i),gold=Math.max(0,Math.min(25,Math.floor(other.gold)));
    if(!gold)throw Error("The other nation's treasury cannot pay.");
    other.gold-=gold;treasury.gold+=gold;text="collected "+gold+" G tribute from";
  }else if(action==="peace"){
    const message=concludePeace(c,a.i,b.i,false,0);treasury.gold-=cost;d.diplomacyUsed=true;return message;
  }else{
    States.setRelation(a.i,b.i,action==="alliance"?"Ally":relation==="Rival"?"Suspicion":relation==="Suspicion"?"Neutral":"Friendly");
    text=action==="alliance"?"formed an alliance with":"improved relations with";
  }
  treasury.gold-=cost;d.diplomacyUsed=true;
  return a.name+" "+text+" "+b.name+".";
}
