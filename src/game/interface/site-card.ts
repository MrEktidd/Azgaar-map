// Cursor-following, non-interactive site card. Native theme tokens and icons only.
import { Development } from "@/model/society/development-generator";
import { Goods } from "@/model/economy/goods-generator";
import { Icons } from "@/model/icons";
import { readSite, type PlacementContext, type SiteGood } from "./site-data";
import { claimDetails, formatQuantity } from "../economy-intel";
import { recruitmentOptions } from "../world-simulation";
import { Accounts } from "@/model/economy/accounts";
import { Military } from "@/model/political/military-generator";
import { readDevelopment } from "./development-data";
import { positionCard } from "./site-position";
import "./site-card.css";

let card:HTMLElement|undefined,lastKey="",shown=false;
const svgNS="http://www.w3.org/2000/svg";
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text="",cls=""):HTMLElementTagNameMap[K]{
  const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node;
}
function icon(name:string){const node=el("span","","icon-"+name);node.setAttribute("aria-hidden","true");return node;}
function title(parent:HTMLElement,name:string,glyph:string){const h=el("h3","","em-site-heading");h.append(icon(glyph),document.createTextNode(name));parent.append(h);}
function row(parent:HTMLElement,label:string,value:string){const item=el("div","","em-site-row");item.append(el("span",label),el("strong",value));parent.append(item);}
export function goodIcon(good:SiteGood["good"]):SVGSVGElement{
  const svg=document.createElementNS(svgNS,"svg");svg.setAttribute("viewBox","0 0 100 100");svg.setAttribute("aria-hidden","true");
  const circle=document.createElementNS(svgNS,"circle");circle.setAttribute("cx","50");circle.setAttribute("cy","50");circle.setAttribute("r","42");circle.setAttribute("fill",good.color);circle.setAttribute("stroke",Goods.getStroke(good.color));
  const use=document.createElementNS(svgNS,"use");use.setAttribute("href",Icons.href(good.icon));use.setAttribute("x","10");use.setAttribute("y","10");use.setAttribute("width","80");use.setAttribute("height","80");
  svg.append(circle,use);return svg;
}
function goodsItem(g:SiteGood){const item=el("div","","em-site-good");item.append(goodIcon(g.good),el("span",g.good.name),el("strong",String(g.quantity)+(g.good.unit?" "+g.good.unit:"")));return item;}
function mount(){if(card)return card;card=el("aside","","em-site-card");card.id="empires-site-card";card.setAttribute("role","tooltip");card.setAttribute("aria-label","Settlement site information");card.hidden=true;document.body.append(card);return card;}
function rebuild(i:number,context:PlacementContext){
  const p=mount();p.dataset.tool=context.tool;p.setAttribute("aria-label",context.tool==="develop"?"Cell development information":"Settlement site information");
  if(context.tool==="develop"){rebuildDevelopment(p,i,context);return;}
  if(context.tool==="paint"||context.tool==="recruit"){rebuildAction(p,i,context);return;}
  const s=readSite(i,context);
  p.replaceChildren();p.dataset.cell=String(i);p.dataset.valid=String(s.valid);
  const head=el("header","","em-site-head");
  const label=el("div");label.append(el("small",context.tool==="voyage"?"COASTAL EXPEDITION":context.tool==="found"?(context.setup?"CAPITAL LOCATION":"EXPEDITION SITE"):"SETTLEMENT SITE"),el("h2",s.settlement||s.biome+" · Cell "+i));
  const score=el("div","","em-site-score");score.append(el("small","Suitability"),el("strong",s.score===null?"—":String(s.score)));
  head.append(label,score);p.append(head);
  const verdict=el("div","","em-site-verdict");verdict.append(icon(s.valid?"ok-circled":"cancel-circled"),el("strong",s.valid?"Valid site":"Invalid site"),el("span",s.reason));p.append(verdict);
  if(context.tool==="voyage"){const section=el("section");title(section,"Expedition","flag");row(section,"Departure",context.voyageSource??"None");row(section,"Water steps",context.voyageDistance===undefined?"Unreachable":String(context.voyageDistance));row(section,"Cost",(context.voyageCost??0)+" G + 1 move");p.append(section);}
  if(!s.land){const section=el("section");title(section,"Geography","globe");row(section,"Biome",s.biome);row(section,"Height",s.height);p.append(section);return;}
  const grid=el("div","","em-site-grid");
  const economy=el("section","","em-site-economy");title(economy,"Resources & economy","hammer");
  const deposit=el("div","","em-site-deposit");deposit.append(el("span","Deposit"));
  if(s.deposit){const name=el("strong");name.append(goodIcon(s.deposit),document.createTextNode(s.deposit.name));deposit.append(name);}else deposit.append(el("strong","None"));economy.append(deposit);
  economy.append(el("small","Rural output / representative day","em-site-sub"));
  const goods=el("div","","em-site-goods");for(const g of s.production)goods.append(goodsItem(g));if(!s.production.length)goods.append(el("small","No recorded output"));economy.append(goods);
  grid.append(economy);
  const people=el("section");title(people,"Population & development","users");
  row(people,"Rural people",s.rural.toLocaleString());if(s.urban)row(people,"Urban people",s.urban.toLocaleString());
  row(people,"Development",String(s.development));row(people,"Era",s.era);grid.append(people);
  const geo=el("section");title(geo,"Geography","mountain");row(geo,"Biome",s.biome);row(geo,"Elevation",s.height);row(geo,"Temperature",s.temperature);row(geo,"Precipitation",s.precipitation);row(geo,"Water access",s.waterAccess);grid.append(geo);
  const society=el("section");title(society,"Society","flag");row(society,"State",s.state);row(society,"Culture",s.culture??"None");row(society,"Religion",s.religion??"None");if(s.province!=="None")row(society,"Province",s.province??"None");grid.append(society);
  const access=el("section","","em-site-access");title(access,"Settlement access","home");row(access,"Nearest burg",s.nearest??"None");grid.append(access);
  p.append(grid);
  const notes=el("div","","em-site-notes");
  if(s.advantages.length){const line=el("div");line.append(icon("ok"),el("span",s.advantages.join(" · ")));notes.append(line);}
  if(s.cautions.length){const line=el("div");line.append(icon("info-circled"),el("span",s.cautions.join(" · ")));notes.append(line);}
  if(notes.childElementCount)p.append(notes);
}
function DevelopmentEraStart(level:number):number{return Development.eras.reduce((start,e)=>e.level<=level?Math.max(start,e.level):start,0);}
function goodNames(goods:SiteGood["good"][],limit=5):HTMLElement{
  const list=el("div","","em-dev-unlocks");
  for(const good of goods.slice(0,limit)){const item=el("span");item.append(goodIcon(good),document.createTextNode(good.name));list.append(item);}
  if(goods.length>limit)list.append(el("small","+"+(goods.length-limit)+" more"));return list;
}
function rebuildDevelopment(p:HTMLElement,i:number,context:PlacementContext){
  const s=readDevelopment(i,context);
  p.replaceChildren();p.dataset.cell=String(i);p.dataset.valid=String(s.valid);
  p.dataset.currentLevel=String(s.level);p.dataset.nextLevel=String(s.next);
  const head=el("header","","em-site-head"),label=el("div");
  label.append(el("small","CELL DEVELOPMENT"),el("h2",s.settlement||s.biome+" · Cell "+i));
  const score=el("div","","em-site-score");score.append(el("small","Development"),el("strong",s.land?String(s.level):"—"));head.append(label,score);p.append(head);
  const verdict=el("div","","em-site-verdict");verdict.append(icon(s.valid?"ok-circled":"cancel-circled"),el("strong",s.valid?"Eligible for development":"Cannot develop"),el("span",s.reason));p.append(verdict);
  if(!s.land)return;
  const upgrade=el("section","","em-dev-upgrade");title(upgrade,"Development upgrade","chart-line");
  const compare=el("div","","em-dev-compare");
  const before=el("div"),after=el("div");before.append(el("small","Current"),el("strong",String(s.level)),el("span",s.era));
  after.append(el("small",s.valid?"After action":"Current"),el("strong",String(s.next)),el("span",s.futureEra));
  compare.append(before,el("span","→","em-dev-arrow"),after);upgrade.append(compare);
  if(s.milestone){const start=DevelopmentEraStart(s.level),span=Math.max(1,s.milestone.level-start);
    const progress=el("div","","em-dev-progress"),now=el("div","","em-dev-progress-now"),gain=el("div","","em-dev-progress-gain");
    now.style.width=Math.max(0,Math.min(100,(s.level-start)/span*100))+"%";gain.style.width=Math.max(0,Math.min(100,(s.next-start)/span*100))+"%";progress.append(gain,now);upgrade.append(progress);
    upgrade.append(el("small",s.milestone.name+" · level "+s.milestone.level+(s.next>=s.milestone.level?" · reached by this action":" · "+(s.milestone.level-s.next)+" points remaining after action")));
  }else upgrade.append(el("small","Final technological era"));
  p.append(upgrade);
  const econ=el("section","","em-dev-section");title(econ,"Economic impact","hammer");
  row(econ,"Productivity multiplier",s.productivityBefore.toFixed(2)+"× → "+s.productivityAfter.toFixed(2)+"×");
  if(s.deposit){const dep=el("div","","em-site-deposit"),name=el("strong");name.append(goodIcon(s.deposit),document.createTextNode(s.deposit.name));dep.append(el("span","Local deposit"),name);econ.append(dep);
    if(s.depositLevel>s.level)econ.append(el("small",s.depositLevel<=s.next?"Deposit technology unlocks with this action.":"Deposit technology requires level "+s.depositLevel+"."));
  }
  if(s.changes.length){econ.append(el("small","Projected rural output per day","em-site-sub"));for(const g of s.changes.slice(0,5)){
    const line=el("div","","em-site-good em-dev-output");line.append(goodIcon(g.good),el("span",g.good.name),el("strong",g.before+" → "+g.after));econ.append(line);
  }if(s.changes.length>5)econ.append(el("small","+"+(s.changes.length-5)+" more output gains"));}
  else econ.append(el("small","No immediate increase in recorded rural output."));
  if(s.industries.length){econ.append(el("small","New settlement industries (technology eligible)","em-site-sub"),goodNames(s.industries));}
  if(s.futureGoods.length){econ.append(el("small","Next local goods threshold · level "+s.upcoming,"em-site-sub"),goodNames(s.futureGoods));}
  p.append(econ);
  const contextBox=el("section","","em-dev-section");title(contextBox,"Local conditions","users");row(contextBox,"Rural people",s.rural.toLocaleString());if(s.urban)row(contextBox,"Urban people",s.urban.toLocaleString());
  row(contextBox,"State",s.state);row(contextBox,"Biome",s.biome);p.append(contextBox);
  const note=el("div","Forecast assumes unchanged population and local modifiers. Industries require inputs, workers and market access; economy refreshes separately.","em-site-notes");p.append(note);
}

