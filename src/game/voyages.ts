import { Burgs, type Burg } from "@/model/political/burgs-generator";
import { States, type State } from "@/model/political/states-generator";
import { Cultures } from "@/model/society/cultures-generator";
import { Development } from "@/model/society/development-generator";
import { Rivers } from "@/model/physical/river-generator";
import { Output } from "@/model/economy/output";
import { Markets } from "@/model/economy/markets-generator";
import { Pack } from "@/model/graph/pack-generator";
import { nation, type Campaign } from "./rules";
import { waterReach } from "./water-rules";

export function boatGood(){return options.map.goods.find(g=>g.name.toLowerCase()==="boats"&&g.recipes?.length);}
const water=(i:number)=>pack.cells.h[i]<20;
export function waterAccess(i:number):boolean{return pack.cells.c[i].some(water)||Rivers.isNavigable(i);}
export function voyageCost():number{return Math.max(1,Math.ceil((boatGood()?.value??65)+25));}
export function voyageRange(b:Burg):number{return Math.min(60,12+Math.floor(Development.ofCell(b.cell)/2));}
export function boatReady(b:Burg):boolean{
  const good=boatGood();
  if(!good||!b.i||b.removed||!waterAccess(b.cell)||Output.getModifiers(good,b.cell)<=0)return false;
  const stock=Markets.ofBurg(b)?.goods??{};
  if((b.production?.find(([id])=>id===good.i)?.[1]??0)>=1||(stock[good.i]?.stock??0)>=1)return true;
  return !!good.recipes?.some(recipe=>Object.entries(recipe).every(([id,quantity])=>(stock[+id]?.stock??0)>=quantity));
}
export function voyageSources(s:State):Burg[]{return pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===s.i&&boatReady(b));}
let cache:{world:typeof pack;revision:number;source:number;state:number;range:number;destinations:Map<number,number>}|undefined;
export function voyageReach(s:State,b:Burg):Map<number,number>{
  const range=voyageRange(b);
  if(cache?.world===pack&&cache.revision===Pack.revision&&cache.source===b.i&&cache.state===s.i&&cache.range===range)return cache.destinations;
  const edges=new Map<number,Set<number>>();
  for(const river of pack.rivers){const cells=river.cells??[];for(let k=1;k<cells.length;k++){
    const a=cells[k-1],z=cells[k];if(a<0||z<0)continue;
    if(!edges.has(a))edges.set(a,new Set());if(!edges.has(z))edges.set(z,new Set());edges.get(a)!.add(z);edges.get(z)!.add(a);
  }}
  const destinations=waterReach(b.cell,range,i=>pack.cells.c[i],water,i=>[...(edges.get(i)??[])],i=>Rivers.isNavigable(i)&&(!pack.cells.state[i]||pack.cells.state[i]===s.i));
  cache={world:pack,revision:Pack.revision,source:b.i,state:s.i,range,destinations};return destinations;
}
export function voyageSite(s:State,b:Burg|undefined,i:number):number|undefined{
  if(!b?.i||b.removed||b.state!==s.i||!boatReady(b)||water(i)||pack.cells.state[i]||pack.cells.burg[i]||!waterAccess(i))return;
  if(pack.cells.pop[i]<=0&&pack.cells.s[i]<=0&&!pack.cells.good[i])return;
  if(pack.cells.c[i].some(j=>pack.cells.burg[j]))return;
  return voyageReach(s,b).get(i);
}
export function establishOutpost(c:Campaign,s:State,b:Burg|undefined,i:number):number{
  const cost=voyageCost(),n=nation(c,s.i);
  if(voyageSite(s,b,i)===undefined||!b)throw Error("Choose an eligible shore reachable from your boatbuilding settlement.");
  if(n.gold<cost)throw Error("Not enough gold to commission the expedition.");
  if(!pack.cells.culture[i]&&b.culture)Cultures.setCells(b.culture,[i]);
  const [x,y]=pack.cells.p[i],id=Burgs.add(x,y);
  States.setCells(s.i,[i]);n.gold-=cost;return id;
}
