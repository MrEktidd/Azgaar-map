import { Military } from "@/model/political/military-generator";
import { RegimentEditor } from "@/controllers/political/military/regiment-editor";
import { zoomTo } from "@/ui/map/zoom";
import { Layers } from "@/renderers/layers";
import { Events } from "@/model/story/events";
import { BattleScreen } from "@/controllers/political/battle/battle-screen";
import type { State } from "@/model/political/states-generator";
import { nation,type Campaign } from "../rules";
import { landForces } from "../campaign-battles";
import { pactActive } from "../diplomacy";
import { baseAt,cellAt,hostile,supply } from "../military/campaign-pathfinding";
import { issueOrder,orderFor,orderPreview } from "../military/army-orders";
import { military,regiment } from "../military/state";
import { concludePeace,declareWar,peaceInfo,setGoal } from "../military/occupation";
import { landUnits,manpower,crewCount,quoteRecruitment,recruitBatch,recruitmentPrice } from "../military/recruitment";
import { manageRegiment } from "../military/regiment-management";
import type { OrderKind } from "../military/types";
import { drawOccupation,drawOrderPaths,clearOrderPaths } from "./military-overlay";
type Callbacks={run:(fn:()=>void)=>void;changed:(message:string,ids?:number[])=>void;known:()=>Set<number>};
const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text="",cls=""):HTMLElementTagNameMap[K]=>{const e=document.createElement(tag);e.textContent=text;e.className=cls;return e;};
const line=(p:HTMLElement,text:string)=>p.append(el("small",text));
const labelCell=(i:number|undefined)=>i===undefined?"Unknown":pack.burgs[pack.cells.burg[i]]?.name??"Cell "+i;
const button=(p:HTMLElement,text:string,fn:()=>void,disabled=false)=>{const b=el("button",text);b.type="button";b.disabled=disabled;b.onclick=fn;p.append(b);return b;};
const select=(p:HTMLElement,label:string,entries:[string,string][],value:string,change:(v:string)=>void)=>{const l=el("label",label),s=el("select");for(const [v,n] of entries){const o=el("option",n);o.value=v;s.append(o);}s.value=value;s.onchange=()=>change(s.value);l.append(s);p.append(l);return s;};
const fmt=(n:number)=>Math.round(n).toLocaleString();
export class MilitaryPanel {
  private state=0;
  private selected=new Set<number>();
  private draft:OrderKind|null=null;
  private target:number|undefined;
  private targetRegiment:number|undefined;
  private enemy=0;
  private counts:Record<string,number>={};
  private burg=0;
  private reinforce=-1;
  private showOccupation=true;
  private watchOnAdvance=false;
  private openRecruit=false;
  private reparations=0;
  reset(){this.state=0;this.selected.clear();this.cancel();this.counts={};this.burg=0;this.reinforce=-1;this.openRecruit=false;this.enemy=0;}
  cancel(){this.draft=null;this.target=undefined;this.targetRegiment=undefined;clearOrderPaths();}
  selectEnemy(id:number){this.enemy=id;this.cancel();}
  private sync(s:State){if(this.state!==s.i){const enemy=this.enemy;this.reset();this.state=s.i;this.enemy=enemy;}for(const id of this.selected)if(!regiment(s.i,id))this.selected.delete(id);}
  get choosing(){return this.draft!==null;}
  watchAfterAdvance(c:Campaign,previous:Set<number>){if(!this.watchOnAdvance)return;const latest=c.director?.battles?.find(b=>(b.attacker===c.active||b.defender===c.active)&&!previous.has(b.event));if(latest&&Events.get(latest.event)?.type==="battle")BattleScreen.watch(latest.event);}

