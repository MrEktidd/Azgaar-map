import { regeneratePrompt } from "@/app/lifecycle";
import { pickMapFile } from "@/app/chrome/io-panes";
import { openTab } from "@/app/chrome/options-panel";
import { MAP_COMMANDS } from "@/app/map-commands";
import { zoomTo } from "@/ui/map/zoom";
import { tip } from "@/ui/tooltips";
import { escapeHtml } from "@/utils/string-utils";
import { Accounts } from "@/model/economy/accounts";
import { Markets } from "@/model/economy/markets-generator";
import { Routes } from "@/model/economy/routes-generator";
import { Pack } from "@/model/graph/pack-generator";
import { Burgs } from "@/model/political/burgs-generator";
import { Military } from "@/model/political/military-generator";
import { States, type State } from "@/model/political/states-generator";
import { Development } from "@/model/society/development-generator";
import { Events } from "@/model/story/events";
import { Layers } from "@/renderers/layers";
import { Load } from "@/services/io/load";
import { Save } from "@/services/io/save";
import { advanceClock, pathBetween, nation, newCampaign, spendAction, type Campaign, type HistoricalTask, type TaskKind } from "./rules";
import { canConclude, createOpportunity, director, pendingTask, progressTask, reconcileProgress, restoreTaskCredit, selectFeatured, rulerOpportunity, rulerActions } from "./director";
import { applyLosses, capitalOf, canFound, cedeTo, claimPreview, foundNative, isLand, isMarket, landOwner, livingStates, recruitCampaign, affordableRecruitment, recruitmentPrice, expansionSize, rerunEconomy, secedeNative, simulateYear, surveyWorld, towns, settlementSite, snapshot, measuredProgress, roadAt, investRoad, knownRegion, spawnLocalRival, troopCount, localIncident, resolveIncident } from "./world-simulation";
import { createWorkspace, mountWorkspace, gameRequested, GAME_NAME, gameRelease, syncHeader } from "./interface/workspace";
import { nextDevelopment } from "./development-rules";
import { BattleScreen } from "@/controllers/political/battle/battle-screen";
import { economicRows, economicSignals, formatQuantity } from "./economy-intel";
import { diplomacy, diplomaticCost, pactActive, relationOptions, type DiplomaticAction } from "./diplomacy";
import { boatGood, voyageSources, voyageRange, voyageCost, voyageSite, establishOutpost } from "./voyages";
import { setCampaignRegimentStacking } from "@/renderers/draw-military";
import { landTroopCount } from "./campaign-battles";
import { highlightNation, clearNationHighlight } from "./interface/nation-highlight";
import { goodIcon, showSiteCard, hideSiteCard, siteCardVisible } from "./interface/site-card";
import { MilitaryPanel } from "./interface/military-panel";
import { baseAt,cellAt } from "./military/campaign-pathfinding";
import { quoteRecruitment } from "./military/recruitment";
import { reconcileMilitary, secureOccupations } from "./military/state";
import { currentAllowance,openAllowance,useAllowance,hasNeutralFrontier } from "./expansion";
import { installBurgDrag } from "./interface/burg-drag";
import "./interface/theme.css";

