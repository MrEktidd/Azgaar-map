import { Pack } from "@/model/graph/pack-generator";
import { validBurgPosition,repositionBurg } from "../burg-position";
const NS="http://www.w3.org/2000/svg";
type Drag={id:number;pointer:number;clientX:number;clientY:number;dx:number;dy:number;moved:boolean;x:number;y:number};
export function installBurgDrag(enabled:()=>boolean,changed:(message:string)=>void):void{
  let drag:Drag|undefined,suppress=false;
  const mapPoint=(e:PointerEvent)=>{const matrix=document.querySelector<SVGGElement>("#viewbox")?.getScreenCTM();return matrix?new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()):undefined;};
  const clear=()=>{drag=undefined;document.getElementById("empires-burg-drag")?.remove();document.body.classList.remove("empires-burg-dragging");};
  document.addEventListener("pointerdown",e=>{
    suppress=false;if(!enabled()||e.button!==0||!(e.target instanceof Element))return;
    const icon=e.target.closest<SVGElement>("#burgIcons use[id^='burg'][data-id]");if(!icon)return;
    const id=Number(icon.dataset.id),b=pack.burgs[id],p=mapPoint(e);if(!b?.i||b.removed||!p)return;
    drag={id,pointer:e.pointerId,clientX:e.clientX,clientY:e.clientY,dx:b.x-p.x,dy:b.y-p.y,moved:false,x:b.x,y:b.y};
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  document.addEventListener("pointermove",e=>{
    const d=drag;if(!d||d.pointer!==e.pointerId)return;
    if(!enabled()){clear();return;}
    if(!d.moved&&Math.hypot(e.clientX-d.clientX,e.clientY-d.clientY)<4)return;
    const p=mapPoint(e),b=pack.burgs[d.id],view=document.getElementById("viewbox");if(!p||!view||!b?.i||b.removed){clear();return;}
    d.moved=true;d.x=p.x+d.dx;d.y=p.y+d.dy;document.body.classList.add("empires-burg-dragging");
    document.getElementById("empires-burg-drag")?.remove();
    const g=document.createElementNS(NS,"g");g.id="empires-burg-drag";g.setAttribute("pointer-events","none");
    const valid=validBurgPosition(b,d.x,d.y),color=valid?"#58ba76":"#db514a";
    const boundary=document.createElementNS(NS,"polygon");boundary.setAttribute("points",Pack.getPolygon(b.cell).map(p=>p.join(",")).join(" "));boundary.setAttribute("fill",color);boundary.setAttribute("fill-opacity",".15");boundary.setAttribute("stroke",color);boundary.setAttribute("stroke-width","2");boundary.setAttribute("vector-effect","non-scaling-stroke");g.append(boundary);
    const marker=document.createElementNS(NS,"circle");marker.setAttribute("cx",String(d.x));marker.setAttribute("cy",String(d.y));marker.setAttribute("r","2");marker.setAttribute("fill",color);marker.setAttribute("stroke","white");marker.setAttribute("stroke-width","1.5");marker.setAttribute("vector-effect","non-scaling-stroke");g.append(marker);view.append(g);
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  document.addEventListener("pointerup",e=>{
    const d=drag;if(!d||d.pointer!==e.pointerId)return;clear();if(!d.moved)return;
    suppress=true;e.preventDefault();e.stopImmediatePropagation();
    if(!enabled())return;
    try{const p=mapPoint(e);if(!p)throw Error("Drop the burg inside its original cell.");repositionBurg(d.id,p.x+d.dx,p.y+d.dy);changed("Settlement position adjusted; no yearly action spent.");}
    catch(error){changed(error instanceof Error?error.message:String(error));}
  },true);
  document.addEventListener("click",e=>{if(suppress){suppress=false;e.preventDefault();e.stopImmediatePropagation();}},true);
  document.addEventListener("pointercancel",clear,true);window.addEventListener("blur",clear);
  window.addEventListener("map:generated",clear);
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&drag){suppress=drag.moved;clear();}},true);
}
