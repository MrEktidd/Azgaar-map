// Pure scheduling and opportunity rules. Simulation adapters provide facts, never UI state.
import { random, type Campaign, type DirectorState, type HistoricalTask, type Opportunity, type TaskKind } from "./rules";
export type Facts = {
  id: number; frontier: number; empty: number; market: number; recruit: boolean;
  develop: number; rebels: number; cede: number; prosperity: number; stability: number;
  food: boolean; building: boolean; foodImported?: boolean; lowNeeds?: boolean; importDependence?: string; exportable?: boolean; roads?: number; trails?: number; migration?: boolean; expansion?: number; land?: number;
};
export function director(c: Campaign): DirectorState {
  return c.director ??= { mode:"director",last:0,seen:{},opportunity:null,completed:0 };
}
function weighted<T>(c: Campaign, entries: {value:T; weight:number}[]): T | undefined {
  if(!entries.length)return undefined;
  let roll=random(c)*entries.reduce((sum,e)=>sum+e.weight,0);
  for(const e of entries){roll-=e.weight;if(roll<0)return e.value;}
  return entries.at(-1)?.value;
}
export function selectFeatured(c: Campaign, facts: Facts[]): Facts | undefined {
  const d=director(c);
  if(d.mode==="ruler")return facts.find(f=>f.id===d.ruler);
  const pool=facts.length>1?facts.filter(f=>f.id!==d.last):facts;
  const f=weighted(c,pool.map(f=>({value:f,weight:1+Math.min(12,c.turn-(d.seen[f.id]??0))*0.4+(1-f.stability)*1.5+(f.frontier?0.7:0)+(d.newborns?.includes(f.id)?8:0)})));
  if(f){d.last=f.id;d.seen[f.id]=c.turn;d.newborns=d.newborns?.filter(id=>id!==f.id);}
  return f;
}
export function available(f: Facts, kind: TaskKind): boolean {
  switch(kind){
    case "expand":return f.frontier>0;
    case "settle":return f.empty>0&&f.food;
    case "market":return f.market>0&&f.building;
    case "recruit":return f.recruit;
    case "develop":return f.develop>0;
    case "secede":return f.rebels>0;
    case "cede":return f.cede>0;
    case "found":return f.migration??f.frontier>0;
    case "trail":return (f.trails??0)>0;
    case "road":return (f.roads??0)>0&&f.building;
    case "voyage":return false; // source eligibility is live in the ruler menu
  }
}
const task=(kind:TaskKind,min:number,max:number):HistoricalTask=>({kind,min,max,done:0,committed:0});
export function createOpportunity(c:Campaign,f:Facts):Opportunity {
  type Candidate={title:string;description:string;major:HistoricalTask;weight:number;extras:TaskKind[]};
  const choices:Candidate[]=[];
  const add=(kind:TaskKind,title:string,description:string,min:number,max:number,weight:number,extras:TaskKind[])=>{
    if(available(f,kind))choices.push({title,description,major:task(kind,min,max),weight,extras});
  };
  add("expand","Population boom","Families seek new land. Guide settlement of the frontier.",0,Math.min(18,Math.max(1,f.expansion??3)),f.food?(f.land??10)<10?12:5:2,["settle","trail","develop"]);
  add("settle","A growing people","Food production supports a new settlement. Choose its site.",0,1,4,["expand","trail","market"]);
  add("market","A commercial awakening","Construction goods and trade support a new market center.",0,1,4,["trail","settle","develop"]);
  add("recruit","The call to arms","Available manpower and supplies allow a new regiment or reinforcements.",0,1,4,["develop","market"]);
  add("develop","An age of invention","Improve one populated cell. Compare technological thresholds and local production before choosing.",0,1,3,["market","settle"]);
  add("secede","The seeds of rebellion","A settlement breaks with the ruling power. Choose which burg leads the revolt.",1,1,1+(1-f.stability)*5,[]);
  add("cede","A frontier defeat","Enemy forces demand concessions. Choose a border cell to surrender.",1,Math.min(3,f.cede),2,["develop"]);
  add("found","A people on the move","An expedition seeks a new homeland. Found an independent kingdom on neutral land, near or far from its origin.",0,1,2,["settle","develop"]);
  add("trail","Paths between peoples","Choose a route between two settlements. Add waypoints to shape its course.",0,1,5,["market","develop"]);
  if(f.foodImported||f.lowNeeds)add("expand","Secure the necessities","Households depend on imported food or struggle to meet basic needs. Seek productive land and local resources.",0,Math.min(18,Math.max(1,f.expansion??3)),10,["develop","trail","market"]);
  if(f.importDependence)add("develop","Reduce import dependence","The realm relies on imported "+f.importDependence+". Investigate local deposits and technology to diversify production.",0,1,8,["expand","market","trail"]);
  if(f.exportable)add("market","An opportunity for commerce","Recorded output and trade suggest opportunities to connect producers and markets.",0,1,7,["trail","road","develop"]);
  add("road","The roads of commerce","Invest in upgrading an established trail to a road.",0,1,3,["market","develop"]);
  const pool=director(c).mode==="ruler"?choices.filter(v=>!['found','secede','cede'].includes(v.major.kind)):choices;
  const chosen=weighted(c,pool.map(v=>({value:v,weight:v.weight})));
  if(!chosen)return {state:f.id,title:"A quiet year",description:"No major intervention is possible. Other civilizations continue their own history.",tasks:[]};
  const tasks=[chosen.major];
  for(const kind of chosen.extras.filter(k=>k!==chosen.major.kind&&available(f,k)).slice(0,2))tasks.push(task(kind,0,kind==="expand"?Math.max(1,Math.min(12,f.expansion??3)):1));
  return {state:f.id,title:chosen.title,description:chosen.description,tasks};
}
export function pendingTask(c:Campaign,kind:TaskKind):HistoricalTask|undefined {
  const o=director(c).opportunity;
  return o?.tasks.find(t=>t.kind===kind&&t.done<t.max);
}
export function canConclude(o:Opportunity|null):boolean {
  return !o||o.tasks.every(t=>t.done>=t.min);
}
export function progressTask(task:HistoricalTask,amount:number):void {
  if(!Number.isInteger(amount)||amount<1||task.done+amount>task.max)throw Error("Action exceeds this opportunity's limit");
  task.done+=amount;
  // Once a guided action is spent, later snapshot reconciliation cannot refund it.
  task.committed=task.done;
}

