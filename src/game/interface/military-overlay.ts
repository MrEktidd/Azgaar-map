import { Pack } from "@/model/graph/pack-generator";
import type { Campaign } from "../rules";
const NS="http://www.w3.org/2000/svg";
function group(id:string):SVGGElement|undefined{
  document.getElementById(id)?.remove();
  const view=document.getElementById("viewbox");if(!view)return;
  const g=document.createElementNS(NS,"g");g.id=id;g.setAttribute("pointer-events","none");view.append(g);return g;
}
export function drawOccupation(c:Campaign|null,visible:boolean):void{
  document.getElementById("empires-occupation")?.remove();if(!c||!visible||!c.military?.occupations.length)return;
  const g=group("empires-occupation");if(!g)return;
  const defs=document.createElementNS(NS,"defs");g.append(defs);
  const patterns=new Set<number>();
  for(const o of c.military.occupations){
    if(pack.cells.state[o.cell]!==o.owner||pack.states[o.occupier]?.removed)continue;
    const color=pack.states[o.occupier]?.color??"#555";
    if(!patterns.has(o.occupier)){patterns.add(o.occupier);const p=document.createElementNS(NS,"pattern");p.id="empires-occupied-"+o.occupier;p.setAttribute("patternUnits","userSpaceOnUse");p.setAttribute("width","6");p.setAttribute("height","6");p.setAttribute("patternTransform","rotate(35)");const line=document.createElementNS(NS,"rect");line.setAttribute("width","2.5");line.setAttribute("height","6");line.setAttribute("fill",color);p.append(line);defs.append(p);}
    const poly=document.createElementNS(NS,"polygon");poly.dataset.cell=String(o.cell);poly.dataset.occupier=String(o.occupier);poly.setAttribute("points",Pack.getPolygon(o.cell).map(p=>p.join(",")).join(" "));poly.setAttribute("fill","url(#empires-occupied-"+o.occupier+")");poly.setAttribute("stroke",color);poly.setAttribute("stroke-width","1.5");poly.setAttribute("vector-effect","non-scaling-stroke");g.append(poly);
  }
}
export function drawOrderPaths(paths:readonly number[][]):void{
  const g=group("empires-order-paths");if(!g)return;
  for(const path of paths){if(!path.length)continue;
    const line=document.createElementNS(NS,"polyline");line.setAttribute("points",path.map(i=>pack.cells.p[i].join(",")).join(" "));line.setAttribute("fill","none");line.setAttribute("stroke","#ebc45a");line.setAttribute("stroke-width","3");line.setAttribute("stroke-dasharray","6 4");line.setAttribute("vector-effect","non-scaling-stroke");g.append(line);
    const [x,y]=pack.cells.p[path[path.length-1]],target=document.createElementNS(NS,"circle");target.setAttribute("cx",String(x));target.setAttribute("cy",String(y));target.setAttribute("r","3");target.setAttribute("fill","#ebc45a");target.setAttribute("stroke","#3c3020");g.append(target);
  }
}
export function clearOrderPaths(){document.getElementById("empires-order-paths")?.remove();}
