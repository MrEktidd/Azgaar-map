import { describe,it,expect } from "vitest";
import { knownRadius,regionDistances,raidChance } from "./regional-rules";
import { director,rulerOpportunity,selectFeatured,type Facts } from "./director";
import { waterReach } from "./water-rules";
import { newCampaign,advanceClock } from "./rules";
describe("single kingdom campaigns",()=>{
  it("keeps control fixed and offers early expansion and levies",()=>{const c=newCampaign(0,"test");director(c).mode="ruler";director(c).ruler=1;
    const f:Facts={id:1,frontier:3,empty:0,market:0,recruit:true,develop:5,rebels:0,cede:0,prosperity:.5,stability:.5,food:true,building:false,land:5,migration:true};
    for(let i=0;i<20;i++){expect(selectFeatured(c,[f,{...f,id:2}])?.id).toBe(1);const tasks=rulerOpportunity(c,f,false).tasks.map(t=>t.kind);expect(tasks).toContain("expand");expect(tasks).toContain("recruit");expect(tasks).not.toContain("found");advanceClock(c);}
    expect(selectFeatured(c,[{...f,id:2}])).toBeUndefined();
  });
  it("limits local awareness to reachable cells and grows with technology",()=>{const a=[[1],[0,2],[1,3],[2,4],[3]];expect([...regionDistances([0],2,i=>a[i],()=>true).keys()]).toEqual([0,1,2]);expect([...regionDistances([0],5,i=>a[i],i=>i!==2).keys()]).toEqual([0,1]);expect(knownRadius(3)).toBeLessThan(knownRadius(60));});
  it("does not let an army of zero attack, and gives stronger armies better odds",()=>{expect(raidChance(0,10)).toBe(0);expect(raidChance(10,0)).toBe(1);expect(raidChance(20,10)).toBeGreaterThan(raidChance(10,20));});
});

it("water expeditions may land but cannot cross land between seas, and use navigable river edges",()=>{const edges=[[1],[0,2],[1,3],[2,4],[3,5],[4]],water=new Set([1,3]);const reach=waterReach(0,10,i=>edges[i],i=>water.has(i),()=>[],()=>false);expect(reach.get(2)).toBe(2);expect(reach.has(4)).toBe(false);const rivers=new Map([[1,[2]],[2,[1,3]],[3,[2]]]);const riverReach=waterReach(0,10,i=>edges[i],i=>water.has(i),i=>rivers.get(i)??[],i=>i===2);expect(riverReach.get(4)).toBe(4);expect(waterReach(0,1,i=>edges[i],i=>water.has(i),()=>[],()=>false).size).toBe(0);});