/** Native edits may exceed the event budget; progress is capped, not the world. */
export function reconcileProgress(task:HistoricalTask,measured:number):void {
  task.done=Math.max(0,Math.min(task.max,Math.max(task.committed??0,Math.floor(measured))));
}

// Ruler campaigns retain the opportunity system, but never rotate control away from the player.
export function rulerActions(f:Facts):HistoricalTask[]{
  const kinds:TaskKind[]=["expand","settle","develop","recruit","market","trail","road","voyage"];
  return kinds.map(kind=>task(kind,0,kind==="expand"?Math.max(3,Math.min(45,(f.expansion??3)*3)):3));
}
export function rulerOpportunity(c:Campaign,f:Facts,hasArmy:boolean):Opportunity{
  const o=createOpportunity(c,f),actions=rulerActions(f);
  const preferred:TaskKind[]=[...(!hasArmy&&f.recruit?["recruit" as const]:[]),...(f.frontier&&(f.land??0)<16?["expand" as const]:[]),...o.tasks.map(t=>t.kind)];
  actions.sort((a,b)=>(preferred.includes(a.kind)?preferred.indexOf(a.kind):99)-(preferred.includes(b.kind)?preferred.indexOf(b.kind):99));
  return {...o,title:!hasArmy&&f.recruit?"Establish your defences":o.title,description:(!hasArmy&&f.recruit?"Raise a force to protect your realm. ":o.description+" ")+"Choose any three yearly actions; historical opportunities are recommendations.",tasks:actions};
}

/** Older saves did not distinguish guided actions from native edits. Preserve their existing credit for the current year. */
export function restoreTaskCredit(task:HistoricalTask):void {
  if(task.committed===undefined)task.committed=Math.max(0,Math.min(task.max,task.done));
}
