import { describe, expect, it } from "vitest";
import { canConclude,createOpportunity,director,progressTask,reconcileProgress,selectFeatured,type Facts } from "./director";
import { advanceClock,newCampaign,pathBetween } from "./rules";
const fact=(id:number):Facts=>({id,frontier:4,empty:6,market:1,recruit:true,develop:3,rebels:1,cede:0,prosperity:.5,stability:.5,food:true,building:true});
describe("historical director",()=>{
  it("avoids immediate repeats and supports a fixed ruler",()=>{
    const c=newCampaign(10,"test");const world=[fact(1),fact(2),fact(3)];let last=0;
    for(let i=0;i<40;i++){const f=selectFeatured(c,world)!;expect(f.id).not.toBe(last);last=f.id;advanceClock(c);}
    director(c).mode="ruler";director(c).ruler=2;expect(selectFeatured(c,world)?.id).toBe(2);
  });
  it("only offers possible resource-gated actions",()=>{
    const c=newCampaign(10,"test"),f={...fact(1),food:false,building:false,recruit:false,frontier:0,rebels:0};
    for(let i=0;i<20;i++)expect(createOpportunity(c,f).tasks.map(t=>t.kind)).toEqual(["develop"]);
  });
  it("enforces task minima and limits",()=>{
    const t={kind:"expand" as const,min:1,max:3,done:0};
    const o={state:1,title:"test",description:"",tasks:[t]};
    expect(canConclude(o)).toBe(false);progressTask(t,1);expect(canConclude(o)).toBe(true);expect(()=>progressTask(t,3)).toThrow();
  });
});

it("counts native changes up to the event limit without restricting the map",()=>{const t={kind:"expand" as const,min:0,max:7,done:0};reconcileProgress(t,400);expect(t.done).toBe(7);reconcileProgress(t,2);expect(t.done).toBe(2);});

it("connects only legal waypoints and rejects disconnected targets",()=>{const edges=[[1,2],[0,3],[0,3],[1,2]];expect(pathBetween(0,3,i=>edges[i],i=>i!==1)).toEqual([0,2,3]);expect(pathBetween(0,3,i=>edges[i],i=>i!==1&&i!==2)).toEqual([]);});
it("migration can be offered even without a frontier",()=>{const c=newCampaign(0,"migration");const f={...fact(1),frontier:0,empty:0,market:0,recruit:false,develop:0,rebels:0,cede:0,migration:true};expect(createOpportunity(c,f).tasks[0].kind).toBe("found");});
