import { describe,expect,it } from "vitest";
import { crossedThreshold,nextDevelopment,nextEra } from "./development-rules";
describe("single cell development",()=>{
  it("gives two points without exceeding the native maximum",()=>{expect(nextDevelopment(3)).toBe(5);expect(nextDevelopment(5)).toBe(7);expect(nextDevelopment(99)).toBe(100);expect(nextDevelopment(100)).toBe(100);});
  it("uses the live era thresholds and detects only newly crossed requirements",()=>{const eras=[{level:12,name:"Bronze"},{level:6,name:"Neolithic"},{level:3,name:"Mesolithic"}];expect(nextEra(5,eras)?.name).toBe("Neolithic");expect(nextEra(12,eras)).toBeUndefined();expect(crossedThreshold(5,7,6)).toBe(true);expect(crossedThreshold(5,7,5)).toBe(false);expect(crossedThreshold(5,7,9)).toBe(false);});
});
