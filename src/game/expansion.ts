import { nation,spendAction,type Campaign } from "./rules";

/** One paid authorization per batch, independent of the number of brush clicks. */
export type ClaimAllowance={turn:number;total:number;remaining:number};
export function claimCapacity(people:number,land:number):number{
  return Math.max(5,Math.min(15,Math.round(3+Math.sqrt(Math.max(0,people))/30+(land<10?3:0))));
}
export function currentAllowance(c:Campaign,id:number):ClaimAllowance|undefined{
  const a=c.nations[id]?.claim;
  return a?.turn===c.turn&&Number.isInteger(a.total)&&a.total>=5&&a.total<=15&&Number.isInteger(a.remaining)&&a.remaining>0&&a.remaining<=a.total?a:undefined;
}
export function openAllowance(c:Campaign,id:number,capacity:number,hasFrontier:boolean):ClaimAllowance{
  if(!hasFrontier)throw Error("No reachable neutral frontier. Expand through conquest or develop your existing land.");
  const existing=currentAllowance(c,id);if(existing)return existing;
  if(!Number.isInteger(capacity)||capacity<5||capacity>15)throw Error("Invalid claim capacity");
  spendAction(c,id);
  return nation(c,id).claim={turn:c.turn,total:capacity,remaining:capacity};
}
export function useAllowance(c:Campaign,id:number,count:number):void{
  const a=currentAllowance(c,id);
  if(!a||!Number.isInteger(count)||count<1||count>a.remaining)throw Error("Claim exceeds the paid allowance.");
  a.remaining-=count;
}
export function hasNeutralFrontier(id:number,cells:Iterable<number>,owner:(i:number)=>number,land:(i:number)=>boolean,neighbors:(i:number)=>readonly number[]):boolean{
  for(const i of cells)if(owner(i)===id&&land(i)&&neighbors(i).some(j=>land(j)&&owner(j)===0))return true;
  return false;
}
