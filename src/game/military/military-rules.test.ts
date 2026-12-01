import { describe,it,expect } from "vitest";
import { cheapestPath,marchBudget,warScore,peaceCost } from "./military-rules";
describe("strategic military rules",()=>{
  const edges=[[1,2],[0,3],[0,3],[1,2,4],[3]];
  it("chooses a cheaper road route rather than the first neighbor",()=>{const p=cheapestPath(0,3,i=>edges[i],()=>true,(a,b)=>a===1||b===1?10:1);expect(p).toEqual({cells:[0,2,3],cost:2});});
  it("never crosses a prohibited cell or exceeds its search budget",()=>{expect(cheapestPath(0,4,i=>edges[i],i=>i!==3,()=>1)).toBeNull();expect(cheapestPath(0,4,i=>edges[i],()=>true,()=>1,2)).toBeNull();});
  it("allows a trapped army to move out of its starting cell",()=>{expect(cheapestPath(0,3,i=>edges[i],i=>i!==0,()=>1)?.cells).toEqual([0,1,3]);});
  it("uses slowest unit and reduced supplies for seasonal budgets",()=>{expect(marchBudget(4,1)).toBe(3840);expect(marchBudget(4,.55)).toBeLessThan(marchBudget(4,1));expect(marchBudget(0,1)).toBe(0);});
  it("balances occupied cells, settlements, battle wins and losses with bounded score",()=>{expect(warScore(2,1,1,0)).toBe(30);expect(warScore(-2,-1,0,1)).toBe(-30);expect(warScore(500,20,10,0)).toBe(100);expect(peaceCost(2,1,25)).toBe(25);});
});
