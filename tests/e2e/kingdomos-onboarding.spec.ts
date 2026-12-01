import { expect, test } from "@playwright/test";
import { waitForMap } from "./wait-for-map";

test("guided frontier: capital, paint and settlement", async ({ page }) => {
  test.setTimeout(240_000);
  page.on("dialog", dialog => dialog.accept());
  const seed=process.env.EMPIRES_TEST_SEED;
  await page.goto((process.env.KINGDOMOS_PAGES?"/Azgaar-map/":"/Fantasy-Map-Generator/")+"?empires=1"+(seed?"&seed="+encodeURIComponent(seed):""));
  await waitForMap(page);
  console.log("Empires onboarding map seed:",await page.evaluate(()=>(window as any).FMG.options.map.seed));
  await page.getByRole("button", { name: "Start fresh frontier" }).click();
  await expect(page.getByRole("heading",{name:"Place a capital"})).toBeVisible();

  // Choose a viable founding region, not just the first visible land polygon.
  const capital = await page.evaluate(() => {
    const m = document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!;
    const { cells } = pack;
    for (const i of cells.i) {
      if (cells.h[i] < 20 || cells.state[i] || cells.c[i].filter(j=>cells.h[j]>=20).length < 4) continue;
      const nearby=new Set(cells.c[i]);
      const site=cells.c[i].flatMap(j=>cells.h[j]>=20?cells.c[j]:[]).find(j=>j!==i&&!nearby.has(j)&&cells.h[j]>=20&&!cells.state[j]&&(cells.pop[j]>0||cells.s[j]>0||cells.good[j]>0));
      if(site===undefined)continue;
      const connected=new Set<number>([i]);const queue=[i];
      for(let k=0;k<queue.length&&connected.size<24;k++)for(const j of cells.c[queue[k]])if(cells.h[j]>=20&&!cells.state[j]&&!connected.has(j)){connected.add(j);queue.push(j);}
      if(connected.size<24)continue;
      const [x,y] = cells.p[i];
      const p = new DOMPoint(x,y).matrixTransform(m);
      if (p.x > 240 && p.x < innerWidth - 300 && p.y > 150 && p.y < innerHeight - 300 && document.getElementById("map")?.contains(document.elementFromPoint(p.x,p.y))) return {x:p.x,y:p.y,site};
    }
    throw new Error("No suitable visible cell");
  });
  await page.getByRole("textbox",{name:"Nation name"}).fill("Tutorial Realm");
  await page.getByRole("textbox",{name:"Capital name"}).fill("Firsthold");
  await page.mouse.click(capital.x, capital.y);
  await expect(page.getByRole("heading",{name:"Paint your kingdom"})).toBeVisible();
  const state = await page.evaluate(()=>pack.states.find(s=>s.i&&!s.removed&&s.name==="Tutorial Realm")!.i);
  // The camera focuses on the capital. Clicking its border is valid, not only adjacent neutral land.
  const border = await page.evaluate(id=>{
    const [x,y] = pack.cells.p[pack.states[id].center];
    const p = new DOMPoint(x,y).matrixTransform(document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!);
    return {x:p.x,y:p.y};
  },state);
  await page.mouse.move(border.x-2,border.y-2);
  await page.mouse.move(border.x,border.y);
  await expect(page.locator("#ko-preview polygon").first()).toBeAttached();
  await page.mouse.click(border.x,border.y);
  await expect.poll(()=>page.evaluate(id=>pack.states[id].cells,state)).toBeGreaterThanOrEqual(4);
  // Claim toward a preselected viable site. The map may be a narrow coast or a
  // mountain region, so neither 10 arbitrary cells nor fixed screen margins are reliable.
  for(let attempt=0;attempt<16;attempt++){
    if(await page.getByRole("heading",{name:"Place a settlement"}).isVisible())break;
    const p=await page.evaluate(({id,site})=>{
      const {cells}=pack;
      const distance=new Map<number,number>([[site,0]]),queue=[site];
      for(let k=0;k<queue.length;k++){
        const i=queue[k];if(distance.get(i)!>=20)continue;
        for(const j of cells.c[i])if(cells.h[j]>=20&&(!cells.state[j]||cells.state[j]===id)&&!distance.has(j)){distance.set(j,distance.get(i)!+1);queue.push(j);}
      }
      const candidates=Array.from(cells.i).filter(i=>cells.h[i]>=20&&!cells.state[i]&&cells.c[i].some(j=>cells.state[j]===id));
      candidates.sort((a,b)=>(distance.get(a)??Infinity)-(distance.get(b)??Infinity));
      for(const i of candidates){
        const [x,y]=cells.p[i];(window as any).FMG.zoomTo(x,y,6,0);
        const p=new DOMPoint(x,y).matrixTransform(document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!);
        if(document.getElementById("map")?.contains(document.elementFromPoint(p.x,p.y)))return {x:p.x,y:p.y};
      }
      throw Error("No reachable clickable frontier");
    },{id:state,site:capital.site});
    const before=await page.evaluate(id=>pack.states[id].cells??0,state);
    await page.mouse.move(p.x,p.y);
    await expect(page.locator("#empires-site-card")).toContainText("Proposed land claim");
    await expect(page.locator("#empires-site-card")).toHaveAttribute("data-valid","true");
    await page.mouse.click(p.x,p.y);
    await expect.poll(()=>page.evaluate(id=>pack.states[id].cells,state)).toBeGreaterThan(before);
  }
  await expect.poll(()=>page.evaluate(id=>pack.states[id].cells,state)).toBeGreaterThanOrEqual(10);
  await expect(page.getByRole("heading",{name:"Place a settlement"})).toBeVisible();
  const settlement = await page.evaluate(id=>{
    const {cells}=pack;
    const eligible=Array.from(cells.i).filter(i=>cells.h[i]>=20&&cells.state[i]===id&&!cells.burg[i]&&!cells.c[i].some(j=>cells.burg[j])&&(cells.pop[i]>0||cells.s[i]>0||cells.good[i]>0));
    for(const i of eligible){
      const [x,y]=cells.p[i];(window as any).FMG.zoomTo(x,y,6,0);
      const p=new DOMPoint(x,y).matrixTransform(document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!);
      if(document.getElementById("map")?.contains(document.elementFromPoint(p.x,p.y)))return {x:p.x,y:p.y};
    }
    throw Error("No clickable settlement location; "+eligible.length+" eligible owned cells");
  },state);
  await page.getByRole("textbox",{name:"Settlement name"}).fill("Secondhold");
  await page.mouse.move(settlement.x,settlement.y);
  const siteCard=page.locator("#empires-site-card");
  await expect(siteCard).toBeVisible();
  await expect(siteCard).toContainText("Valid site");
  for(const label of ["Suitability","Resources & economy","Rural people","Development","Biome","Elevation","Culture","Religion","Nearest burg"])await expect(siteCard).toContainText(label);
  await expect(page.locator("#tooltip")).toHaveCSS("visibility","hidden");
  const position=await siteCard.boundingBox();
  expect(position).not.toBeNull();
  expect(position!.x).toBeGreaterThanOrEqual(0);
  expect(position!.x+position!.width).toBeLessThanOrEqual(1281);
  await expect(siteCard).toHaveCSS("pointer-events","none");
  await page.mouse.click(settlement.x,settlement.y);
  await expect(siteCard).toBeHidden();
  await expect(page.locator("#tooltip")).not.toHaveCSS("visibility","hidden");
  await expect.poll(()=>page.evaluate(id=>pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===id).length,state)).toBe(2);
  await expect(page.getByRole("button",{name:"Begin history",exact:true})).toBeVisible();
  expect(await page.evaluate(()=>pack.routes.length)).toBe(0);
  await expect(page.getByRole("button",{name:"Draw a trail",exact:true})).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>document.getElementById("map")!.getBoundingClientRect().top>=document.querySelector(".ko-top")!.getBoundingClientRect().bottom-1)).toBe(true);
  await expect(page.getByText("Capital: Firsthold",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Focus capital"}).click();
  await page.getByRole("button",{name:"Begin history",exact:true}).click();
  await expect(page.locator(".ko-opportunity")).toBeVisible();
  await expect(page.locator(".ko-action-budget")).toHaveText("3 / 3 yearly actions remaining");
  await expect(page).toHaveTitle(/Azgaar Empires/);
  await page.getByRole("button",{name:"Collapse Empires panel"}).click();
  await expect(page.locator(".ko-side-content")).toBeHidden();
  await expect(page.locator(".ko-top")).toBeVisible();
  await expect(page.getByRole("button",{name:"Advance turn"})).toBeVisible();
  await page.getByRole("button",{name:"Open Empires panel"}).click();
  const colors=await page.evaluate(()=>{const root=document.documentElement;const old=root.style.getPropertyValue("--bg-light");root.style.setProperty("--bg-light","rgb(17, 103, 151)");const actual=getComputedStyle(document.querySelector(".ko-side")!).backgroundColor;root.style.setProperty("--bg-light",old);return actual;});
  expect(colors).toBe("rgb(17, 103, 151)");
  await page.evaluate(()=>{document.getElementById("tooltip")!.textContent="Tooltip line one\\nTooltip line two\\nTooltip line three".replaceAll("\\n","\n");});
  await expect.poll(()=>page.evaluate(()=>document.querySelector(".ko-turn")!.getBoundingClientRect().bottom<=document.getElementById("tooltip")!.getBoundingClientRect().top)).toBe(true);
  await expect(page.getByRole("button",{name:"Toggle god mode"})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Advance turn"})).toBeEnabled();
  await page.evaluate(()=> (window as any).FMG.Controllers.StatesEditor.open());
  await expect(page.locator("#regenerateFeature")).toBeHidden();
  // Regression: native dialogs opened against the top of the map must keep their close controls below the header.
  await page.evaluate(()=>{const box=document.createElement("div");box.id="empires-dialog-test";box.textContent="Dialog viewport test";document.getElementById("dialogs")!.append(box);(window as any).FMG.Dialog.open(box.id,{title:"Viewport test",position:{my:"left top",at:"left top",of:window},height:2000,width:340,resizable:true});});
  const nativeDialog=page.locator(".dialog-window").filter({has:page.locator("#empires-dialog-test")});
  await expect(nativeDialog).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>{const frame=document.querySelector("#empires-dialog-test")!.closest(".dialog-window")!.getBoundingClientRect(),header=document.querySelector(".ko-top")!.getBoundingClientRect();return frame.top>=header.bottom-1&&frame.bottom<=innerHeight+2;})).toBe(true);
  await nativeDialog.locator(".dialog-titlebar-close").click();
  await expect(nativeDialog).toHaveCount(0);
  await page.evaluate(()=> (window as any).FMG.Dialog.closeAll());
  const extra=await page.evaluate(id=>{
    const fmg=(window as any).FMG;
    const towns=pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===id);
    // Construct a legal connected route explicitly, just as the in-game trail tool
    // does. Native automatic pathfinding excludes zero-habitability cells, so
    // Routes.add is not a reliable fixture on procedural maps (e.g. glaciers).
    const from=towns[0],to=towns[1],{cells}=pack;
    const queue=[from.cell],previous=new Map<number,number>([[from.cell,-1]]);
    for(let k=0;k<queue.length&&!previous.has(to.cell);k++){
      const i=queue[k];
      for(const j of cells.c[i])if(cells.h[j]>=20&&cells.state[j]===id&&!previous.has(j)){
        previous.set(j,i);queue.push(j);
      }
    }
    if(!previous.has(to.cell))throw Error("Setup settlements are not connected by owned land");
    const route:number[]=[];
    for(let i=to.cell;i!==-1;i=previous.get(i)!)route.push(i);
    route.reverse();
    fmg.Routes.create(route.map(i=>i===from.cell?[from.x,from.y]:i===to.cell?[to.x,to.y]:cells.p[i]),"trails");
    if(!pack.routes.length)throw Error("Explicit route fixture was not created");
    const before=JSON.stringify(pack.routes),original=fmg.Routes.connect;
    let calls=0;fmg.Routes.connect=(...args:any[])=>{calls++;return original.apply(fmg.Routes,args);};
    try{const candidates=Array.from(cells.i).filter(i=>cells.state[i]===id&&cells.h[i]>=20&&!cells.burg[i]&&!route.includes(i));const i=candidates.find(i=>cells.c[i].some(j=>route.includes(j)))??candidates[0];if(i===undefined)throw Error("No native settlement cell outside the route");const [x,y]=pack.cells.p[i],burg=fmg.Burgs.add(x,y);return {burg,calls,unchanged:before===JSON.stringify(pack.routes)};}finally{fmg.Routes.connect=original;}
  },state);
  expect(extra.calls).toBe(0);expect(extra.unchanged).toBe(true);
  // Drag a burg using its rendered icon. Keep route topology, development and ownership intact.
  const drag=await page.evaluate(id=>{
    const f=(window as any).FMG,b=pack.burgs[pack.states[id].capital];f.Layers.draw("burgIcons","labels","routes");f.zoomTo(b.x,b.y,12,0);
    const matrix=document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!;
    const point=(x:number,y:number)=>new DOMPoint(x,y).matrixTransform(matrix);
    const center=point(b.x,b.y),polygon=f.Pack.getPolygon(b.cell) as [number,number][];
    const choices=polygon.map(([x,y])=>[b.x+(x-b.x)*.65,b.y+(y-b.y)*.65] as [number,number]).filter(([x,y])=>f.Pack.findCell(x,y)===b.cell).sort((a,z)=>Math.hypot(z[0]-b.x,z[1]-b.y)-Math.hypot(a[0]-b.x,a[1]-b.y));
    if(!choices.length)throw Error("No same-cell destination");
    const dest=point(...choices[0]);
    const icon=document.getElementById("burg"+b.i)!;if(!icon)throw Error("Capital icon unavailable");
    const rect=icon.getBoundingClientRect();let hit:{x:number;y:number}|undefined;
    for(let iy=1;iy<=9&&!hit;iy++)for(let ix=1;ix<=9;ix++){const x=rect.left+rect.width*ix/10,y=rect.top+rect.height*iy/10;if(document.elementFromPoint(x,y)?.closest("#burg"+b.i)){hit={x,y};break;}}
    if(!hit)throw Error("Capital icon not clickable");
    const [nx,ny]=pack.cells.p[pack.cells.c[b.cell][0]],outside=point(nx,ny);
    return {id:b.i,cell:b.cell,owner:b.state,x:b.x,y:b.y,development:pack.cells.development[b.cell],pop:b.population,routes:pack.routes.length,from:hit,to:{x:hit.x+dest.x-center.x,y:hit.y+dest.y-center.y},outside:{x:outside.x,y:outside.y},newX:choices[0][0],newY:choices[0][1]};
  },state);
  await page.mouse.move(drag.from.x,drag.from.y);await page.mouse.down();await page.mouse.move(drag.to.x,drag.to.y,{steps:5});
  await expect(page.locator("#empires-burg-drag")).toBeAttached();
  await page.mouse.up();
  await expect.poll(()=>page.evaluate(({id,x,y})=>Math.hypot(pack.burgs[id].x-x,pack.burgs[id].y-y),{id:drag.id,x:drag.newX,y:drag.newY})).toBeLessThan(.1);
  expect(await page.evaluate(i=>{const b=pack.burgs[i];return {cell:b.cell,owner:b.state,development:pack.cells.development[b.cell],pop:b.population,routes:pack.routes.length,anchored:pack.routes.some(r=>r.points.some(p=>p[2]===b.cell&&Math.hypot(p[0]-b.x,p[1]-b.y)<.05))};},drag.id)).toEqual({cell:drag.cell,owner:drag.owner,development:drag.development,pop:drag.pop,routes:drag.routes,anchored:true});
  await expect(page.locator(".ko-action-budget")).toHaveText("3 / 3 yearly actions remaining");
  await page.getByRole("button",{name:"Sync tasks"}).click();
  await page.getByRole("button",{name:"Advance turn"}).click();
  await expect(page.getByRole("button",{name:"Annual report"})).toBeEnabled();
  await expect.poll(()=>page.evaluate(id=>!!pack.burgs[id]&&!pack.burgs[id].removed,extra.burg)).toBe(true);
  await expect(page.locator(".ko-opportunity")).toContainText("Tutorial Realm");
  await expect(page.locator(".ko-guide")).toHaveCount(0);
  // Load a deterministic historical task using the normal campaign save/load UI.
  await page.getByRole("button",{name:"Campaign",exact:true}).click();
  const downloadPromise=page.waitForEvent("download");
  await page.getByRole("button",{name:"Save campaign",exact:true}).click();
  const download=await downloadPromise;
  const fs=await import("node:fs/promises");
  const saved=JSON.parse(await fs.readFile((await download.path())!,"utf8"));
  saved.campaign.director.opportunity={state,title:"Development test",description:"Develop one cell",tasks:[{kind:"develop",min:0,max:1,done:0},{kind:"voyage",min:0,max:3,done:0,committed:0},{kind:"expand",min:0,max:45,done:0,committed:0}]};
  // Model a cell acquired during this year: its development was not in the turn-start baseline.
  const newlyClaimed=await page.evaluate(id=>{
    const {cells}=pack;
    const i=Array.from(cells.i).find(i=>cells.state[i]===id&&cells.h[i]>=20&&!cells.burg[i]&&cells.pop[i]>0&&cells.development[i]<100);
    if(i===undefined)throw Error("No populated owned rural cell for development regression");return i;
  },state);
  const baseline=saved.campaign.director.baseline;
  baseline.land=baseline.land.filter((i:number)=>i!==newlyClaimed);
  delete baseline.development[newlyClaimed];
  saved.campaign.director.legacyCredit=false;
  saved.campaign.director.opportunity.tasks[0].committed=0;
  saved.campaign.active=state;
  expect(saved.campaign.director.mode).toBe("ruler");expect(saved.campaign.director.ruler).toBe(state);
  const chooserPromise=page.waitForEvent("filechooser");
  await page.getByRole("button",{name:"Load campaign",exact:true}).click();
  const chooser=await chooserPromise;
  await chooser.setFiles({name:"development.kingdom.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(saved))});
  await expect(page.getByRole("heading",{name:"Development test"})).toBeVisible({timeout:60000});
  await page.getByRole("button",{name:"Focus featured kingdom"}).click();
  await page.getByRole("button",{name:/Develop cell/}).click();
  const target=await page.evaluate(i=>{
    const [x,y]=pack.cells.p[i];(window as any).FMG.zoomTo(x,y,6,0);
    const matrix=document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!;
    const p=new DOMPoint(x,y).matrixTransform(matrix);
    if(!document.getElementById("map")?.contains(document.elementFromPoint(p.x,p.y)))throw Error("Development cell is obscured");
    return {i,x:p.x,y:p.y,level:pack.cells.development[i],all:Array.from(pack.cells.development)};
  },newlyClaimed);
  await page.mouse.move(target.x,target.y);
  await expect(siteCard).toBeVisible();
  await expect(siteCard).toContainText("Development upgrade");
  await expect(siteCard).toContainText("Economic impact");
  await expect(siteCard).toHaveAttribute("data-current-level",String(target.level));
  await expect(siteCard).toHaveAttribute("data-next-level",String(Math.min(100,target.level+2)));
  expect(await page.evaluate(()=>Array.from(pack.cells.development))).toEqual(target.all);
  await page.mouse.click(target.x,target.y);
  await expect(siteCard).toBeHidden();
  const expected=target.all.slice();expected[target.i]=Math.min(100,target.level+2);
  await expect.poll(()=>page.evaluate(()=>Array.from(pack.cells.development))).toEqual(expected);
  await expect(page.getByRole("button",{name:/Develop cell/})).toBeDisabled();
  await expect(page.locator(".ko-action-budget")).toHaveText("2 / 3 yearly actions remaining");
  await expect(page.locator(".ko-task").filter({has:page.getByRole("button",{name:/Develop cell/})})).toContainText("1 / 1 actions · Complete");
  await page.getByRole("button",{name:"Sync tasks"}).click();
  await expect(page.getByRole("button",{name:/Develop cell/})).toBeDisabled();
  await page.getByRole("button",{name:"Campaign",exact:true}).click();
  const completedDownload=page.waitForEvent("download");
  await page.getByRole("button",{name:"Save campaign",exact:true}).click();
  const completedSave=JSON.parse(await fs.readFile((await (await completedDownload).path())!,"utf8"));
  expect(completedSave.campaign.director.opportunity.tasks[0]).toMatchObject({kind:"develop",done:1,committed:1});
  expect(completedSave.campaign.nations[state].ap).toBe(2);
  const completedChooser=page.waitForEvent("filechooser");
  await page.getByRole("button",{name:"Load campaign",exact:true}).click();
  await (await completedChooser).setFiles({name:"completed-development.kingdom.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(completedSave))});
  await expect(page.getByRole("heading",{name:"Development test"})).toBeVisible({timeout:60000});
  await expect(page.getByRole("button",{name:/Develop cell/})).toBeDisabled();
  expect(await page.evaluate(i=>pack.cells.development[i],newlyClaimed)).toBe(expected[newlyClaimed]);
  // Deterministic nearby combatants: use native model APIs, not a fabricated battle result.
  const rival=await page.evaluate(id=>{
    const fmg=(window as any).FMG, {cells}=pack;
    const distance=new Map<number,number>(),queue:number[]=[];
    for(const i of cells.i)if(cells.state[i]===id&&cells.h[i]>=20){distance.set(i,0);queue.push(i);}
    for(let k=0;k<queue.length;k++){const i=queue[k],d=distance.get(i)!;if(d>=8)continue;for(const j of cells.c[i])if(cells.h[j]>=20&&!distance.has(j)){distance.set(j,d+1);queue.push(j);}}
    let enemy=queue.map(i=>cells.state[i]).find(s=>s&&s!==id&&pack.states[s]&&!pack.states[s].removed);
    if(!enemy){
      const cell=queue.find(i=>distance.get(i)!>=2&&!cells.state[i]&&!cells.burg[i]&&cells.culture[i]>0);
      if(cell===undefined)throw Error("No nearby land for rival fixture");
      const [x,y]=cells.p[cell];enemy=fmg.States.add(x,y);
    }
    if(enemy===undefined)throw Error("No nearby rival");
    const unit=fmg.options.map.military.units.find((u:{type:string})=>u.type==="levies").name;
    for(const nation of [id,enemy]){
      const capital=pack.burgs[pack.states[nation].capital];
      const reg=fmg.Military.add(nation,capital.x,capital.y);
      fmg.Military.setUnits(nation,reg,{[unit]:30});
    }
    fmg.States.setRelation(id,enemy,"Rival");
    return enemy!;
  },state);
  const stacked=await page.evaluate(id=>{
    const fmg=(window as any).FMG,capital=pack.burgs[pack.states[id].capital],unit=fmg.options.map.military.units.find((u:{type:string})=>u.type==="levies").name;
    const ids=[fmg.Military.add(id,capital.x,capital.y),fmg.Military.add(id,capital.x,capital.y)];
    fmg.Military.setUnits(id,ids[0],{[unit]:80});fmg.Military.setUnits(id,ids[1],{[unit]:65});
    fmg.Layers.show("military");fmg.Layers.draw("military");
    return ids.map(i=>{const el=document.getElementById("regiment"+id+"-"+i)!;return {slot:el.dataset.stack,text:el.querySelector(".regimentTotal")?.textContent,y:el.getBoundingClientRect().y};});
  },rival);
  expect(stacked.map(r=>r.text)).toEqual(["80","65"]);
  expect(stacked[0].slot).not.toBe(stacked[1].slot);expect(stacked[1].y).toBeGreaterThan(stacked[0].y);
  await page.getByRole("button",{name:"Sync tasks"}).click();
  const rivalRow=page.locator('.ko-known-nation[data-state="'+rival+'"]');
  await expect(rivalRow).toBeVisible();
  await expect(rivalRow.locator(".ko-swatch")).toBeVisible();
  await rivalRow.locator(".ko-nation-heading").hover();
  await expect(page.locator("#empires-nation-highlight")).toHaveCount(1);
  await expect(page.locator("#empires-nation-highlight")).toHaveAttribute("pointer-events","none");
  await page.getByRole("button",{name:"Sync tasks"}).hover();
  await expect(page.locator("#empires-nation-highlight")).toHaveCount(0);
  await page.getByRole("button",{name:"Economy",exact:true}).click();
  await expect(page.locator(".ko-economy")).toContainText("Resource balance");
  await expect(page.locator(".ko-economy")).toContainText("actual consumption");
  await page.getByRole("button",{name:"History",exact:true}).click();
  // Build a native coastal fixture with a boat stocked at its own market.
  // Find a neutral shore connected by a short chain of water cells, independent of map seed.
  const coast=await page.evaluate(id=>{
    const fmg=(window as any).FMG,{cells}=pack;
    const eligible=(i:number)=>cells.h[i]>=20&&!cells.state[i]&&!cells.burg[i]&&cells.culture[i]>0&&(cells.pop[i]>0||cells.s[i]>0||cells.good[i]>0)&&!cells.c[i].some(j=>cells.burg[j]);
    const boat=fmg.options.map.goods.find((g:{name:string})=>g.name==="Boats");
    let from=-1,to=-1;
    for(const i of cells.i){
      if(!eligible(i)||!cells.c[i].some(j=>cells.h[j]<20))continue;
      const adjacent=new Set(cells.c[i]),queue=cells.c[i].filter(j=>cells.h[j]<20),dist=new Map(queue.map(j=>[j,1]));
      for(let k=0;k<queue.length&&to<0;k++){
        const w=queue[k],d=dist.get(w)!;
        for(const j of cells.c[w]){
          if(j!==i&&!adjacent.has(j)&&eligible(j)){from=i;to=j;break;}
          if(d<6&&cells.h[j]<20&&!dist.has(j)){dist.set(j,d+1);queue.push(j);}
        }
      }
      if(to>=0)break;
    }
    if(from<0||to<0)throw Error("No short neutral coastal expedition fixture");
    fmg.States.setCells(id,[from]);const [x,y]=cells.p[from],burg=fmg.Burgs.add(x,y);
    fmg.Development.setCells(Math.max(15,boat.development??0),[from]);const market=fmg.Markets.addMarket(burg);
    market.goods[boat.i]={stock:1,price:boat.value};
    return {from,to,burg,routes:pack.routes.length};
  },state);
  await page.getByRole("button",{name:"Sync tasks"}).click();
  await page.getByRole("button",{name:/Coastal expedition/}).click();
  await page.getByLabel("Departure settlement").selectOption(String(coast.burg));
  await page.getByRole("textbox",{name:"Settlement name"}).fill("Waterhold");
  const landing=await page.evaluate(i=>{const [x,y]=pack.cells.p[i];(window as any).FMG.zoomTo(x,y,6,0);const p=new DOMPoint(x,y).matrixTransform(document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!);return{x:p.x,y:p.y};},coast.to);
  await page.mouse.move(landing.x,landing.y);await expect(siteCard).toContainText("COASTAL EXPEDITION");
  await expect(siteCard).toHaveAttribute("data-valid","true");
  await page.mouse.click(landing.x,landing.y);
  await expect.poll(()=>page.evaluate(i=>({owner:pack.cells.state[i],name:pack.burgs[pack.cells.burg[i]]?.name,routes:pack.routes.length}),coast.to)).toEqual({owner:state,name:"Waterhold",routes:coast.routes});
  await expect(page.locator(".ko-action-budget")).toHaveText("1 / 3 yearly actions remaining");
  // Open the final move as a claim allowance; multiple one-cell strokes remain available at zero AP.
  const claim=page.locator(".ko-claim-task button");
  await expect(claim).toBeEnabled();
  await claim.click();
  await expect(page.locator(".ko-action-budget")).toHaveText("0 / 3 yearly actions remaining");
  const allowance=page.locator(".ko-claim-allowance"),initial=Number((await allowance.textContent())!.split(" / ")[0]);
  expect(initial).toBeGreaterThanOrEqual(5);expect(initial).toBeLessThanOrEqual(15);
  await page.getByLabel("Brush size").selectOption("1");
  const paint=async()=>{
    const p=await page.evaluate(id=>{
      const {cells}=pack;
      for(const i of cells.i){if(cells.h[i]<20||cells.state[i]||!cells.c[i].some(j=>cells.state[j]===id))continue;
        const [x,y]=cells.p[i];(window as any).FMG.zoomTo(x,y,6,0);
        const p=new DOMPoint(x,y).matrixTransform(document.querySelector<SVGGElement>("#viewbox")!.getScreenCTM()!);
        if(document.getElementById("map")?.contains(document.elementFromPoint(p.x,p.y)))return {i,x:p.x,y:p.y};
      }throw Error("No clickable neutral frontier");
    },state);
    await page.mouse.click(p.x,p.y);await expect.poll(()=>page.evaluate(i=>pack.cells.state[i],p.i)).toBe(state);
  };
  await paint();await expect(allowance).toHaveText((initial-1)+" / "+initial+" claim cells remaining");
  await page.getByRole("button",{name:"Cancel tool",exact:true}).click();await claim.click();
  await paint();await expect(allowance).toHaveText((initial-2)+" / "+initial+" claim cells remaining");
  await expect(page.locator(".ko-action-budget")).toHaveText("0 / 3 yearly actions remaining");
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>page.evaluate(()=>{const h=document.querySelector(".ko-top")!.getBoundingClientRect(),map=document.getElementById("map")!.getBoundingClientRect(),side=document.querySelector(".ko-side")!.getBoundingClientRect(),native=document.getElementById("optionsContainer")!.getBoundingClientRect();return h.bottom<=map.top+1&&h.bottom<=side.top+1&&h.bottom<=native.top+1&&map.bottom<=innerHeight+1;})).toBe(true);
});
