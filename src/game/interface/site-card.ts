// Cursor-following, non-interactive site card. Native theme tokens and icons only.
import { Goods } from "@/model/economy/goods-generator";
import { Icons } from "@/model/icons";
import { readSite, type PlacementContext, type SiteGood } from "./site-data";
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
function goodIcon(good:SiteGood["good"]):SVGSVGElement{
  const svg=document.createElementNS(svgNS,"svg");svg.setAttribute("viewBox","0 0 100 100");svg.setAttribute("aria-hidden","true");
  const circle=document.createElementNS(svgNS,"circle");circle.setAttribute("cx","50");circle.setAttribute("cy","50");circle.setAttribute("r","42");circle.setAttribute("fill",good.color);circle.setAttribute("stroke",Goods.getStroke(good.color));
  const use=document.createElementNS(svgNS,"use");use.setAttribute("href",Icons.href(good.icon));use.setAttribute("x","10");use.setAttribute("y","10");use.setAttribute("width","80");use.setAttribute("height","80");
  svg.append(circle,use);return svg;
}
function goodsItem(g:SiteGood){const item=el("div","","em-site-good");item.append(goodIcon(g.good),el("span",g.good.name),el("strong",String(g.quantity)+(g.good.unit?" "+g.good.unit:"")));return item;}
function mount(){if(card)return card;card=el("aside","","em-site-card");card.id="empires-site-card";card.setAttribute("role","tooltip");card.setAttribute("aria-label","Settlement site information");card.hidden=true;document.body.append(card);return card;}
function rebuild(i:number,context:PlacementContext){
  const p=mount(),s=readSite(i,context);
  p.replaceChildren();p.dataset.cell=String(i);p.dataset.valid=String(s.valid);
  const head=el("header","","em-site-head");
  const label=el("div");label.append(el("small",context.tool==="found"?(context.setup?"CAPITAL LOCATION":"EXPEDITION SITE"):"SETTLEMENT SITE"),el("h2",s.settlement||s.biome+" · Cell "+i));
  const score=el("div","","em-site-score");score.append(el("small","Suitability"),el("strong",s.score===null?"—":String(s.score)));
  head.append(label,score);p.append(head);
  const verdict=el("div","","em-site-verdict");verdict.append(icon(s.valid?"ok-circled":"cancel-circled"),el("strong",s.valid?"Valid site":"Invalid site"),el("span",s.reason));p.append(verdict);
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
export function showSiteCard(i:number,context:PlacementContext,x:number,y:number):void{
  const p=mount(),key=[i,context.tool,context.state,context.valid,context.minimumLand,context.setup].join(":");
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
