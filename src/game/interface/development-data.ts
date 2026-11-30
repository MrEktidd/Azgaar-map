import { Output } from "@/model/economy/output";
import { Development } from "@/model/society/development-generator";
import { crossedThreshold, nextDevelopment, nextEra } from "../development-rules";
import { readSite, type PlacementContext } from "./site-data";

/** Project local output only: no changes to the packed graph, treasury, market or saved economy. */
export function readDevelopment(i:number,context:PlacementContext){
  const s=readSite(i,context),level=s.land?s.development:0;
  const next=context.valid?nextDevelopment(level):level;
  const era=level?Development.getEra(level):"Unsettled";
  const futureEra=next?Development.getEra(next):"Unsettled";
  const milestone=nextEra(level,Development.eras);
  const before=s.land?Output.ofCell(i):{},after=context.valid?Output.ofCell(i,next):before;
  const changes=options.map.goods.flatMap(g=>{
    const a=before[g.i]||0,b=after[g.i]||0;
    return b>a?[{good:g,before:a,after:b}]:[];
  }).sort((a,b)=>(b.after-b.before)*b.good.value-(a.after-a.before)*a.good.value);
  const industries=s.settlement&&context.valid?options.map.goods.filter(g=>g.recipes?.length&&crossedThreshold(level,next,g.development??0)&&Output.getModifiers(g,i,next)>0):[];
  const localGoods=options.map.goods.filter(g=>g.i===pack.cells.good[i]||(g.biomeOutput?.[pack.cells.biome[i]]??0)>0||!!s.settlement&&!!g.recipes?.length);
  const futureThresholds=localGoods.filter(g=>(g.development??0)>next&&Output.getModifiers(g,i,g.development)>0).sort((a,b)=>(a.development??0)-(b.development??0));
  const upcoming=futureThresholds[0]?.development;
  const futureGoods=upcoming===undefined?[]:futureThresholds.filter(g=>g.development===upcoming);
  const depositLevel=s.deposit?.development??0;
  const reason=!s.land?"Development requires land.":pack.cells.state[i]!==context.state?"Choose a cell inside the featured kingdom.":!Development.isPeopled(i)?"No people live in this cell.":level>=100?"Maximum development reached.":context.valid?"Spend one historical development action on this cell only.":"No development action is currently available.";
  return {...s,level,next,era,futureEra,milestone,changes,industries,upcoming,futureGoods,depositLevel,reason,
    productivityBefore:Math.max(1,level/30),productivityAfter:Math.max(1,next/30)};
}
