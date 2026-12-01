import { describe,it,expect } from "vitest";
import { newCampaign,nation,creditTurn,advanceClock } from "./rules";
import { claimCapacity,currentAllowance,openAllowance,useAllowance,hasNeutralFrontier } from "./expansion";
describe("paid expansion allowances",()=>{
  it("always grants between five and fifteen cells based on population",()=>{expect(claimCapacity(0,100)).toBe(5);expect(claimCapacity(0,1)).toBe(6);expect(claimCapacity(1000000,100)).toBe(15);});
  it("charges once, supports multiple strokes and persists when reselected or saved",()=>{const c=newCampaign(0,"claim");expect(openAllowance(c,1,10,true).remaining).toBe(10);expect(nation(c,1).ap).toBe(2);useAllowance(c,1,3);useAllowance(c,1,1);const saved=JSON.parse(JSON.stringify(c));expect(openAllowance(saved,1,15,true).remaining).toBe(6);expect(nation(saved,1).ap).toBe(2);useAllowance(saved,1,6);expect(currentAllowance(saved,1)).toBeUndefined();openAllowance(saved,1,5,true);expect(nation(saved,1).ap).toBe(1);});
  it("can use the final paid allowance at zero moves, but cannot open another",()=>{const c=newCampaign(0,"last");nation(c,1).ap=1;openAllowance(c,1,5,true);expect(nation(c,1).ap).toBe(0);useAllowance(c,1,5);expect(()=>openAllowance(c,1,5,true)).toThrow();});
  it("cannot claim without neutral land or beyond remaining quota",()=>{const c=newCampaign(0,"blocked");expect(()=>openAllowance(c,1,8,false)).toThrow();expect(nation(c,1).ap).toBe(3);openAllowance(c,1,8,true);expect(()=>useAllowance(c,1,9)).toThrow();expect(currentAllowance(c,1)?.remaining).toBe(8);});
  it("expires on a new year and is isolated per nation",()=>{const c=newCampaign(0,"expiry");openAllowance(c,1,5,true);expect(currentAllowance(c,2)).toBeUndefined();creditTurn(c,1,0);advanceClock(c);expect(currentAllowance(c,1)).toBeUndefined();expect(nation(c,1).ap).toBe(3);});
  it("does not cross water or foreign borders on a fully claimed map",()=>{const owners=[1,2,0],links=[[1,2],[0],[0]];expect(hasNeutralFrontier(1,[0,1,2],i=>owners[i],i=>i!==2,i=>links[i])).toBe(false);expect(hasNeutralFrontier(1,[0,1,2],i=>owners[i],()=>true,i=>links[i])).toBe(true);});
});
