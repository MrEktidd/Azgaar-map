import { describe,it,expect } from "vitest";
import { positionCard } from "./site-position";
describe("site tooltip position",()=>{
 const bounds={left:0,top:40,right:1280,bottom:660};
 it("stays in the map workspace and away from the cursor",()=>{
  for(const [x,y] of [[4,42],[1276,42],[1276,658],[4,658],[640,330]]){
   const p=positionCard(x,y,320,390,bounds);
   expect(p.left).toBeGreaterThanOrEqual(0);expect(p.top).toBeGreaterThanOrEqual(40);
   expect(p.left+320).toBeLessThanOrEqual(1280);expect(p.top+390).toBeLessThanOrEqual(660);
   expect(x<p.left||x>p.left+320||y<p.top||y>p.top+390).toBe(true);
  }
 });
 it("prefers the clear side when the native menu is in the way",()=>{
  const p=positionCard(410,180,300,320,bounds,[{left:0,top:40,right:400,bottom:600}]);
  expect(p.left).toBeGreaterThan(410);
 });
});
