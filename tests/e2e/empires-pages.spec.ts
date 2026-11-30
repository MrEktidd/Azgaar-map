import { test, expect } from "@playwright/test";
import { waitForMap } from "./wait-for-map";

test("Pages static files load the game, including on revisit", async ({ browser }) => {
  test.setTimeout(180_000);
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  const page=await context.newPage();
  const errors:string[]=[];
  page.on("response",r=>{if(r.status()>=400&&r.url().startsWith("http://127.0.0.1:4181/Azgaar-map/"))errors.push(r.status()+" "+r.url());});
  await page.addInitScript(()=>localStorage.setItem("version","99.0.0"));
  for(const suffix of ["?empires=1","?kingdomos=1","?empires=1&fresh=2"]){
    await page.goto("http://127.0.0.1:4181/Azgaar-map/"+suffix);
    await waitForMap(page,60000);
    await expect(page.locator("#versionText")).toHaveText("v1.160.0");
    await expect(page.getByRole("button",{name:"Start fresh frontier"})).toBeVisible();
  }
  expect(errors).toEqual([]);
  await page.goto("http://127.0.0.1:4181/Azgaar-map/repair-loading.html");
  await expect(page.getByRole("button",{name:"Repair and launch"})).toBeVisible();
  await context.close();
});