function rebuildAction(p:HTMLElement,i:number,c:PlacementContext){
  p.replaceChildren();p.dataset.cell=String(i);p.dataset.valid=String(c.valid);
  const state=pack.states[c.state],head=el("header","","em-site-head"),heading=el("div");
  heading.append(el("small",c.tool==="paint"?"TERRITORIAL EXPANSION":"MILITARY RECRUITMENT"),el("h2",c.tool==="paint"?"Proposed land claim":pack.burgs[pack.cells.burg[i]]?.name||"Choose a settlement"));head.append(heading);p.append(head);
  const verdict=el("div","","em-site-verdict");verdict.append(icon(c.valid?"ok-circled":"cancel-circled"),el("strong",c.valid?"Eligible":"Unavailable"),el("span",c.valid?"Click to confirm":c.tool==="paint"?"Choose neutral land connected to your frontier.":"Choose an owned settlement and an affordable unit quantity."));p.append(verdict);
  const main=el("section","","em-dev-section");
  if(c.tool==="paint"){
    const cells=c.claim??[],a=claimDetails(cells);
    title(main,"Territory acquired","flag");row(main,"Land cells","+"+cells.length);row(main,"Population","+"+formatQuantity(Math.round(a.people)));row(main,"Allowance",c.remaining===undefined?"Free setup":Math.max(0,c.remaining-cells.length)+" / "+c.remaining+" remaining after claim");
    if(cells.length){row(main,"Avg. development",formatQuantity(a.development));row(main,"Culture",a.cultures.join(", "));row(main,"Religion",a.faiths.join(", "));
      title(main,"Resource deposits","hammer");if(!a.deposits.length)main.append(el("small","No deposits"));else for(const g of a.deposits.slice(0,6))main.append(goodsItem(g));
      title(main,"Local rural output / day","chart-line");if(!a.output.length)main.append(el("small","No recorded output at current technology"));else for(const g of a.output.slice(0,6))main.append(goodsItem({...g,quantity:Math.round(g.quantity*100)/100}));
      if(a.output.length>6)main.append(el("small","+"+(a.output.length-6)+" more goods"));
    }
    p.append(main,el("div","Local production potential, not guaranteed market sales. The highlighted cells are the exact proposed claim.","em-site-notes"));
  }else{
    const u=options.map.military.units.find(u=>u.name===c.unit),limit=state?.i?recruitmentOptions(state).find(v=>v.name===c.unit)?.count??0:0;
    title(main,"Recruitment capacity","users");row(main,"Unit",u?.name??"None");row(main,"Requested",String(c.count??0));row(main,"Available (equipped)",String(limit));row(main,"Affordable",String(c.affordable??limit));row(main,"Recruitment cost",String((c.unitCost??0)*(c.count??0))+" G + 1 move");
    const existing=state?.military?.find(r=>r.i===c.regiment);
    row(main,"Regiment",existing?.name??"New regiment");row(main,"Resulting troops",String(Military.getTroops(existing?.a??0)+(c.count??0)));
    if(u){title(main,"Unit characteristics","flag");row(main,"Attack / defence",u.attack+" / "+u.defense);row(main,"Speed",u.speed+" km/h");row(main,"Morale",String(u.morale));row(main,"Crew per unit",String(u.crew));
      title(main,"Equipment access (last run)","hammer");const used=Accounts.getConsumption(c.state);for(const id of u.goods??[]){const g=options.map.goods.find(g=>g.i===id);if(g)row(main,g.name,formatQuantity(used[id]||0)+" consumed/day");}if(!u.goods?.length)main.append(el("small","No manufactured equipment required."));
    }
    if(state?.i)row(main,"Current battle upkeep",formatQuantity(Military.getBattleUpkeep(state.i)*100)+"%");
    p.append(main,el("div","Capacity is based on national manpower and equipment from the last economy run. Future upkeep depends on taxes and supply.","em-site-notes"));
  }
}
export function showSiteCard(i:number,context:PlacementContext,x:number,y:number):void{
  const p=mount(),key=[i,context.tool,context.state,context.valid,context.minimumLand,context.setup,context.claim?.join(","),context.remaining,context.unit,context.count,context.regiment,context.affordable,context.voyageDistance,context.voyageSource].join(":");
  if(key!==lastKey){rebuild(i,context);lastKey=key;}
  p.hidden=false;shown=true;document.body.classList.add("empires-site-active");
  const header=document.querySelector(".ko-top")?.getBoundingClientRect();
  const footer=document.querySelector(".ko-turn")?.getBoundingClientRect();
  const bottom=Math.min(innerHeight,footer?.top??innerHeight);
  p.style.maxHeight=Math.max(80,bottom-(header?.bottom??0)-12)+"px";
  const size=p.getBoundingClientRect();
  const obstacles=["#optionsContainer",".ko-side"].flatMap(selector=>{
    const node=document.querySelector<HTMLElement>(selector);if(!node||getComputedStyle(node).display==="none"||Number(getComputedStyle(node).opacity)===0)return [];
    const rect=node.getBoundingClientRect();return rect.width&&rect.height?[rect]:[];
  });
  const pos=positionCard(x,y,size.width,size.height,{left:0,top:header?.bottom??0,right:innerWidth,bottom},obstacles);
  p.style.left=pos.left+"px";p.style.top=pos.top+"px";
}
export function hideSiteCard():void{
  if(!shown)return;
  if(card)card.hidden=true;shown=false;lastKey="";document.body.classList.remove("empires-site-active");
}
export const siteCardVisible=()=>shown;
