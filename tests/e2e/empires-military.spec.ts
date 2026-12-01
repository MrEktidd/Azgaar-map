import { expect,test } from "@playwright/test";
import { waitForMap } from "./wait-for-map";
import fs from "node:fs/promises";
test("strategic warfare: local engagements, persistent orders, occupation and peace",async({page})=>{
  test.setTimeout(180_000);page.setDefaultTimeout(15000);page.on("dialog",d=>d.accept());
  await page.goto((process.env.KINGDOMOS_PAGES?"/Azgaar-map/":"/Fantasy-Map-Generator/")+"?empires=1&seed=911449687");
  await waitForMap(page);
  await page.getByRole("button",{name:"Start fresh frontier"}).click();
  // Make a deterministic two-sided fixture on real native terrain. All subsequent operations use gameplay UI.
  const fixture=await page.evaluate(()=>{
    const f=(window as any).FMG,{cells}=pack;
    const legal=(i:number)=>cells.h[i]>=20&&cells.culture[i]>0&&cells.pop[i]>0;
    let home=-1,front=-1,capital=-1,remote=-1;
    for(const i of cells.i){
      if(!legal(i))continue;
      for(const j of cells.c[i]){
        if(!legal(j))continue;
        const cap=cells.c[j].find(k=>k!==i&&!cells.c[i].includes(k)&&legal(k));if(cap===undefined)continue;
        const far=Array.from(cells.i).find(k=>legal(k)&&k!==i&&k!==j&&k!==cap&&!cells.c[j].includes(k)&&cells.f[k]===cells.f[j]);
        if(far===undefined)continue;
        home=i;front=j;capital=cap;remote=far;break;
      }
      if(home>=0)break;
    }
    if(home<0)throw Error("No valid land fixture");
    const player=f.States.add(...cells.p[home]),enemy=f.States.add(...cells.p[capital]);
    f.States.rename(player,"Westmarch");f.States.rename(enemy,"Eastmarch");
    f.States.setCells(enemy,[front,remote]);f.States.setRelation(player,enemy,"Rival");
    // Small travel scale keeps this adjacent engagement within a season.
    f.options.map.units.distance.scale=1;
    const unit=f.options.map.military.units.find((u:{type:string})=>u.type==="levies").name;
    const army=f.Military.add(player,...cells.p[home]),defender=f.Military.add(enemy,...cells.p[front]),reserve=f.Military.add(enemy,...cells.p[remote]);
    f.Military.setUnits(player,army,{[unit]:180});f.Military.setUnits(enemy,defender,{[unit]:35});f.Military.setUnits(enemy,reserve,{[unit]:90});
    f.Layers.show("states","borders","military","burgIcons");f.Layers.draw("states","borders","military","burgIcons","labels");
    return {player,enemy,home,front,capital,remote,army,defender,reserve,unit};
  });
  await page.getByRole("button",{name:"Inspect / pan",exact:true}).click();
  await page.locator(".ko-info select").first().selectOption(String(fixture.player),{timeout:10000});
  await page.getByRole("button",{name:"Skip remaining setup"}).click();
  await page.getByRole("button",{name:"Military",exact:true}).click();
  const panel=page.locator(".ko-military");await expect(panel.getByRole("heading",{name:"Westmarch · Military"})).toBeVisible();
  await panel.getByLabel("Opponent").selectOption(String(fixture.enemy));
  await panel.getByRole("button",{name:"Declare war",exact:true}).click();
  await expect(panel).toContainText("War score:");
  // Select own regiment from the list. Map target is the defended non-capital border.
  await panel.locator(".ko-regiment input[type=checkbox]").first().check();
  await panel.getByRole("button",{name:"Occupy",exact:true}).click();
  const clickCell=async(i:number)=>{
    const p=await page.evaluate(i=>{const [x,y]=pack.cells.p[i];(window as any).FMG.zoomTo(x,y,6,0);const p=new DOMPoint(x,y).matrixTransform(document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!);return {x:p.x,y:p.y};},i);
    await page.mouse.click(p.x,p.y);
  };
  await clickCell(fixture.front);await expect(panel.locator(".ko-order-draft")).toContainText("marching days");
  await expect(page.locator("#empires-order-paths polyline")).toHaveCount(1);
  await panel.getByRole("button",{name:"Confirm order (1 move)",exact:true}).click();
  await expect(panel).toContainText("2 / 3 yearly moves");
  // Save before movement; the native coordinates must remain at the starting cell.
  await page.getByRole("button",{name:"Campaign",exact:true}).click();
  const dl=page.waitForEvent("download");await page.getByRole("button",{name:"Save campaign",exact:true}).click();
  const saved=JSON.parse(await fs.readFile((await (await dl).path())!,"utf8"));
  expect(saved.campaign.military.orders).toEqual(expect.arrayContaining([expect.objectContaining({state:fixture.player,regiment:fixture.army,kind:"occupy",destination:fixture.front})]));
  expect(saved.campaign.nations[fixture.player].ap).toBe(2);
  // Freeze new enemy recruitment/orders for the first encounter, to isolate local-participant assertions.
  saved.campaign.nations[fixture.enemy].ap=0;
  const chooser=page.waitForEvent("filechooser");await page.getByRole("button",{name:"Load campaign",exact:true}).click();
  await (await chooser).setFiles({name:"military.kingdom.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(saved))});
  await expect(page.getByText("Campaign restored.",{exact:true})).toBeVisible({timeout:60000});
  await page.getByRole("button",{name:"Military",exact:true}).click({timeout:60000});
  await expect(panel).toContainText("occupy →");
  await expect(panel).toContainText("2 / 3 yearly moves");
  await page.getByRole("button",{name:"Advance turn",exact:true}).click();
  await expect(panel.getByRole("heading",{name:"Battle reports"})).toBeVisible({timeout:60000});
  const battle=await page.evaluate(({player,enemy,reserve})=>{
    const b=pack.events.filter(e=>e.type==="battle"&&e.attackers.includes(player)&&e.defenders.includes(enemy)).at(-1);
    const r=pack.states[enemy].military!.find(r=>r.i===reserve)!;
    return {cell:b?.type==="battle"?b.cell:undefined,refs:b?.type==="battle"?b.regiments:undefined,reserve:(window as any).FMG.Military.getTroops(r.a)};
  },fixture);
  expect(battle.cell).toBe(fixture.front);expect(battle.refs).toEqual(expect.arrayContaining([{state:fixture.player,i:fixture.army},{state:fixture.enemy,i:fixture.defender}]));
  expect(battle.refs).not.toContainEqual({state:fixture.enemy,i:fixture.reserve});expect(battle.reserve).toBe(90);
  const troops=await page.evaluate(()=>JSON.stringify(pack.states.map(s=>s.military?.map(r=>({i:r.i,u:r.u,a:r.a})))));
  await panel.getByRole("button",{name:"Watch battle",exact:true}).first().click();
  await expect(page.locator("#battleLayout.watching")).toBeVisible({timeout:60000});
  await page.locator("#battleCancel").click();
  expect(await page.evaluate(()=>JSON.stringify(pack.states.map(s=>s.military?.map(r=>({i:r.i,u:r.u,a:r.a})))))).toBe(troops);
  // Prepare an undefended objective to test occupation separately from the stochastic battle outcome.
  await page.evaluate(({player,enemy,army,home,unit})=>{
    const f=(window as any).FMG;for(const r of pack.states[enemy].military??[])f.Military.setUnits(enemy,r.i,Object.fromEntries(Object.keys(r.u).map(u=>[u,0])));
    f.Military.setUnits(player,army,{[unit]:180});f.Military.move(player,army,...pack.cells.p[home]);f.Layers.draw("military");
  },fixture);
  await page.getByRole("button",{name:"History",exact:true}).click();
  await page.getByRole("button",{name:"Sync tasks",exact:true}).click();
  await page.getByRole("button",{name:"Military",exact:true}).click();
  const pick=panel.locator(".ko-regiment input[type=checkbox]").first();await pick.check();
  await panel.getByRole("button",{name:"Occupy",exact:true}).click();await clickCell(fixture.front);
  await panel.getByRole("button",{name:"Confirm order (1 move)",exact:true}).click();
  await page.getByRole("button",{name:"Advance turn",exact:true}).click();
  await expect(page.locator('#empires-occupation [data-cell="'+fixture.front+'"]')).toHaveCount(1);
  expect(await page.evaluate(i=>pack.cells.state[i],fixture.front)).toBe(fixture.enemy);
  await panel.getByLabel("Opponent").selectOption(String(fixture.enemy));
  await panel.getByRole("button",{name:"Annex occupied frontier & make peace",exact:true}).click();
  await expect.poll(()=>page.evaluate(i=>pack.cells.state[i],fixture.front)).toBe(fixture.player);
  await expect(page.locator('#empires-occupation [data-cell="'+fixture.front+'"]')).toHaveCount(0);
  expect(await page.evaluate(({enemy,player})=>pack.states[player].diplomacy?.[enemy],fixture)).toBe("Neutral");
});