  mapClick(c:Campaign,s:State,cell:number,target:Element|null):boolean{
    this.sync(s);
    const node=target?.closest<SVGElement>("#military [data-state][data-id]");
    if(this.draft){
      this.target=cell;this.targetRegiment=undefined;
      if(this.draft==="attack"){
        if(!node)throw Error("Click an enemy regiment to attack.");
        const id=Number(node.dataset.state),r=regiment(id,Number(node.dataset.id)),at=r&&cellAt(r);
        if(!r||at===undefined||!hostile(c,s.i,id))throw Error("Choose a reachable enemy land regiment.");
        this.enemy=id;this.target=at;this.targetRegiment=r.i;
      }
      if(this.draft==="occupy"){const owner=pack.cells.state[cell];if(!hostile(c,s.i,owner))throw Error("Select land belonging to an enemy.");this.enemy=owner;}
      return true;
    }
    if(node&&Number(node.dataset.state)===s.i){const id=Number(node.dataset.id);if(regiment(s.i,id)){this.selected=new Set([id]);return true;}}
    return false;
  }
  focusRegiment(s:State,id:number){const r=regiment(s.i,id);if(r){this.selected=new Set([id]);this.cancel();zoomTo(r.x,r.y,6,0);}}
  overlays(c:Campaign|null,active:boolean){
    drawOccupation(c,this.showOccupation);
    if(!c||!active){clearOrderPaths();return;}
    const s=pack.states[c.active];if(!s?.i||s.removed){clearOrderPaths();return;}
    if(this.draft&&this.target!==undefined){
      try{const p=orderPreview(c,s.i,[...this.selected],this.draft,this.target,this.draft==="attack"||this.draft==="occupy"?this.enemy:undefined);drawOrderPaths(p.plans.map(o=>o.path));return;}catch{clearOrderPaths();return;}
    }
    drawOrderPaths(military(c).orders.filter(o=>o.state===s.i&&this.selected.has(o.regiment)).map(o=>o.path));
  }
  render(p:HTMLElement,c:Campaign,s:State,cb:Callbacks){
    this.sync(s);const m=military(c),n=nation(c,s.i),regiments=landForces(s),selected=regiments.filter(r=>this.selected.has(r.i));
    p.classList.add("ko-military");
    p.append(el("h2",s.name+" · Military"));
    const stats=el("div","","ko-econ-stats");for(const [k,v] of [["Land units",fmt(regiments.reduce((sum,r)=>sum+Military.getTroops(r.a),0))],["Military personnel",fmt((s.military??[]).reduce((sum,r)=>sum+crewCount(r),0))],["Available manpower",fmt(manpower(s))],["Native upkeep",fmt(Military.getUpkeep(s.i)*100)+"%"]]){const box=el("div");box.append(el("small",k),el("strong",v));stats.append(box);}p.append(stats);
    line(p,n.ap+" / 3 yearly moves · "+fmt(n.gold)+" G");
    const toggle=el("label","Show occupied territory"),check=el("input");check.type="checkbox";check.classList.add("native");check.checked=this.showOccupation;check.onchange=()=>{this.showOccupation=check.checked;this.overlays(c,true);};toggle.append(check);p.append(toggle);
    const watching=el("label","Watch new battle after advancing"),watch=el("input");watch.type="checkbox";watch.classList.add("native");watch.checked=this.watchOnAdvance;watch.onchange=()=>{this.watchOnAdvance=watch.checked;};watching.append(watch);p.append(watching);
    button(p,this.openRecruit?"Close recruitment":"Raise new regiment",()=>cb.run(()=>{this.openRecruit=!this.openRecruit;this.reinforce=-1;this.counts={};}),false);
    if(this.openRecruit)this.renderRecruit(p,c,s,cb);
    p.append(el("h3","Regiments"));
    if(!regiments.length)line(p,"No land forces. Raise a regiment to begin.");
    for(const r of regiments){
      const row=el("div","","ko-regiment"),head=el("label",r.name+" · "+Military.getTroops(r.a)+" units"),pick=el("input");pick.type="checkbox";pick.classList.add("native");pick.checked=this.selected.has(r.i);pick.setAttribute("aria-label","Select "+r.name);pick.onchange=()=>cb.run(()=>{this.cancel();if(pick.checked)this.selected.add(r.i);else this.selected.delete(r.i);});head.append(pick);row.append(head);
      const at=cellAt(r),base=baseAt(r),order=orderFor(c,r);line(row,labelCell(at)+" · Base: "+labelCell(base)+" · "+supply(c,r).label);
      line(row,Object.entries(r.u).filter(([,v])=>Military.getTroops(v)>0).map(([u,v])=>Military.getTroops(v)+" "+u).join(" · "));
      line(row,order?order.kind+" → "+labelCell(order.destination):"Awaiting orders");
      const actions=el("div","","ko-mil-buttons");button(actions,"Focus",()=>cb.run(()=>this.focusRegiment(s,r.i)));button(actions,"Reinforce",()=>cb.run(()=>{this.openRecruit=true;this.reinforce=r.i;this.burg=base===undefined?0:pack.cells.burg[base];this.counts={};}),n.ap<1||at!==base||base===undefined||!pack.cells.burg[base]);button(actions,"Native editor",()=>{RegimentEditor.open("#regiment"+s.i+"-"+r.i);});row.append(actions);
      const details=el("details");details.append(el("summary","Manage regiment"));const name=el("input");name.value=r.name;name.maxLength=70;name.setAttribute("aria-label","Regiment name");details.append(name);button(details,"Rename",()=>cb.run(()=>{if(!name.value.trim())throw Error("Enter a regiment name.");r.name=name.value.trim();cb.changed("Renamed regiment.",[s.i]);}));
      const safeBase=at!==undefined&&pack.cells.state[at]===s.i&&!!pack.cells.burg[at];
      button(details,"Split regiment (1 move)",()=>cb.run(()=>{manageRegiment(c,s.i,r.i,"split");cb.changed(r.name+" split into two regiments.",[s.i]);}),!safeBase||n.ap<1);
      const other=regiments.find(t=>t.i!==r.i&&cellAt(t)===at&&baseAt(t)===base);
      if(other)button(details,"Merge into "+other.name+" (1 move)",()=>cb.run(()=>{manageRegiment(c,s.i,r.i,"merge",other.i);cb.changed("Regiments merged.",[s.i]);}),!safeBase||n.ap<1);
      button(details,"Set current settlement as base (1 move)",()=>cb.run(()=>{manageRegiment(c,s.i,r.i,"base");cb.changed(r.name+" relocated its base.",[s.i]);}),!safeBase||n.ap<1);
      button(details,"Disband (1 move)",()=>cb.run(()=>{if(!window.confirm("Disband "+r.name+"?"))return;manageRegiment(c,s.i,r.i,"disband");cb.changed(r.name+" disbanded.",[s.i]);}),!safeBase||n.ap<1);row.append(details);p.append(row);
    }
    p.append(el("h3","Campaign orders"));line(p,selected.length+" selected. One coordinated order costs one move. Orders execute on Advance turn.");
    const actions=el("div","","ko-mil-buttons");
    for(const [kind,name] of [["march","March"],["defend","Defend"],["garrison","Garrison"],["attack","Attack"],["occupy","Occupy"],["return","Return to base"]] as [OrderKind,string][]){
      button(actions,name,()=>cb.run(()=>{this.cancel();this.draft=kind;if(kind==="return")this.target=0;Layers.show("military");}),!selected.length||n.ap<1);
    }p.append(actions);
    if(this.draft){
      const box=el("div","","ko-order-draft");box.append(el("strong","Order: "+this.draft));line(box,this.target===undefined?"Click a destination on the map.":this.draft==="return"?"Return each selected regiment to its own base.":labelCell(this.target));
      if(this.target!==undefined){
        try{
          const enemy=this.draft==="attack"||this.draft==="occupy"?this.enemy:undefined;
          const q=orderPreview(c,s.i,[...this.selected],this.draft,this.target,enemy);
          for(let i=0;i<q.plans.length;i++)line(box,regiment(s.i,q.plans[i].regiment)?.name+" · "+Math.ceil(q.details[i].days)+" marching days · "+q.details[i].seasons+" season(s)");
          if(enemy){const target=this.target;const defenders=landForces(pack.states[enemy]).filter(r=>{const i=cellAt(r);return i!==undefined&&(i===target||pack.cells.c[target].includes(i));});line(box,"Nearby defenders: "+fmt(defenders.reduce((sum,r)=>sum+Military.getTroops(r.a),0))+" units · relative power "+fmt(defenders.reduce((sum,r)=>sum+Military.getRegimentPower(r),0)));}
          button(box,"Confirm order (1 move)",()=>cb.run(()=>{const kind=this.draft!,target=this.target!,id=this.targetRegiment;issueOrder(c,s.i,[...this.selected],kind,target,enemy,id);this.cancel();cb.changed("Issued "+kind+" orders to "+selected.length+" regiment(s).",[s.i,...(enemy?[enemy]:[])]);}),n.ap<1);
        }catch(error){line(box,error instanceof Error?error.message:String(error));}
      }
      button(box,"Cancel order draft",()=>cb.run(()=>this.cancel()));p.append(box);
    }
    p.append(el("h3","Wars & peace"));
    const candidates=[...new Set([...cb.known(),...pack.states.filter(t=>t?.i&&!t.removed&&hostile(c,s.i,t.i)).map(t=>t.i)])].filter(id=>id!==s.i&&pack.states[id]?.i&&!pack.states[id].removed);
    if(!candidates.includes(this.enemy))this.enemy=candidates[0]??0;
    select(p,"Opponent",[[ "0","Choose nation"],...candidates.map(id=>[String(id),pack.states[id].name] as [string,string])],String(this.enemy),v=>cb.run(()=>{this.enemy=Number(v);this.reparations=0;}));
    const opponent=pack.states[this.enemy];if(opponent?.i&&!opponent.removed){
      const enemy=this.enemy,relation=s.diplomacy?.[enemy]??"Neutral";
      line(p,relation+(pactActive(c,s.i,enemy)?" · Non-aggression pact":""));
      if(!hostile(c,s.i,enemy)){
        button(p,"Declare war",()=>cb.run(()=>{if(!window.confirm("Declare war on "+opponent.name+"?"))return;if(c.director?.diplomacyUsed)throw Error("Diplomacy already used this year.");declareWar(c,s.i,enemy);if(c.director)c.director.diplomacyUsed=true;setGoal(c,s.i,enemy,"tribute",[]);cb.changed(s.name+" declared war on "+opponent.name+".",[s.i,enemy]);}),!["Rival","Suspicion"].includes(relation)||pactActive(c,s.i,enemy)||!!c.director?.diplomacyUsed);
      }else{
        const info=peaceInfo(c,s.i,enemy),goal=m.goals.find(g=>g.state===s.i&&g.enemy===enemy);
        line(p,"War score: "+(info.score>=0?"+":"")+info.score+" · "+info.wins+" wins / "+info.losses+" losses");
        line(p,"Occupied: "+info.held.length+" · Lost: "+info.lost.length+" · Transferable: "+info.cells.length);
        line(p,"Objective: "+(goal?goal.kind+(goal.cells.length?" · "+goal.cells.map(labelCell).join(", "):""):"Defensive"));
        button(p,"Set punitive objective",()=>cb.run(()=>setGoal(c,s.i,enemy,"tribute",[])));
        button(p,"Set defensive objective",()=>cb.run(()=>setGoal(c,s.i,enemy,"defensive",[])));
        const reparations=el("input");reparations.type="number";reparations.min="0";reparations.max=String(Math.max(0,Math.floor(nation(c,enemy).gold)));reparations.value=String(this.reparations);reparations.setAttribute("aria-label","Reparations gold");reparations.oninput=()=>{this.reparations=Number(reparations.value);};const label=el("label","Requested reparations (G)");label.append(reparations);p.append(label);
        const settle=(annex:boolean)=>cb.run(()=>{if(c.director?.diplomacyUsed)throw Error("Diplomacy already used this year.");const message=concludePeace(c,s.i,enemy,annex,this.reparations);if(c.director)c.director.diplomacyUsed=true;this.cancel();cb.changed(message,[s.i,enemy]);});
        button(p,"Negotiate peace",()=>settle(false),!!c.director?.diplomacyUsed);
        button(p,"Annex occupied frontier & make peace",()=>settle(true),!info.cells.length||!!c.director?.diplomacyUsed);
        line(p,"Peace costs 4 score per cell, +12 per burg, +1 per 5 G. Capital cells are not transferable in this release. A peace treaty lasts three years.");
      }
    }
    const battles=(c.director?.battles??[]).filter(b=>(b.attacker===s.i||b.defender===s.i)&&Events.get(b.event)?.type==="battle").slice(0,12);
    if(battles.length){p.append(el("h3","Battle reports"));for(const b of battles){const row=el("div","","ko-task");line(row,"Year "+b.year+" · "+b.message);button(row,"Watch battle",()=>BattleScreen.watch(b.event));p.append(row);}}
  }
  private renderRecruit(p:HTMLElement,c:Campaign,s:State,cb:Callbacks){
    const box=el("div","","ko-recruitment");box.append(el("h3",this.reinforce<0?"Mixed-unit recruitment":"Reinforce "+(regiment(s.i,this.reinforce)?.name??"regiment")));
    const burgs=pack.burgs.filter(b=>b?.i&&!b.removed&&b.state===s.i);if(!burgs.some(b=>b.i===this.burg))this.burg=burgs[0]?.i??0;
    const sel=select(box,"Recruit at",burgs.map(b=>[String(b.i),b.name??"Settlement"]),String(this.burg),v=>cb.run(()=>{this.burg=Number(v);this.counts={};}));sel.disabled=this.reinforce>=0;
    const summary=el("div","","ko-recruit-summary"),confirm=el("button","Confirm recruitment (1 move)");confirm.type="button";
    const update=()=>{const q=quoteRecruitment(s,this.counts,pack.burgs[this.burg]?.cell);summary.replaceChildren();line(summary,q.total+" units · "+q.people+" personnel / "+q.available+" available");line(summary,q.cost+" G · "+fmt(nation(c,s.i).gold)+" G in treasury");if(q.reason)line(summary,q.reason);confirm.disabled=!!q.reason||q.cost>nation(c,s.i).gold||nation(c,s.i).ap<1||!this.burg;};
    for(const u of landUnits()){const label=el("label",u.name+" ("+recruitmentPrice(u.name)+" G)"),input=el("input");input.type="number";input.min="0";input.max="100";input.step="1";input.value=String(this.counts[u.name]??0);input.setAttribute("aria-label","Recruit "+u.name);input.oninput=()=>{this.counts[u.name]=Number(input.value);update();};label.append(input);box.append(label);}
    confirm.onclick=()=>cb.run(()=>{const id=recruitBatch(c,s,this.counts,this.burg,this.reinforce<0?undefined:this.reinforce);this.selected=new Set([id]);this.openRecruit=false;this.counts={};Layers.show("military");cb.changed("Raised or reinforced "+(s.military?.find(r=>r.i===id)?.name??"a regiment")+".",[s.i]);});
    box.append(summary,confirm);update();p.append(box);
  }
}
