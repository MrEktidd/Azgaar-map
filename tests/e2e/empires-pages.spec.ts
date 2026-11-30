import { test, expect } from "@playwright/test";
import { waitForMap } from "./wait-for-map";

test("Pages static files load the game, including on revisit", async ({ browser }) => {
  test.setTimeout(180_000);
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  const page=await context.newPage();
  const errors:string[]=[];
  page.on("response",r=>{if(r.status()>=400&&r.url().startsWith("http://127.0.0.1:4181/Azgaar-map/"))errors.push(r.status()+" "+r.url());});
  await page.addInitScript(()=>localStorage.setItem("version","99.0.0"));
  const html=await (await context.request.get("http://127.0.0.1:4181/Azgaar-map/?empires=1")).text();
  expect(html).toMatch(/Azgaar Empires v\d+\.\d+\.\d+ · (?:[a-f0-9]{7}|local)/);
  expect(html).not.toContain("%EMPIRES_RELEASE%");
  for(const suffix of ["?empires=1","?kingdomos=1","?empires=1&fresh=2"]){
    await page.goto("http://127.0.0.1:4181/Azgaar-map/"+suffix);
    await waitForMap(page,60000);
    await expect(page.locator("#versionText")).toHaveText("v1.160.0");
    const release=await page.locator("#empiresVersionText").textContent();
    expect(release).toMatch(/Azgaar Empires v\d+\.\d+\.\d+ · (?:[a-f0-9]{7}|local)/);
    await expect(page.locator(".ko-top")).toContainText(release!.replace("Azgaar Empires ",""));
    await expect(page.getByRole("button",{name:"Start fresh frontier"})).toBeVisible();
  }
  expect(errors).toEqual([]);
  await page.goto("http://127.0.0.1:4181/Azgaar-map/repair-loading.html");
  await expect(page.getByRole("button",{name:"Repair and launch"})).toBeVisible();
  await context.close();
});