type SaveFile = { format: "kingdomos-campaign"; world: string; campaign: Campaign };
type Tool = "inspect" | "found" | "paint" | "settle" | "market" | "develop" | "recruit" | "secede" | "cede" | "road" | "trail" | "voyage";
const tools: Record<TaskKind,Tool> = {expand:"paint",settle:"settle",market:"market",develop:"develop",recruit:"recruit",secede:"secede",cede:"cede",found:"found",road:"road",trail:"trail",voyage:"voyage"};
const labels: Record<Tool,string>={inspect:"Inspect / pan",found:"Found nation",paint:"Paint territory",settle:"Place settlement",market:"Establish market",develop:"Develop cell",recruit:"Raise troops",secede:"Lead a rebellion",cede:"Surrender territory",road:"Upgrade road",trail:"Draw trail",voyage:"Coastal expedition"};
const glyph:Record<Tool,string>={inspect:"⌖",found:"⚑",paint:"▧",settle:"⌂",market:"▤",develop:"↗",recruit:"⚔",secede:"⚐",cede:"↙",road:"⇄",trail:"⤳",voyage:"⚓"};
const instructions:Record<Tool,string>={inspect:"Click land to inspect it; drag to pan and scroll to zoom. Drag burg icons within their own cells to adjust placement.",found:"Choose unclaimed land anywhere on the map, including a distant homeland.",paint:"Hover along your frontier, then click to claim the green cells.",settle:"Hover empty land within the kingdom to compare sites, then click to found a settlement.",market:"Click an owned settlement without a market.",develop:"Hover an owned populated cell to preview its next development level and economic effects. Click to improve that cell only.",recruit:"Choose troop type and quantity, then click an owned settlement.",secede:"Click a non-capital settlement to establish a breakaway nation.",cede:"Click land bordering an enemy to transfer it to that enemy.",road:"Click a trail inside the kingdom to invest 40 gold in a developed road.",trail:"Click a starting settlement, then waypoints across owned land, and finish at another settlement.",voyage:"Choose a boatbuilding settlement, then hover a reachable unclaimed coast or navigable riverbank to establish an outpost."};
let campaign:Campaign|null=null,pending:SaveFile|null=null,pendingTimer:ReturnType<typeof setTimeout>|undefined;
let panel:HTMLElement,selectedCell=-1,hoverCell=-1,brush=3,tool:Tool="inspect",status="",busy=false,mapReady=false,collapsed=false,showIntel=false;
let nationName="",capitalName="",burgName="",unit="",count=10,regiment=-1;
let trailCells:number[]=[];let voyageOrigin=-1;
let inspected=0, eventsCollapsed=false, reportOpen=false, statsOpen=false;
let sideTab:"history"|"nation"|"economy"|"military"|"campaign"="history";
const militaryPanel=new MilitaryPanel();
let economyFilter="";let economyMode="all";
const statOptions=["year","turn","kingdom","nations","burgs","population","treasury"] as const;
type Stat=typeof statOptions[number];
let stats:Stat[]=["year","turn","kingdom","nations"];
try{const stored=JSON.parse(localStorage.getItem("kingdomos-stats")??"null");if(Array.isArray(stored))stats=stored.filter((x):x is Stat=>statOptions.includes(x));}catch{}
const inSetup=()=>campaign?.phase==="setup";
const free=()=>inSetup();
const requireGame=()=>{if(!campaign)throw Error("Start a campaign first");return campaign;};
const current=()=>campaign&&pack.states[campaign.active]?.i&&!pack.states[campaign.active].removed?pack.states[campaign.active]:null;
const requireState=()=>{const s=current();if(!s)throw Error("Select a nation first");return s;};
const taskFor=(t:Tool)=>campaign&&!free()?pendingTask(campaign,(Object.keys(tools) as TaskKind[]).find(k=>tools[k]===t) as TaskKind):undefined;
const claimMode=()=>!!campaign&&!free()&&director(campaign).mode==="ruler";
const hasFrontier=(id:number)=>hasNeutralFrontier(id,pack.cells.i,landOwner,isLand,i=>pack.cells.c[i]);
const allowance=()=>campaign?currentAllowance(campaign,campaign.active):undefined;
const allowed=(t:Tool)=>t==="inspect"||!!free()&&t!=="voyage"||!!campaign&&(t==="paint"&&claimMode()?hasFrontier(campaign.active)&&(!!allowance()||nation(campaign,campaign.active).ap>0):!!taskFor(t)&&nation(campaign,campaign.active).ap>0);
const nfmt=(n:number)=>Math.round(n).toLocaleString();
function record(message:string,ids:number[]=[]):void{
  const c=requireGame();c.log.unshift("Year "+c.year+" — "+message);c.log=c.log.slice(0,300);
  try{Events.add({type:"custom",name:message,start:String(c.year),end:String(c.year),states:ids});}catch(error){console.warn("Native chronicle entry failed",error);}
}
function redraw():void{
  Pack.markChanged();Layers.draw("states","borders","provinces","burgIcons","labels","emblems","cultures","religions","military","routes","goods","markets","trade","population");
}
function safe(fn:()=>void):void{
  if(busy||!mapReady)return;
  if(options.map.viewOnly||options.app.mode){status="Finish the native editor or load an editable map first.";render();return;}
  try{status="";fn();}catch(e){status=e instanceof Error?e.message:String(e);console.warn("KingdomOS action",e);}render();
}
function focus(s:State,regional=false):void{
  const b=capitalOf(s);if(!b)throw Error("No capital exists for "+s.name);
  // The state's pole / currently selected cell is not the capital's actual position.
  if(!regional){zoomTo(b.x,b.y,6,0);return;}
  let extent=0;for(const i of pack.cells.i)if(landOwner(i)===s.i){const [x,y]=pack.cells.p[i];extent=Math.max(extent,Math.abs(x-b.x),Math.abs(y-b.y));}
  const scale=Math.max(1,Math.min(4,Math.min(innerWidth,innerHeight)*.28/Math.max(1,extent)));
  zoomTo(b.x,b.y,scale,0);
}
function start(reset:boolean):void{
  if(reset){
    if(!window.confirm("Remove existing states, burgs, routes, markets and events? Terrain, deposits, cultures and rural people remain. Export a backup first."))return;
    for(const s of livingStates())States.remove(s.i);
    for(const m of [...pack.markets])Markets.removeMarket(m.i);
    for(const b of pack.burgs)if(b?.i&&!b.removed)Burgs.remove(b.i);
    if(pack.routes.length)Routes.remove(...pack.routes.map(r=>r.i));
    pack.events=[];Events.reload();States.collectStatistics();
    for(const i of pack.cells.i)if(isLand(i))Development.setCells(3,[i]);
    options.map.lore.calendar.year=0;
  }
  militaryPanel.reset();campaign=newCampaign(options.map.lore.calendar.year,options.map.seed);campaign.phase="setup";Burgs.autoConnectRoutes=false;
  for(const s of livingStates())nation(campaign,s.i);
  campaign.active=livingStates()[0]?.i??0;selectedCell=-1;inspected=0;brush=3;tool=campaign.active?"inspect":"found";
  Layers.hide("cultures","religions","goods","markets","trade","military","provinces");Layers.show("states","borders","burgIcons","labels");
  redraw();status="Choose a capital and shape your starting world.";
}
function nextOpportunity():void{
  const c=requireGame(),d=director(c),f=selectFeatured(c,surveyWorld(d.ruler??c.active).map(v=>v.facts));
  d.flexibleActions=d.mode==="ruler";
  d.opportunity=f?(d.mode==="ruler"?rulerOpportunity(c,f,troopCount(pack.states[f.id])>0):createOpportunity(c,f)):null;c.active=f?.id??0;c.crisis=null;inspected=c.active;
  d.baseline=f?snapshot(f.id):undefined;d.legacyCredit=false;d.migrationFoundings=[];trailCells=[];
  d.regional=undefined;d.regionalResolved=false;d.raidUsed=false;d.diplomacyUsed=false;d.pacts=d.pacts?.filter(p=>p.until>c.turn);d.yearActions=[];
  d.incident=d.mode==="ruler"&&f?localIncident(c,f.id):undefined;
  const nearby=f?(pack.states[f.id].neighbors??[]).filter(id=>id&&pack.states[id]&&!pack.states[id].removed&&["Neutral","Suspicion","Rival","Friendly"].includes(pack.states[f.id].diplomacy?.[id]??"Neutral")):[];
  if(f&&nearby.length&&c.turn%7===0)d.regional=nearby[0];
  selectedCell=-1;hoverCell=-1;tool="inspect";unit="";regiment=-1;voyageOrigin=-1;drawSelection();drawPreview();
  sideTab="history";eventsCollapsed=false;
  if(f&&d.mode!=="ruler")focus(pack.states[f.id],true);
}
function finishSetup():void{
  const c=requireGame();if(!livingStates().length)throw Error("Found at least one nation first");
  for(const s of livingStates())if(!isMarket(s.capital))Markets.addMarket(s.capital);
  const player=requireState();const d=director(c);d.mode="ruler";d.ruler=player.i;
  const news:string[]=[];spawnLocalRival(c,player.i,(message,ids)=>{news.push(message);record(message,ids);},true);d.localNews=news;
  rerunEconomy();c.phase="play";nextOpportunity();focus(player,true);redraw();
  status="History begins. You rule "+player.name+"; other nations develop independently.";
}
function reconcile():void{
  if(!campaign||inSetup()||options.app.mode)return;
  const d=director(campaign),o=d.opportunity;
  if(!o)return;
  for(const t of o.tasks)restoreTaskCredit(t);
  if(!d.baseline||d.baseline.state!==o.state){d.baseline=snapshot(o.state);d.legacyCredit=true;return;}
  const now=snapshot(o.state);
  for(const t of o.tasks){
    // Native edits can change the measured progress, but committed game actions cannot be refunded.
    const amount=t.kind==="expand"&&d.mode==="ruler"?(t.committed??0):measuredProgress(d.baseline,t.kind,now,d.migrationFoundings);
    reconcileProgress(t,d.legacyCredit?Math.max(t.done,amount):amount);
  }
}
function resolveMandatory():void{
  const c=requireGame(),o=director(c).opportunity;
  if(!o)return;
  const state=pack.states[o.state];
  for(const t of o.tasks){
    if(t.done>=t.min)continue;
    if(!state?.i||state.removed){record("Historical event lapsed: the featured kingdom no longer exists");continue;}
    try{
      if(t.kind==="secede"){
        const b=towns(state.i).filter(b=>!b.capital).sort((a,b)=>(b.population??0)-(a.population??0))[0];
        if(b){const id=secedeNative(state,b.i);nation(c,id);record(pack.states[id].name+" declared independence without player intervention",[state.i,id]);t.done=t.min;}
      }else if(t.kind==="cede"){
        const i=Array.from(pack.cells.i).find(i=>cedeTo(state,i)!==undefined),enemy=i===undefined?undefined:cedeTo(state,i);
        if(i!==undefined&&enemy){States.setCells(enemy,[i]);applyLosses(state,.15);record(state.name+" lost a frontier cell without player intervention",[state.i,enemy]);t.done=t.min;}
      }
      if(t.done<t.min)record("Historical event lapsed: no valid target remained for "+labels[tools[t.kind]],[state.i]);
    }catch(e){record("Historical event could not resolve: "+String(e),[state.i]);}
  }
}
function worldPeople():number{
  const {scale,urbanization}=options.map.units.population;
  return (Array.from(pack.cells.pop).reduce((sum,p)=>sum+p,0)+pack.burgs.filter(b=>b?.i&&!b.removed).reduce((sum,b)=>sum+(b.population??0)*urbanization.rate,0))*scale;
}
function advance():void{
  const c=requireGame(),d=director(c),wasMilitary=sideTab==="military",previousBattles=new Set((d.battles??[]).map(b=>b.event));
  if(inSetup())throw Error("Finish world setup first");
  // Do not regenerate geography, states, settlements or military. Use the edited pack as truth.
  Pack.markChanged();States.collectStatistics();States.findNeighbors();
  reconcile();
  const featured=d.mode==="ruler"?(d.ruler??0):d.opportunity?.state??0,featuredName=pack.states[featured]?.name??"No featured kingdom";
  const entries:string[]=[...(d.yearActions??[])];
  if(d.opportunity)for(const t of d.opportunity.tasks)if(t.done)entries.push(labels[tools[t.kind]]+": "+t.done+"/"+t.max);
  if(d.opportunity?.tasks.some(t=>t.done>0))d.completed++;
  const knownBefore=d.mode==="ruler"?knownRegion(featured).nations:new Set(livingStates().map(s=>s.i));
  const localEntries:string[]=[];const developments:{message:string;ids:number[]}[]=[];
  const log=(message:string,ids:number[]=[])=>{developments.push({message,ids});record(message,ids);};
  resolveIncident(c,"ignore",log);
  const before=c.log[0];
  resolveMandatory();
  const offset=before?c.log.indexOf(before):c.log.length;
  entries.push(...c.log.slice(0,offset<0?0:offset).reverse());
  const previousNations=new Set(d.baseline?.nations??livingStates().map(s=>s.i));
  rerunEconomy(); // Fresh resource facts for autonomous actions, including native edits.
  simulateYear(c,featured,log);
  if(d.mode==="ruler"&&featured&&pack.states[featured]?.i&&!pack.states[featured].removed){
    if(spawnLocalRival(c,featured,log))rerunEconomy(); // Include the new polity without crediting another year.
  }
  const knownAfter=d.mode==="ruler"?knownRegion(featured).nations:knownBefore;
  for(const {message,ids} of developments)if(d.mode!=="ruler"||ids.some(id=>id===featured||knownBefore.has(id)||knownAfter.has(id))){localEntries.push(message);}
  entries.push(...localEntries);d.localNews=localEntries.slice(-12);
  d.report={year:c.year,featured:featuredName,entries,states:livingStates().length,burgs:pack.burgs.filter(b=>b?.i&&!b.removed).length,people:Math.round(worldPeople())};
  d.newborns=[...new Set([...(d.newborns??[]),...livingStates().filter(s=>!previousNations.has(s.i)).map(s=>s.i)])].filter(id=>pack.states[id]?.i&&!pack.states[id].removed);
  advanceClock(c);options.map.lore.calendar.year=c.year;
  nextOpportunity();militaryPanel.cancel();if(wasMilitary)sideTab="military";redraw();status=d.mode==="ruler"&&!current()?"Your kingdom has fallen. Choose another nation in the Nation tab to continue.":"One year passed. Nearby developments are in the History panel.";
  if(wasMilitary)militaryPanel.watchAfterAdvance(c,previousBattles);
}
function chooseTool(next:Tool):void{
  if(!allowed(next))throw Error("No yearly actions remain or this action is unavailable.");
  if(next==="paint"&&claimMode()){const c=requireGame(),s=requireState(),existing=allowance();const a=openAllowance(c,s.i,expansionSize(s),hasFrontier(s.i));if(!existing)status="Claim allowance opened: "+a.total+" cells for one yearly action.";}
  tool=next;trailCells=[];hoverCell=-1;drawPreview();drawSelection();
  if(next!=="inspect"){collapsed=false;sideTab="history";eventsCollapsed=false;}
  if(next==="trail"||next==="road")Layers.show("routes","burgIcons","labels");
  if(next==="paint"||next==="cede")Layers.show("states","borders");
  if(["settle","market","recruit","secede","voyage"].includes(next))Layers.show("burgIcons","labels");
}
function setupCanSettle(s:State):boolean{
  return (s.cells??0)>=10&&pack.cells.i.some(i=>settlementSite(s.i,i));
}
function hasConstruction(s:State):boolean{const out=Accounts.getOutput(s.i),used=Accounts.getConsumption(s.i);return options.map.goods.some(g=>(g.demandCoverage?.construction??0)>0&&((out[g.i]||0)>0||(used[g.i]||0)>0));}
function previewCells(i:number):number[]{
  if(i<0||!campaign||!isLand(i)||!allowed(tool))return [];
  const s=current(),t=taskFor(tool);
  if(tool==="found")return (free()?isLand(i)&&!landOwner(i):!!s&&canFound(i))?[i]:[];
  if(!s)return [];
  const owned=landOwner(i)===s.i,b=pack.burgs[pack.cells.burg[i]];
  if(tool==="paint")return claimPreview(s,i,claimMode()?Math.min(brush,allowance()?.remaining??0):Math.min(brush,t?t.max-t.done:brush,free()?brush:expansionSize(s)));
  if(tool==="settle")return owned&&settlementSite(s.i,i)&&(s.cells??0)>=Math.max(10,towns(s.i).length*8)?[i]:[];
  if(tool==="trail")return trailCells.length?pathBetween(trailCells.at(-1)!,i,j=>pack.cells.c[j],j=>isLand(j)&&landOwner(j)===s.i&&(j===trailCells.at(-1)||!trailCells.includes(j))):owned&&b?.i?[i]:[];
  if(tool==="road")return owned&&roadAt(s.i,i)&&(free()||hasConstruction(s)&&nation(campaign,s.i).gold>=40)?[i]:[];
  if(tool==="market")return owned&&b?.i&&!isMarket(b.i)&&(free()||hasConstruction(s))?[i]:[];
  if(tool==="develop")return owned&&Development.isPeopled(i)&&Development.ofCell(i)<100?[i]:[];
  if(tool==="recruit")return owned&&b?.i&&(regiment<0||s.military?.some(r=>r.i===regiment&&baseAt(r)===i&&cellAt(r)===i&&!r.n))&&Number.isInteger(count)&&count>0&&count<=(affordableRecruitment(campaign,s).find(u=>u.name===unit)?.count??0)&&!quoteRecruitment(s,{[unit]:count},i).reason?[i]:[];
  if(tool==="voyage")return nation(campaign,s.i).gold>=voyageCost()&&voyageSite(s,pack.burgs[voyageOrigin],i)!==undefined?[i]:[];
  if(tool==="secede")return owned&&b?.i&&!b.capital?[i]:[];
  if(tool==="cede")return cedeTo(s,i)?[i]:[];
  return [];
}
function executeMap(i:number):void{
  const c=requireGame();
  if(tool==="inspect"){
    inspected=landOwner(i);if(free()&&inspected&&pack.states[inspected]?.i&&!pack.states[inspected].removed)c.active=inspected;
    return;
  }
  reconcile();
  if(!allowed(tool)){tool="inspect";hoverCell=-1;trailCells=[];drawPreview();throw Error("This tool is unavailable for the current turn");}
  const cells=previewCells(i);if(!cells.length)throw Error("Invalid site. "+instructions[tool]);
  const t=taskFor(tool),s=current(),previousTowns=s?towns(s.i).length:0;
  let amount=1;
  if(tool==="found"){
    const id=foundNative(i,!inSetup());const created=pack.states[id];nation(c,id);
    if(nationName.trim())States.rename(id,nationName.trim());if(capitalName.trim())Burgs.rename(created.capital,capitalName.trim());
    nationName="";capitalName="";
    if(!inSetup()&&s){(director(c).migrationFoundings??=[]).push(id);record(created.name+" was founded by an expedition from "+s.name,[s.i,id]);}else record(created.name+" was founded",[id]);status=created.name+" founded.";
    if(free()){c.active=id;inspected=id;tool="paint";focus(created);}
  }else{
    const state=requireState(),b=pack.cells.burg[i];
    if(tool==="paint"){
      States.setCells(state.i,cells);amount=cells.length;record(state.name+" claimed "+amount+" land cells",[state.i]);status="Claimed "+amount+" cells.";
      if(claimMode()){useAllowance(c,state.i,amount);if(t){t.max=Math.max(t.max,t.done+amount);progressTask(t,amount);}const a=allowance();status+=" "+(a?.remaining??0)+" cells remaining in this allowance.";if(!a||!hasFrontier(state.i))tool="inspect";redraw();return;}
      if(inSetup()&&towns(state.i).length<2&&setupCanSettle(state))tool="settle";
    }else if(tool==="settle"){
      const [x,y]=pack.cells.p[i],id=Burgs.add(x,y);
      if(burgName.trim())Burgs.rename(id,burgName.trim());burgName="";States.collectStatistics();record(state.name+" founded "+pack.burgs[id].name,[state.i]);status=pack.burgs[id].name+" founded.";
      if(inSetup()&&previousTowns<2&&towns(state.i).length>=2)tool="inspect";
    }else if(tool==="trail"){
      if(!trailCells.length){trailCells=[i];status="Starting settlement selected. Choose waypoints or the destination settlement.";return;}
      if(i===trailCells.at(-1))return;
      trailCells.push(...cells.slice(1));
      if(!b||b===pack.cells.burg[trailCells[0]]){status="Waypoint added. Continue drawing toward another settlement.";return;}
      const points=trailCells.map(j=>{const town=pack.burgs[pack.cells.burg[j]];return town?.i?[town.x,town.y]:pack.cells.p[j];});
      Routes.create(points,"trails");trailCells=[];record(state.name+" built a trail to "+pack.burgs[b].name,[state.i]);status="Trail established.";
    }else if(tool==="road"){
      const road=roadAt(state.i,i);if(!road)throw Error("Choose an existing trail");investRoad(c,state,road.i);record(state.name+" invested in a road",[state.i]);status="Road upgraded.";
    }else if(tool==="market"){
      if(!Markets.addMarket(b))throw Error("Market could not be created");Markets.expand();record(state.name+" opened a market at "+pack.burgs[b].name,[state.i]);status="Market established.";
    }else if(tool==="develop"){
      const before=Development.ofCell(i),after=nextDevelopment(before);
      Development.setCells(after,[i]);
      const name=pack.burgs[b]?.name||"cell "+i;
      record(state.name+" developed "+name+" from "+before+" to "+after,[state.i]);status=name+" development: "+before+" → "+after+". Economy updates next turn or on manual refresh.";
    }else if(tool==="recruit"){
      recruitCampaign(c,state,unit,count,b,regiment<0?undefined:regiment);Layers.show("military");record(state.name+" recruited "+count+" "+unit+" for "+(recruitmentPrice(unit)*count)+" G",[state.i]);status="Troops raised.";
    }else if(tool==="voyage"){
      const origin=pack.burgs[voyageOrigin],id=establishOutpost(c,state,origin,i);
      if(burgName.trim())Burgs.rename(id,burgName.trim());burgName="";record(state.name+" established "+pack.burgs[id].name+" by boat from "+origin.name,[state.i]);status="Coastal outpost founded.";
    }else if(tool==="secede"){
      const id=secedeNative(state,b);nation(c,id);record(pack.states[id].name+" broke away from "+state.name,[state.i,id]);status="A new nation has declared independence.";
    }else if(tool==="cede"){
      const enemy=cedeTo(state,i);if(!enemy)throw Error("No enemy border");
      States.setCells(enemy,[i]);if(!t||t.done===0)applyLosses(state,.15);record(state.name+" surrendered territory to "+pack.states[enemy].name,[state.i,enemy]);status="Territory transferred.";
    }
  }
  if(t){progressTask(t,amount);spendAction(c,c.active);if(t.done>=t.max||nation(c,c.active).ap===0)tool="inspect";}
  redraw();
}
function syncNativeChrome():void{
  const restricted=!!campaign;
  Burgs.autoConnectRoutes=!restricted;
  setCampaignRegimentStacking(restricted);
  document.body.classList.toggle("ko-restricted",restricted);
  const grid=document.getElementById("regenerateFeature");
  grid?.previousElementSibling?.classList.toggle("ko-hide-native",restricted);
  const transform=document.getElementById("openTransformTool")?.parentElement;
  transform?.classList.toggle("ko-hide-native",restricted);
  transform?.previousElementSibling?.classList.toggle("ko-hide-native",restricted);
}
function saveCampaign(): void {
  reconcile();clearNationHighlight();
  document.getElementById("ko-preview")?.remove();
  if(hoverCell<0||!campaign||collapsed||!(tool==="found"||tool==="settle"||tool==="develop"||tool==="paint"||tool==="recruit"||tool==="voyage"))hideSiteCard(); document.getElementById("ko-selection")?.remove();
  const data: SaveFile = { format: "kingdomos-campaign", world: Save.prepareMapData(), campaign: requireGame() };
  drawPreview(); drawSelection();
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = "Azgaar-Empires-turn-" + data.campaign.turn + ".kingdom.json"; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function validSave(value: unknown): value is SaveFile {
  if (!value || typeof value !== "object") return false;
  const v = value as SaveFile, c = v.campaign;
  return v.format === "kingdomos-campaign" && typeof v.world === "string" && v.world.includes("\r\n") && c?.version === 1 &&
    Number.isInteger(c.turn) && c.turn >= 1 && Number.isInteger(c.year) && Number.isInteger(c.rng) && Number.isInteger(c.active) &&
    Array.isArray(c.hand) && Array.isArray(c.log) && !!c.nations && typeof c.nations === "object" &&
    Object.values(c.nations).every(n => Number.isFinite(n.gold) && Number.isInteger(n.ap) && n.ap >= 0 && n.ap <= 3 && Number.isFinite(n.income));
}
function loadCampaign(): void {
  const input = document.createElement("input"); input.type = "file"; input.accept = ".json";
  input.onchange = async () => {
    const file = input.files?.[0]; if (!file) return;
    try {
      const v: unknown = JSON.parse(await file.text());
      if (!validSave(v)) throw new Error("Invalid campaign file");
      pending = v; busy = true; status = "Loading native map…"; render();
      pendingTimer = setTimeout(() => { pending = null; busy = false; status = "Map load was not confirmed. Use native map import or try again."; render(); }, 30000);
      Load.uploadMap(new Blob([v.world]));
    } catch (error) { pending = null; busy = false; status = String(error); render(); }
  };
  input.click();
}
function elem<K extends keyof HTMLElementTagNameMap>(tag: K, text = "", cls = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e;
}
function button(parent: HTMLElement, title: string, fn: () => void, disabled = false, detail = ""): HTMLButtonElement {
  const b = elem("button", title); b.type = "button"; b.disabled = disabled || busy; b.title = detail; if(detail)b.dataset.tip=escapeHtml(detail); b.onclick = () => safe(fn); parent.append(b); return b;
}
function select(parent: HTMLElement, caption: string, entries: [number | string, string][], value: number | string, fn: (v: string) => void): void {
  const label = elem("label", caption), s = elem("select");
  for (const [id, name] of entries) { const o = elem("option", name); o.value = String(id); s.append(o); }
  s.value = String(value); s.onchange = () => { fn(s.value); render(); }; label.append(s); parent.append(label);
}
function field(parent: HTMLElement, caption: string, value: string, change: (v: string)=>void): void {
  const l=elem("label",caption), input=elem("input"); input.value=value; input.maxLength=70; input.placeholder="Auto-generated"; input.oninput=()=>change(input.value); l.append(input); parent.append(l);
}

function iconTool(parent:HTMLElement,t:Tool):void{
  const b=button(parent,glyph[t],()=>chooseTool(t),!allowed(t),labels[t]);b.dataset.tool=t;b.setAttribute("aria-label",labels[t]);b.setAttribute("aria-pressed",String(tool===t));if(tool===t)b.classList.add("ko-active");
}
function toolControls(p:HTMLElement):void{
  if(tool==="inspect")return;
  p.append(elem("small",instructions[tool]));
  if(tool==="found"){field(p,"Nation name",nationName,v=>{nationName=v;});field(p,"Capital name",capitalName,v=>{capitalName=v;});}
  if(tool==="paint"){select(p,"Brush size",[[1,"1 cell"],[3,"3 cells"],[8,"8 cells"],[12,"12 cells"],[24,"24 cells"]],brush,v=>{brush=Number(v);drawPreview();});const a=allowance();if(claimMode()&&a)p.append(elem("strong",a.remaining+" / "+a.total+" claim cells remaining","ko-claim-allowance"),elem("small","Already paid. Paint in as many strokes as you like. Cancel tool pauses the allowance; unused cells expire at year end."));}
  if(tool==="trail"){p.append(elem("small",trailCells.length?trailCells.length+" route cells selected. Click another burg to finish.":"Choose a starting burg."));if(trailCells.length)button(p,"Undo route draft",()=>{trailCells=[];drawPreview();});}
  if(tool==="settle"){field(p,"Settlement name",burgName,v=>{burgName=v;});p.append(elem("small","Game placement needs suitable land and at least one intervening cell from existing settlements."));const s=current();if(inSetup()&&s&&!setupCanSettle(s))button(p,"Continue expanding",()=>chooseTool("paint"));}
  if(tool==="recruit"){
    const s=current();if(s){
      const choices=affordableRecruitment(requireGame(),s);if(!choices.some(u=>u.name===unit))unit=choices[0]?.name??"";
      const limit=choices.find(u=>u.name===unit)?.count??0;count=Math.max(1,Math.min(count,limit||1));
      select(p,"Unit",choices.map(u=>[u.name,u.name+" (up to "+u.count+")"]),unit,v=>{unit=v;});
      const l=elem("label","Quantity"),input=elem("input");input.type="number";input.min="1";input.max=String(limit);input.value=String(count);input.oninput=()=>{count=Number(input.value);};l.append(input);p.append(l);
      select(p,"Regiment",[[-1,"New regiment"],...(s.military??[]).filter(r=>!r.n).map(r=>[r.i,r.name] as [number,string])],regiment,v=>{regiment=Number(v);});
      p.append(elem("small","Available: "+limit+" troops based on manpower, equipment and treasury. "+recruitmentPrice(unit)+" G per unit; one yearly action per recruitment. Reinforce at the regiment’s base."));
    }
  }
  if(tool==="voyage"){const s=current(),sources=s?voyageSources(s):[];if(!sources.some(b=>b.i===voyageOrigin))voyageOrigin=sources[0]?.i??-1;
    if(sources.length){select(p,"Departure settlement",sources.map(b=>[b.i,(b.name??"Settlement")+" · "+voyageRange(b)+" water steps"]),voyageOrigin,v=>{voyageOrigin=Number(v);hoverCell=-1;drawPreview();});field(p,"Settlement name",burgName,v=>{burgName=v;});p.append(elem("small","Commission expedition: "+voyageCost()+" G · one yearly action. No sea route is automatically constructed."));}
    else p.append(elem("small","Requires a coastal or navigable-river burg with Boats technology (level "+(boatGood()?.development??"unknown")+") and a locally available boat or recipe inputs. Refresh the economy after development."));}
  button(p,"Cancel tool",()=>chooseTool("inspect"));
}
function renderTask(parent:HTMLElement,t:HistoricalTask):void{
  const row=elem("div","","ko-task"),tTool=tools[t.kind],done=t.done>=t.max;
  const s=current(),c=requireGame();
  if(t.kind==="expand"&&claimMode()&&s){const a=allowance(),frontier=hasFrontier(s.i),capacity=expansionSize(s);row.classList.add("ko-claim-task");const title=a?"Resume claim ("+a.remaining+" cells)":"Claim cells ("+capacity+" cells · 1 move)";const b=button(row,glyph.paint+"  "+title,()=>chooseTool("paint"),!allowed("paint"));b.classList.add("ko-task-action");if(tool==="paint")b.classList.add("ko-active");const detail=elem("div","","ko-task-detail");detail.append(elem("small",!frontier?"No reachable neutral land. Develop your realm, settle by sea, or pursue territorial gains through war and peace.":a?"Paid allowance: "+a.remaining+" / "+a.total+" cells remaining.":"One move grants "+capacity+" cells; brush clicks do not cost extra moves."));row.append(detail);parent.append(row);return;}
  const blocked=!s?"No controlled kingdom":t.kind==="recruit"&&!affordableRecruitment(c,s).length?"No affordable equipped recruits":t.kind==="voyage"&&!voyageSources(s).length?"Requires boatbuilding technology (level "+(boatGood()?.development??"—")+") and local boats or recipe inputs":t.kind==="voyage"&&nation(c,s.i).gold<voyageCost()?"Requires "+voyageCost()+" G":(t.kind==="market"||t.kind==="road")&&!hasConstruction(s)?"Requires construction goods":t.kind==="road"&&nation(c,s.i).gold<40?"Requires 40 G":"";
  const action=button(row,glyph[tTool]+"  "+labels[tTool],()=>chooseTool(tTool),done||!allowed(tTool)||!!blocked);
  action.classList.add("ko-task-action");if(tool===tTool)action.classList.add("ko-active");
  const detail=elem("div","","ko-task-detail");
  detail.append(elem("small",t.done+" / "+t.max+" "+(t.kind==="expand"||t.kind==="cede"?"cells":"actions")+" · "+(t.done>=t.max?"Complete":t.min>t.done?"Resolves automatically if ignored":"Optional")));
  if(blocked&&!done)detail.append(elem("small",blocked));
  const bar=elem("div","","ko-progress"),fill=elem("div");fill.style.width=(t.max?100*t.done/t.max:100)+"%";bar.append(fill);detail.append(bar);row.append(detail);parent.append(row);
}
function renderIntel(p:HTMLElement,s:State):void{
  const a=Accounts.ofState(s.i),out=Accounts.getOutput(s.i),trade=Accounts.getTrade(s.i);
  p.append(elem("small","ECONOMIC INTELLIGENCE · LAST RUN"),elem("p","People "+nfmt(a?.people??0)+" · Prosperity "+Math.round((a?.prosperity??0)*100)+"%"));
  const goods=options.map.goods.filter(g=>out[g.i]||trade.importedUnits[g.i]||trade.exportedUnits[g.i]).sort((a,b)=>(out[b.i]||0)-(out[a.i]||0)).slice(0,12);
  for(const g of goods)p.append(elem("small",g.name+" · Made "+nfmt((out[g.i]||0)/(g.value||1))+" · In "+nfmt(trade.importedUnits[g.i]||0)+" · Out "+nfmt(trade.exportedUnits[g.i]||0)));
  p.append(elem("small","Regiments: "+(s.military?.length??0)+" · Land/sea power "+nfmt(Military.getPower(s.i))));
}
function renderEconomy(p:HTMLElement,c:Campaign,s:State){
  const n=nation(c,s.i),a=Accounts.ofState(s.i),trade=Accounts.getTrade(s.i),signals=economicSignals(s.i);
  p.append(elem("h2",s.name+" · Economy"),elem("small","Last representative day · campaign gold credited once per year"));
  const stats=elem("div","","ko-econ-stats");
  for(const [label,value] of [["Treasury",formatQuantity(n.gold)+" G"],["Last annual income",formatQuantity(n.income)+" G"],["Daily native net",formatQuantity(s.economy.treasury)],["Prosperity",a?.prosperity==null?"No data":Math.round(a.prosperity*100)+"%"],["Daily imports",formatQuantity(trade.imports)],["Daily exports",formatQuantity(trade.exports)]]){
    const cell=elem("div");cell.append(elem("small",label),elem("strong",value));stats.append(cell);
  }p.append(stats);
  const notes=elem("div","","ko-econ-notes");
  if(signals.lowNeeds)notes.append(elem("p","Basic needs are poorly met in the last economic run."));
  if(signals.foodImported)notes.append(elem("p","Food depends on imports: consider fertile land or secure trade."));
  if(signals.dependence)notes.append(elem("p","Import reliance: "+signals.dependence+"."));
  if(!notes.childElementCount)notes.append(elem("small","No major import-reliance or basic-needs warning identified."));
  p.append(notes);
  button(p,"Refresh economy",()=>{rerunEconomy();status="Economy refreshed; treasury and year unchanged.";});
  p.append(elem("h3","Resource balance"));
  const filters=elem("div");select(filters,"Show",[["all","All active goods"],["imports","Import reliant"],["exports","Exports"],["deficit","Negative recorded balance"]],economyMode,v=>{economyMode=v;});p.append(filters);
  const search=elem("input");search.placeholder="Search goods…";search.value=economyFilter;search.setAttribute("aria-label","Search goods");p.append(search);
  const table=elem("table","","ko-econ-table");
  const draw=()=>{table.replaceChildren();const head=elem("tr");for(const label of ["Good","Made","Used","In","Out","Net"])head.append(elem("th",label));table.append(head);
    const rows=economicRows(s.i).filter(r=>r.good.name.toLowerCase().includes(economyFilter.toLowerCase())&&(economyMode==="all"||economyMode==="imports"&&r.imports>r.made||economyMode==="exports"&&r.exports>0||economyMode==="deficit"&&r.balance<-.005));
    for(const r of rows){const tr=elem("tr"),name=elem("td");name.append(goodIcon(r.good),document.createTextNode(r.good.name));tr.append(name);for(const value of [r.made,r.consumed,r.imports,r.exports,r.balance])tr.append(elem("td",formatQuantity(value)));tr.lastElementChild?.classList.add(r.balance<-.005?"ko-negative":"ko-positive");table.append(tr);}
    if(!rows.length){const tr=elem("tr"),td=elem("td","No matching recorded goods.");td.colSpan=6;tr.append(td);table.append(tr);}
  };search.oninput=()=>{economyFilter=search.value;draw();};draw();p.append(table,elem("small","Used = actual consumption, not unmet demand. Net = made + imports − exports − used; not accumulated inventory. Local rural output outside markets may be absent."));
  p.append(elem("h3","Trade partners"));for(const [id,v] of trade.partners)p.append(elem("small",(pack.states[id]?.name??"Neutral lands")+" · Imports "+formatQuantity(v.imports)+" · Exports "+formatQuantity(v.exports)));
  if(status)p.append(elem("p",status,"ko-status"));
}
function nationHeading(state:State):HTMLElement{
  const name=elem("button","","ko-nation-heading");name.type="button";name.title="Highlight "+state.name;
  const color=elem("span","","ko-swatch");color.style.background=state.color??"#888";color.setAttribute("aria-hidden","true");
  name.append(color,document.createTextNode(state.name));
  name.onfocus=()=>highlightNation(state.i);name.onblur=clearNationHighlight;
  name.onclick=()=>safe(()=>focus(state,true));return name;
}
function render():void{
  if(!panel)return;document.body.classList.toggle("empires-burg-drag-ready",!!campaign&&tool==="inspect"&&!militaryPanel.choosing&&!options.app.mode&&!options.map.viewOnly);clearNationHighlight();hideSiteCard();syncNativeChrome();reconcile();if(campaign&&!inSetup()){reconcileMilitary(campaign);secureOccupations(campaign);}militaryPanel.overlays(campaign,sideTab==="military"&&!collapsed);panel.replaceChildren();
  const workspace=createWorkspace(panel);
  const header=elem("header","","ko-top");header.append(elem("strong",GAME_NAME),elem("small",gameRelease()));
  if(campaign){
    const c=campaign, featured=pack.states[director(c).opportunity?.state??c.active];
    const values:Record<Stat,string>={year:"Year "+c.year,turn:"Turn "+c.turn,kingdom:featured?.name??"No nation",nations:livingStates().length+" nations",burgs:pack.burgs.filter(b=>b?.i&&!b.removed).length+" settlements",population:nfmt(worldPeople())+" people",treasury:nfmt(c.nations[featured?.i??0]?.gold??0)+" G"};
    if(inSetup())header.append(elem("small","WORLD SETUP"));
    else for(const key of stats)header.append(elem("small",values[key]));
    button(header,"⚙",()=>{statsOpen=!statsOpen;},false,"Configure statistics").setAttribute("aria-label","Configure statistics");
  }else header.append(elem("small","NEW WORLD"));
  panel.append(header);syncHeader(header);
  const arrow=button(workspace.tabs,collapsed?"◄":"►",()=>{collapsed=!collapsed;militaryPanel.cancel();tool="inspect";trailCells=[];hoverCell=-1;drawPreview();drawSelection();},false,collapsed?"Open Empires panel":"Collapse Empires panel");
  arrow.classList.add("options","ko-arrow");arrow.setAttribute("aria-label",collapsed?"Open Empires panel":"Collapse Empires panel");arrow.setAttribute("aria-expanded",String(!collapsed));
  workspace.side.classList.toggle("ko-collapsed",collapsed);
  if(!collapsed){
    for(const [id,label] of (campaign&&!inSetup()?[["history","History"],["nation","Nation"],["economy","Economy"],["military","Military"],["campaign","Campaign"]] as const:[["history",campaign?"Setup":"New world"]] as const)){
      const b=button(workspace.tabs,label,()=>{sideTab=id;if(id==="military"){chooseTool("inspect");Layers.show("military");}else militaryPanel.cancel();});b.classList.add("options");if(sideTab===id||!campaign||inSetup())b.classList.add("active");
    }
  }
  if(statsOpen&&campaign){const p=elem("section","","ko-stat-settings");p.append(elem("strong","Information bar"));for(const key of statOptions){const l=elem("label",key),input=elem("input");input.type="checkbox";input.classList.add("native");input.checked=stats.includes(key);input.onchange=()=>{stats=input.checked?[...stats,key]:stats.filter(k=>k!==key);localStorage.setItem("kingdomos-stats",JSON.stringify(stats));render();};l.append(input);p.append(l);}panel.append(p);}
  if(!campaign){
    const p=elem("section","","ko-welcome");p.append(elem("h2","Every kingdom begins somewhere."),elem("p","Choose a world to shape."));
    button(p,"Start fresh frontier",()=>start(true)).classList.add("ko-primary");p.append(elem("small","Keep terrain, resources, cultures and rural people."));
    button(p,"Keep existing nations",()=>start(false));button(p,"Generate another map",()=>regeneratePrompt());button(p,"Import .map",pickMapFile);button(p,"Load campaign",loadCampaign);
    if(status)p.append(elem("p",status,"ko-status"));workspace.content.append(p);
    workspace.content.hidden=collapsed;return;
  }
  const c=campaign,s=current(),setup=inSetup(),d=director(c),o=d.opportunity;
  const toolbar=elem("nav","","ko-tools");toolbar.setAttribute("aria-label","Map tools");
  for(const t of ["inspect","found","paint","settle","trail"] as Tool[])iconTool(toolbar,t);
  if(setup)workspace.content.append(toolbar);
  const p=elem("section","","ko-info"),display=free()?s:pack.states[inspected||c.active]??s;
  p.append(elem("small",setup?"ACTIVE NATION":display?.i===d.ruler?"YOUR KINGDOM":"INSPECTED KINGDOM"));
  if(free())select(p,"Nation",[[0,"Choose nation"],...livingStates().map(st=>[st.i,st.name] as [number,string])],c.active,v=>{c.active=Number(v);inspected=c.active;chooseTool("inspect");});
  if(display?.i&&!display.removed){
    const name=elem("h2"),swatch=elem("span","","ko-swatch");swatch.style.background=display.color||"#b8a16e";name.append(swatch,document.createTextNode(display.name));p.append(name);
    p.append(elem("small",(display.cells??0)+" cells · "+towns(display.i).length+" settlements"));
    const cap=capitalOf(display);if(cap){p.append(elem("small","Capital: "+cap.name));button(p,"Focus capital",()=>focus(display));}
    if(!setup){button(p,"Refresh economy",()=>{Pack.markChanged();States.collectStatistics();rerunEconomy();status="Economy refreshed; year unchanged.";});button(p,showIntel?"Hide economy":"Economy",()=>{showIntel=!showIntel;});if(showIntel)renderIntel(p,display);}
  }
  if(!setup){
    p.append(elem("small","In Inspect / pan mode, drag any burg icon within its own cell to adjust its position for free."));
    let selectedRuler=d.ruler??c.active;
    select(p,"Play as",[[0,"Choose nation"],...livingStates().map(st=>[st.i,st.name] as [number,string])],selectedRuler,v=>{selectedRuler=Number(v);if(selectedRuler&&selectedRuler!==d.ruler&&window.confirm("Switch to "+pack.states[selectedRuler].name+"? Unresolved events in your current kingdom will resolve first.")){resolveIncident(c,"ignore",record);militaryPanel.reset();d.mode="ruler";d.ruler=selectedRuler;nextOpportunity();focus(pack.states[selectedRuler],true);redraw();}});
    if(s){const known=knownRegion(s.i);p.append(elem("small","Known region: "+known.radius+" land cells from your borders · "+known.nations.size+" nearby nations"));p.append(elem("small","Treasury: "+nfmt(nation(c,s.i).gold)+" G · "+troopCount(s)+" troops"));}
  }
  if(!setup&&o&&display?.i!==o.state)button(p,"Return to your kingdom",()=>{inspected=o.state;focus(pack.states[o.state],true);});
  if(selectedCell>=0&&isLand(selectedCell))p.append(elem("small","Selected: "+(pack.states[landOwner(selectedCell)]?.name||"Neutral")+" · "+(pack.burgs[pack.cells.burg[selectedCell]]?.name||"No settlement")));
  const controls=elem("section","","ko-campaign");
  controls.append(elem("div","Campaign","separator"));
  button(controls,"Save campaign",saveCampaign);button(controls,"Load campaign",loadCampaign);button(controls,"New campaign",()=>{if(window.confirm("Return to world selection? Save first.")){campaign=null;militaryPanel.reset();sideTab="history";tool="inspect";selectedCell=-1;drawSelection();drawPreview();}});
  if(!setup){button(controls,"Chronicle",()=>{chooseTool("inspect");openTab("toolsTab");document.getElementById("openChronicleButton")?.click();});button(controls,"Annual report",()=>{reportOpen=!reportOpen;sideTab="history";},!d.report);button(controls,d.objective?"Objective "+Math.min(d.completed,20)+"/20":"Set optional objective",()=>{d.objective=d.objective?undefined:"chronicle";},false,"Participate in 20 historical years; endless play remains available.");}
  if(setup||sideTab==="nation")workspace.content.append(p);
  if(setup||sideTab==="campaign")workspace.content.append(controls);
  if(!setup&&sideTab==="military"&&s){const military=elem("section");militaryPanel.render(military,c,s,{run:safe,changed:(message,ids)=>{status=message;record(message,ids);(d.yearActions??=[]).push(message);redraw();},known:()=>knownRegion(s.i).nations});workspace.content.append(military);}
  if(!setup&&sideTab==="economy"&&s){const economy=elem("section","","ko-economy");renderEconomy(economy,c,s);workspace.content.append(economy);}
  if(setup){
    const guide=elem("section","","ko-guide"),land=s?.cells??0,settlements=s?towns(s.i).length:0,step=!s?1:settlements>=2?4:!setupCanSettle(s)?2:3;
    const progress=elem("div","","ko-steps");["Capital","Territory","Settlement","History"].forEach((label,i)=>progress.append(elem("span",(i+1)+". "+label,i+1===step?"ko-now":i+1<step?"ko-done":"")));guide.append(progress);
    guide.append(elem("h2",tool==="found"?"Place a capital":tool==="paint"?"Paint your kingdom":tool==="settle"?"Place a settlement":step===4?"Your kingdom is ready":"Build your starting world"));
    toolControls(guide);
    if(tool==="inspect"){if(step===1)button(guide,"Place capital",()=>chooseTool("found"));else if(step===2)button(guide,"Paint territory",()=>chooseTool("paint"));else if(step===3)button(guide,"Place settlement",()=>chooseTool("settle"));}
    if(s&&settlements>=2&&tool!=="trail")button(guide,"Draw a trail",()=>chooseTool("trail"));
    if(s)button(guide,step>=4?"Begin history":"Skip remaining setup",finishSetup).classList.add("ko-primary");
    guide.append(elem("small","Setup is free. Aim for at least 10 cells before placing a second settlement, with a gap between burgs."));
    if(s&&step===2)guide.append(elem("small",land<10?land+" / 10 land cells. Continue painting to establish room for settlement.":"No eligible settlement site yet. Expand toward populated, suitable or resource-bearing land away from your capital."));
    if(status)guide.append(elem("p",status,"ko-status"));workspace.content.append(guide);workspace.content.hidden=collapsed;return;
  }
  if(o&&sideTab==="history"){
    const e=elem("section","","ko-opportunity");
    const h=elem("div","","ko-event-heading");h.append(elem("small","YOUR KINGDOM · "+(pack.states[o.state]?.name??"Lost kingdom")));button(h,eventsCollapsed?"Expand":"Collapse",()=>{eventsCollapsed=!eventsCollapsed;});e.append(h);
    if(!eventsCollapsed){e.append(elem("h2",o.title),elem("p",o.description));
    if(s)e.append(elem("strong",nation(c,s.i).ap+" / 3 yearly actions remaining","ko-action-budget"));
    if(d.flexibleActions)e.append(elem("small","Choose any available action. Claim Cells buys one allowance; each other completed map operation spends one move."));
    for(const t of o.tasks)renderTask(e,t);
    if(!o.tasks.length)e.append(elem("small","No player action required."));
    if(d.regional&&pack.states[d.regional]?.i&&!pack.states[d.regional].removed){const neighbor=pack.states[d.regional];e.append(elem("h3","Regional opportunity"),elem("p","Envoys from "+neighbor.name+" seek improved relations."));button(e,d.regionalResolved?"Accord reached":"Broker an accord",()=>{const state=requireState();const relation=state.diplomacy?.[neighbor.i];if(relation==="Enemy")throw Error("The nations are now at war.");States.setRelation(state.i,neighbor.i,relation==="Friendly"?"Ally":"Friendly");d.regionalResolved=true;record(state.name+" reached a diplomatic accord with "+neighbor.name,[state.i,neighbor.i]);},!!d.regionalResolved);}
    if(tool!=="inspect")toolControls(e);
    }workspace.content.append(e);
  }
  if(sideTab==="history"&&d.mode==="ruler"){
    const region=elem("section","","ko-local-events");region.append(elem("div","Known world","separator"));
    const known=s?knownRegion(s.i):undefined;
    if(known)region.append(elem("small",known.radius+" land-cell radius · "+known.nations.size+" neighboring or nearby nations"));
    const incident=d.incident;
    if(incident){const actor=pack.states[incident.actor],target=pack.states[incident.target],b=incident.burg===undefined?undefined:pack.burgs[incident.burg];region.append(elem("h2",incident.kind==="raid"?"Raid on your kingdom":"Civil unrest"));
      if(incident.resolved)region.append(elem("p",incident.resolved));else{
        region.append(elem("p",incident.kind==="raid"?(actor?.name??"A rival")+" threatens your realm with "+(actor?.i&&!actor.removed?landTroopCount(actor):0)+" land troops.":(b?.name??"A settlement")+" threatens to declare independence."));
        const defend=()=>{resolveIncident(c,"fight",(message,ids)=>{record(message,ids);(d.yearActions??=[]).push(message);status=message;});redraw();};
        button(region,incident.kind==="raid"?"Mobilize against raiders":"Allow secession",defend);
        if(incident.kind==="raid")button(region,"Open Military",()=>{chooseTool("inspect");sideTab="military";});
        button(region,incident.kind==="raid"?"Pay tribute (25 G)":"Negotiate (40 G)",()=>{resolveIncident(c,"pay",(message,ids)=>{record(message,ids);(d.yearActions??=[]).push(message);status=message;});redraw();},!target?.i||nation(c,target.i).gold<(incident.kind==="raid"?25:40));
        region.append(elem("small","If ignored, the raid or rebellion resolves when the year advances."));
      }
    }
    if(s&&known){
      const neighbors=[...known.nations].map(id=>pack.states[id]).sort((a,b)=>Number(["Rival","Enemy"].includes(s.diplomacy?.[b.i]??"Neutral"))-Number(["Rival","Enemy"].includes(s.diplomacy?.[a.i]??"Neutral"))||a.name.localeCompare(b.name));
      const list=elem("div","","ko-known-nations");
      for(const rival of neighbors){
        const relation=s.diplomacy?.[rival.i]??"Neutral",pact=pactActive(c,s.i,rival.i),hostile=["Rival","Enemy"].includes(relation)&&!pact;
        const row=elem("div","","ko-task ko-known-nation");row.dataset.state=String(rival.i);
        row.append(nationHeading(rival),elem("small",troopCount(rival)+" troops · "+relation+(pact?" · Non-aggression pact":"")));
        row.onpointerenter=()=>highlightNation(rival.i);row.onpointerleave=clearNationHighlight;
        button(row,"Focus",()=>focus(rival,true));
        if(hostile){
          button(row,"Plan military offensive",()=>{chooseTool("inspect");militaryPanel.selectEnemy(rival.i);sideTab="military";Layers.show("military");});
        }
        const actions=relationOptions(relation);
        if(actions.length){const details=elem("details");details.append(elem("summary","Diplomacy"));const names:Record<DiplomaticAction,string>={improve:"Improve relations",trade:"Trade agreement",peace:"Offer peace",alliance:"Alliance",pact:"Non-aggression pact",tribute:"Demand tribute"};
          for(const action of actions)button(details,names[action]+(diplomaticCost[action]?" ("+diplomaticCost[action]+" G)":""),()=>{if(!knownRegion(s.i).nations.has(rival.i))throw Error("Nation is no longer known.");status=diplomacy(c,s,rival,action);record(status,[s.i,rival.i]);(d.yearActions??=[]).push(status);if(action==="trade")rerunEconomy();redraw();},!!d.diplomacyUsed||nation(c,s.i).gold<diplomaticCost[action]||(pact&&(action==="pact"||action==="tribute")));
          details.append(elem("small","One diplomatic action per year. Proposals use simplified deterministic acceptance rules."));row.append(details);}
        list.append(row);
      }
      if(!neighbors.length)list.append(elem("small","No other known nations yet."));
      region.append(list);
      const battles=(d.battles??[]).filter(b=>(b.attacker===s.i||b.defender===s.i||known.nations.has(b.attacker)||known.nations.has(b.defender))&&Events.get(b.event)?.type==="battle").slice(0,8);
      if(battles.length){region.append(elem("h3","Recent battles"));for(const b of battles){const row=elem("div","","ko-task");row.append(elem("small","Year "+b.year+" · "+b.message));button(row,"Watch battle",()=>{chooseTool("inspect");BattleScreen.watch(b.event);});region.append(row);}}
    }
    if(d.localNews?.length){region.append(elem("h3","Recent news"));for(const line of d.localNews)region.append(elem("p",line));}
    if(!known)region.append(elem("p","Choose a surviving nation in the Nation tab."));
    workspace.content.append(region);
  }
  if(reportOpen&&d.report&&sideTab==="history"){const report=elem("section","","ko-report");report.append(elem("h2","Annual report · "+d.report.year));button(report,"Close",()=>{reportOpen=false;});report.append(elem("p",d.report.featured+" · "+d.report.states+" nations · "+d.report.burgs+" burgs · "+nfmt(d.report.people)+" people"));for(const entry of d.report.entries)report.append(elem("p",entry));workspace.content.append(report);}
  const bottom=elem("section","","ko-turn");
  if(o&&s)bottom.append(elem("strong",nation(c,s.i).ap+" / 3 moves"));if(allowance())bottom.append(elem("small",allowance()!.remaining+" paid claim cells remaining"));
  if(o)bottom.append(elem("small",(d.incident&&!d.incident.resolved?"Unresolved local event":canConclude(o)?"Ready to advance":"Unresolved world event will resolve automatically")+" · "+Math.max(0,livingStates().length-1)+" other nations simulating"));
  else bottom.append(elem("small","No featured nation this year"));
  button(bottom,"Advance turn",advance).classList.add("ko-primary");
  if(sideTab==="history"){
    button(workspace.content,"Sync tasks",()=>{reconcile();status="Task progress reconciled with current world data.";});
    button(workspace.content,"Annual report",()=>{reportOpen=!reportOpen;},!d.report);
    if(o&&pack.states[o.state]?.i&&!pack.states[o.state].removed)button(workspace.content,"Focus featured kingdom",()=>focus(pack.states[o.state],true));
  }
  if(status){const msg=elem("small",status,"ko-status");msg.setAttribute("role","status");workspace.content.append(msg);}
  workspace.content.hidden=collapsed;
  panel.append(bottom);
}
function drawPreview():void{
  document.getElementById("ko-preview")?.remove();
  if(hoverCell<0||!campaign||collapsed||!(tool==="found"||tool==="settle"||tool==="develop"||tool==="paint"||tool==="recruit"||tool==="voyage"))hideSiteCard();
  if(collapsed||!campaign||tool==="inspect"||(hoverCell<0&&!trailCells.length))return;
  const view=document.getElementById("viewbox");if(!view)return;
  const group=document.createElementNS("http://www.w3.org/2000/svg","g");group.id="ko-preview";group.setAttribute("pointer-events","none");
  const cells=hoverCell<0?[]:previewCells(hoverCell),valid=cells.length>0;
  if(tool==="trail"&&trailCells.length){const line=document.createElementNS("http://www.w3.org/2000/svg","polyline");line.setAttribute("points",[...trailCells,...cells.slice(1)].map(i=>pack.cells.p[i].join(",")).join(" "));line.setAttribute("fill","none");line.setAttribute("stroke","#b27834");line.setAttribute("stroke-width","3");line.setAttribute("stroke-dasharray","5 3");line.setAttribute("vector-effect","non-scaling-stroke");group.append(line);}
  if(hoverCell<0){view.append(group);return;}
  for(const i of valid?cells:[hoverCell]){
    const p=document.createElementNS("http://www.w3.org/2000/svg","polygon");p.setAttribute("points",Pack.getPolygon(i).map(v=>v.join(",")).join(" "));
    p.setAttribute("fill",valid?"#71ed9f":"#e15b55");p.setAttribute("fill-opacity",".42");p.setAttribute("stroke",valid?"#276c43":"#a12624");p.setAttribute("stroke-width","1.4");p.setAttribute("vector-effect","non-scaling-stroke");group.append(p);
  }view.append(group);
}
function mapCell(e: MouseEvent): number|undefined{
  const map=document.getElementById("map"),view=document.querySelector<SVGGElement>("#viewbox");
  if(!map||!(e.target instanceof Node)||!map.contains(e.target)||!view)return;
  const matrix=view.getScreenCTM();if(!matrix)return;
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  if(p.x<0||p.y<0||p.x>options.map.graph.width||p.y>options.map.graph.height)return;
  return Pack.findCell(p.x,p.y);
}
function drawSelection(): void {
  document.getElementById("ko-selection")?.remove();
  if (selectedCell < 0 || !campaign || collapsed || tool !== "inspect") return;
  const view = document.getElementById("viewbox"); if (!view) return;
  const poly = document.createElementNS("http://www.w3.org/2000/svg","polygon");
  poly.id = "ko-selection"; poly.setAttribute("points",Pack.getPolygon(selectedCell).map(p=>p.join(",")).join(" "));
  poly.setAttribute("fill","#ffcf4b"); poly.setAttribute("fill-opacity",".25"); poly.setAttribute("stroke","#ffcf4b"); poly.setAttribute("stroke-width","2"); poly.setAttribute("vector-effect","non-scaling-stroke"); poly.setAttribute("pointer-events","none"); view.append(poly);
}

function mount():void{
  if(!panel){
    for(const command of MAP_COMMANDS){const run=command.run;command.run=(...args)=>{if(campaign){if(/^(regenerate|openSubmapTool|openTransformTool|openWrapTool|newMap|editHeightmapButton|selectHeightmap)/.test(command.id)){tip("Unavailable during a campaign. Save and leave the campaign first.",false,"warn");return;}tool="inspect";trailCells=[];hoverCell=-1;drawPreview();}return run(...args);};}
    panel=mountWorkspace();
    installBurgDrag(()=>!!campaign&&mapReady&&!busy&&tool==="inspect"&&!militaryPanel.choosing&&!options.app.mode&&!options.map.viewOnly,message=>{status=message;tip(message,false,message.startsWith("Settlement position")?"success":"warn");render();});
    panel.addEventListener("keydown",e=>e.stopPropagation());
    document.addEventListener("pointermove",e=>{
      if(!campaign||collapsed||busy||options.app.mode||tool==="inspect"||e.buttons){hideSiteCard();return;}
      const id=mapCell(e)??-1;if(id!==hoverCell){hoverCell=id;drawPreview();}
      if(id<0||!(tool==="found"||tool==="settle"||tool==="develop"||tool==="paint"||tool==="recruit"||tool==="voyage")){hideSiteCard();return;}
      try{const s=current(),cells=previewCells(id),t=taskFor(tool);showSiteCard(id,{tool,state:s?.i??0,valid:cells.length>0,minimumLand:s?Math.max(10,towns(s.i).length*8):10,setup:!!inSetup(),claim:tool==="paint"?cells:undefined,remaining:tool==="paint"&&claimMode()?allowance()?.remaining:t?t.max-t.done:undefined,unit,count,regiment,unitCost:tool==="recruit"?recruitmentPrice(unit):undefined,affordable:tool==="recruit"&&s?affordableRecruitment(campaign,s).find(u=>u.name===unit)?.count??0:undefined,voyageDistance:tool==="voyage"&&s?voyageSite(s,pack.burgs[voyageOrigin],id):undefined,voyageCost:tool==="voyage"?voyageCost():undefined,voyageSource:pack.burgs[voyageOrigin]?.name},e.clientX,e.clientY);}catch(error){hideSiteCard();console.warn("Site card failed",error);}
    },true);
    document.addEventListener("pointerdown",()=>hideSiteCard(),true);
    document.addEventListener("pointercancel",hideSiteCard,true);
    document.addEventListener("pointerout",e=>{if(!e.relatedTarget)hideSiteCard();},true);
    window.addEventListener("blur",hideSiteCard);
    window.addEventListener("resize",hideSiteCard);
    document.addEventListener("click",e=>{
      if(!campaign||collapsed||busy||options.app.mode||e.button!==0||e.defaultPrevented)return;
      const id=mapCell(e);if(id===undefined){if(e.target instanceof Element&&e.target.closest("#optionsContainer,#dialogs")){tool="inspect";trailCells=[];hoverCell=-1;drawPreview();}return;}selectedCell=id;
      if(tool==="inspect"){
        const s=current(),target=e.target instanceof Element?e.target:null;
        if(!inSetup()&&s&&(sideTab==="military"&&militaryPanel.choosing||target?.closest("#military [data-state][data-id]")?.getAttribute("data-state")===String(s.i))){e.stopImmediatePropagation();safe(()=>{militaryPanel.mapClick(requireGame(),s,id,target);sideTab="military";});return;}
        executeMap(id);drawSelection();setTimeout(render,0);return;
      }
      e.stopImmediatePropagation();
      safe(()=>executeMap(id));hoverCell=-1;drawPreview();drawSelection();
    },true);
    document.addEventListener("keydown",e=>{if(campaign&&(e.code==="F2"||(e.shiftKey&&["KeyW","KeyH"].includes(e.code)))){e.preventDefault();e.stopImmediatePropagation();}},true);
    document.addEventListener("keyup",e=>{if(campaign&&(e.code==="F2"||(e.shiftKey&&["KeyW","KeyH"].includes(e.code)))){e.preventDefault();e.stopImmediatePropagation();}},true);
    document.addEventListener("keyup",e=>{if(campaign&&e.shiftKey&&tool!=="inspect"){tool="inspect";trailCells=[];hoverCell=-1;drawPreview();}},true);
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&campaign&&militaryPanel.choosing){militaryPanel.cancel();render();return;}if(e.key==="Escape"&&campaign&&!collapsed&&tool!=="inspect"&&!options.app.mode){chooseTool("inspect");render();}});
    window.addEventListener("kingdomos:map-tooltip",e=>{
      if(campaign&&!collapsed&&!options.app.mode&&(tool==="found"||tool==="settle"||tool==="develop"||tool==="paint"||tool==="recruit"||tool==="voyage")&&siteCardVisible())e.preventDefault();
    });
  }render();
}
window.addEventListener("map:generated",()=>{
  if(!gameRequested())return;
  document.title=GAME_NAME+" — independent world simulation";
  militaryPanel.reset();hideSiteCard();mapReady=true;selectedCell=-1;hoverCell=-1;tool="inspect";trailCells=[];inspected=0;brush=3;sideTab="history";
  if(pending){
    const loaded=pending;pending=null;clearTimeout(pendingTimer);busy=false;
    const header=loaded.world.split("\r\n")[0].split("|");
    if(header[3]===options.map.seed&&header[4]===String(options.map.graph.width)&&header[5]===String(options.map.graph.height)){
      campaign=loaded.campaign;campaign.phase??="play";options.map.lore.calendar.year=campaign.year;Burgs.autoConnectRoutes=false;
      if(!inSetup()){
        const d=director(campaign);const wasRuler=d.mode==="ruler";d.mode="ruler";d.ruler=wasRuler?d.ruler:campaign.active||d.opportunity?.state||livingStates()[0]?.i;
        if(!wasRuler||!d.opportunity||d.opportunity.state!==d.ruler)nextOpportunity();
        else {campaign.active=d.ruler??0;inspected=campaign.active;reconcile();
          if(!d.flexibleActions&&d.opportunity){const n=nation(campaign,campaign.active);n.ap=Math.min(n.ap,Math.max(0,3-d.opportunity.tasks.filter(t=>t.done>0).length));const f=surveyWorld(campaign.active).find(v=>v.state.i===campaign!.active)?.facts;if(f){for(const t of rulerActions(f))if(!d.opportunity.tasks.some(old=>old.kind===t.kind))d.opportunity.tasks.push(t);}d.flexibleActions=true;}
        }
      }
      status="Campaign restored.";
    }else{campaign=null;status="Loaded map does not match the campaign.";}
  }else{campaign=null;status="";}
  setTimeout(mount,0);
});
