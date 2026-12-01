import { Pack } from "@/model/graph/pack-generator";
import { Burgs,type Burg } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { Layers } from "@/renderers/layers";

const near=(x:number,y:number,bx:number,by:number)=>Math.hypot(x-bx,y-by)<.05;
export function validBurgPosition(b:Burg,x:number,y:number):boolean{
  try{return Pack.requireCell(Math.round(x*100)/100,Math.round(y*100)/100)===b.cell&&pack.cells.h[b.cell]>=20;}catch{return false;}
}
/** Cartographic adjustment only: no new burg, route, development, or ownership change. */
export function repositionBurg(id:number,x:number,y:number):void{
  const b=pack.burgs[id];if(!b?.i||b.removed||!validBurgPosition(b,x,y))throw Error("A burg must stay inside its original land cell.");
  const oldX=b.x,oldY=b.y;Burgs.reposition(id,x,y);
  // Move route vertices actually anchored to the old burg point, not unrelated river geometry.
  for(const route of pack.routes)for(const point of route.points)if(point[2]===b.cell&&near(point[0],point[1],oldX,oldY)){point[0]=b.x;point[1]=b.y;}
  for(const state of pack.states)if(state?.i&&!state.removed)for(const reg of state.military??[]){
    if(reg.cell===b.cell&&near(reg.bx,reg.by,oldX,oldY))Military.setBase(state.i,reg.i,b.x,b.y);
    if(near(reg.x,reg.y,oldX,oldY))Military.move(state.i,reg.i,b.x,b.y);
  }
  Pack.markChanged();Layers.draw("burgIcons","labels","routes","military","markets","trade","goods");
}
