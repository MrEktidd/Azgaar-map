import { getIsolines } from "@/utils/path-utils";
const NS="http://www.w3.org/2000/svg";
export function clearNationHighlight():void{document.getElementById("empires-nation-highlight")?.remove();}
export function highlightNation(id:number):void{
  clearNationHighlight();
  const state=pack.states[id],view=document.getElementById("viewbox");
  if(!state?.i||state.removed||!view)return;
  const fill=getIsolines(pack,i=>pack.cells.state[i]===id?id:0,{fill:true,waterGap:false,halo:false})[id]?.fill;
  if(!fill)return;
  const group=document.createElementNS(NS,"g");group.id="empires-nation-highlight";group.setAttribute("pointer-events","none");
  const path=document.createElementNS(NS,"path");path.setAttribute("d",fill);path.setAttribute("fill",state.color??"#888");path.setAttribute("fill-opacity",".32");path.setAttribute("stroke","#171717");path.setAttribute("stroke-width","5");path.setAttribute("vector-effect","non-scaling-stroke");path.setAttribute("stroke-linejoin","round");group.append(path);
  const outline=path.cloneNode(false) as SVGPathElement;outline.setAttribute("fill","none");outline.setAttribute("stroke","#fff");outline.setAttribute("stroke-width","2");group.append(outline);view.append(group);
}
