import { Accounts } from "@/model/economy/accounts";
import { Output } from "@/model/economy/output";
import { Development } from "@/model/society/development-generator";
import { getCellPopulation } from "@/model/units";
import type { Good } from "@/types/economy";

export function economicRows(id:number){
  const out=Accounts.getOutput(id),used=Accounts.getConsumption(id),trade=Accounts.getTrade(id);
  return options.map.goods.filter(g=>g.i>0).map(g=>{
    const made=g.value>0?(out[g.i]||0)/g.value:0,consumed=used[g.i]||0,imports=trade.importedUnits[g.i]||0,exports=trade.exportedUnits[g.i]||0;
    return {good:g,made,consumed,imports,exports,balance:made+imports-exports-consumed};
  }).filter(g=>g.made||g.consumed||g.imports||g.exports).sort((a,b)=>(b.made+b.consumed+b.imports+b.exports)*b.good.value-(a.made+a.consumed+a.imports+a.exports)*a.good.value);
}
export function economicSignals(id:number){
  const a=Accounts.ofState(id),rows=economicRows(id);
  const food=rows.filter(r=>(r.good.demandCoverage?.food??0)>0);
  const foodImported=food.some(r=>r.imports>r.made&&r.imports>0);
  const needs=a?.living.rural?.needs??a?.living.urban?.needs;
  const lowNeeds=needs!==undefined&&needs<.7;
  const dependence=rows.filter(r=>r.imports>r.made&&r.imports>0).sort((a,b)=>b.imports*b.good.value-a.imports*a.good.value);
  const exportable=rows.filter(r=>r.exports>0||r.balance>0);
  return {foodImported,lowNeeds,dependence:dependence[0]?.good.name,exportable:exportable.length>0};
}
export function claimDetails(cells:readonly number[]){
  const totals=new Map<number,number>(),deposits=new Map<number,number>();
  let people=0,development=0;
  const cultures=new Set<string>(),faiths=new Set<string>();
  for(const i of cells){
    const [r,u]=getCellPopulation(i,pack);people+=r+u;development+=Development.ofCell(i);
    const deposit=pack.cells.good[i];if(deposit)deposits.set(deposit,(deposits.get(deposit)||0)+1);
    for(const [id,n] of Object.entries(Output.ofCell(i)))totals.set(+id,(totals.get(+id)||0)+n);
    const culture=pack.cultures[pack.cells.culture[i]],faith=pack.religions[pack.cells.religion[i]];
    cultures.add(culture?.i?culture.name:"None");faiths.add(faith?.i?faith.name:"None");
  }
  const goods=(values:Map<number,number>)=>options.map.goods.flatMap(g=>{const quantity=values.get(g.i)||0;return quantity>0?[{good:g,quantity}]:[];}).sort((a,b)=>b.quantity*b.good.value-a.quantity*a.good.value);
  return {people,development:cells.length?development/cells.length:0,cultures:[...cultures],faiths:[...faiths],deposits:goods(deposits),output:goods(totals)};
}
export function formatQuantity(n:number):string{return n.toLocaleString(undefined,{maximumFractionDigits:2});}
