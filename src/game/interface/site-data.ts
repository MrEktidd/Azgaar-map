// Structured site data, independent of the tooltip DOM.
import { Output } from "@/model/economy/output";
import { Development } from "@/model/society/development-generator";
import { convertTemperature, getCellPopulation, getDistance, getFriendlyHeight, getFriendlyPrecipitation } from "@/model/units";
import type { Good } from "@/types/economy";
import { settlementScore, isLand } from "../world-simulation";

export type SiteTool = "found" | "settle" | "develop" | "paint" | "recruit" | "voyage";
export type PlacementContext = { tool:SiteTool; state:number; valid:boolean; minimumLand:number; setup:boolean; claim?:number[]; remaining?:number; unit?:string; count?:number; regiment?:number; unitCost?:number; affordable?:number; voyageDistance?:number; voyageCost?:number; voyageSource?:string };
export type SiteGood = { good:Good; quantity:number };
export function readSite(i:number, context:PlacementContext){
  const {cells}=pack;
  const land=isLand(i), owner=cells.state[i], state=pack.states[owner];
  const burg=pack.burgs[cells.burg[i]], biome=pack.biomes.find(b=>b.i===cells.biome[i]);
  const deposit=options.map.goods.find(g=>g.i===cells.good[i]&&g.i>0);
  const production:SiteGood[]=land?Object.entries(Output.ofCell(i)).flatMap(([id,quantity])=>{
    const good=options.map.goods.find(g=>g.i===Number(id));
    return good&&quantity>0?[{good,quantity}]:[];
  }).sort((a,b)=>b.quantity*b.good.value-a.quantity*a.good.value):[];
  const [rural,urban]=getCellPopulation(i,pack), dev=Development.ofCell(i);
  const [x,y]=cells.p[i];
  let nearest:typeof burg|undefined, distance=Infinity;
  for(const b of pack.burgs){
    if(!b?.i||b.removed)continue;
    const d=Math.hypot(b.x-x,b.y-y);
    if(d<distance){distance=d;nearest=b;}
  }
  const adjacentBurg=cells.c[i].some(j=>cells.burg[j]>0);
  const river=pack.rivers.find(r=>r.i===cells.r[i]);
  const waterFeatures=cells.c[i].filter(j=>!isLand(j)).map(j=>pack.features[cells.f[j]]);
  const lake=waterFeatures.find(f=>f?.type==="lake");
  const sea=waterFeatures.some(f=>f?.type==="ocean");
  const waterAccess=[cells.r[i]?(river?.name||"River"):null,lake?(lake.name||"Lake"):null,sea?"Coast":null].filter(Boolean).join(" · ")||"Inland";
  const reason=context.tool==="voyage"?(context.valid?"Reachable neutral shore.":context.voyageDistance===undefined?"Choose a reachable, suitable neutral coast or riverbank from an eligible departure burg.":"Not enough gold for the expedition."):!land?"Settlements require land.":context.valid?context.tool==="found"?"Unclaimed land available for a new capital.":"Suitable owned land, clear of nearby settlements.":context.tool==="found"?(owner?"Land belongs to another nation.":burg?.i?"A settlement already occupies this cell.":"Founding is not available here."):owner!==context.state?"Choose land inside your kingdom.":burg?.i?"A settlement already occupies this cell.":adjacentBurg?"Too close to an existing settlement.":(pack.states[context.state]?.cells??0)<context.minimumLand?"Expand to "+context.minimumLand+" land cells before placing another settlement.":cells.pop[i]<=0&&cells.s[i]<=0&&!cells.good[i]?"Insufficient population, suitability or resources.":"Placement is not available here.";
  const culture=pack.cultures[cells.culture[i]],religion=pack.religions[cells.religion[i]],province=pack.provinces[cells.province[i]];
  const advantages:string[]=[];
  if(cells.r[i])advantages.push("River access");
  if(sea)advantages.push("Coastal access");
  if(lake)advantages.push("Lake access");
  if(deposit)advantages.push(deposit.name+" deposit");
  if(production.some(p=>(p.good.demandCoverage?.food??0)>0))advantages.push("Food production");
  if(rural>0)advantages.push("Existing rural population");
  const cautions:string[]=[];
  if(land&&!deposit)cautions.push("No special deposit");
  if(land&&!cells.r[i]&&!sea&&!lake)cautions.push("No direct water access");
  if(land&&dev<6)cautions.push("Low development");
  if(land&&adjacentBurg)cautions.push("Nearby settlement");
  const gridCell=cells.g[i];
  return {i,land,valid:context.valid,tool:context.tool,reason,score:land?Math.round(settlementScore(i)):null,deposit,production,
    rural:Math.round(rural),urban:Math.round(urban),development:dev,era:dev?Development.getEra(dev):"Unsettled",
    biome:biome?.name??"Unknown",biomeColor:biome?.color,habitability:biome?.habitability??0,height:getFriendlyHeight(cells.p[i],pack,grid),
    temperature:convertTemperature(grid.cells.temp[gridCell]),precipitation:getFriendlyPrecipitation(i,pack,grid),waterAccess,
    culture:culture?.i&&!culture.removed?culture.name:"None",religion:religion?.i&&!religion.removed?religion.name:"None",
    state:owner&&state&&!state.removed?state.name:"Unclaimed",province:province?.i&&!province.removed?province.name:"None",
    settlement:burg?.i&&!burg.removed?burg.name:undefined,nearest:nearest?nearest.name+" · "+getDistance(distance):"None",
    advantages,cautions};
}
