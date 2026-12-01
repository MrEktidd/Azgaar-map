// Campaign-only state; Azgaar remains the source of truth for world entities.
export const START_GOLD = 500;
export const ACTIONS = 3;
export const YEARS_PER_TURN = 1;
export const CARDS = ["expand", "settle", "market", "road", "develop", "recruit", "diplomacy", "culture", "faith", "attack"] as const;
export type Card = (typeof CARDS)[number];
export const COST: Record<Card, number> = { expand: 55, settle: 100, market: 110, road: 70, develop: 90, recruit: 85, diplomacy: 35, culture: 40, faith: 40, attack: 65 };
import type { ClaimAllowance } from "./expansion";
export type Nation = { gold: number; ap: number; income: number; claim?:ClaimAllowance };
export type Crisis = { kind: "harvest" | "trade" | "unrest"; state: number; burg: number };
export type TaskKind = "expand" | "settle" | "market" | "recruit" | "develop" | "secede" | "cede" | "found" | "road" | "trail" | "voyage";
export type HistoricalTask = { kind: TaskKind; min: number; max: number; done: number; committed?: number };
export type Opportunity = { state: number; title: string; description: string; tasks: HistoricalTask[] };
export type TurnBaseline = { state: number; land: number[]; burgs: number[]; markets: number[]; roads: number[]; trails?: number[]; development: Record<number,number>; troops: number; nations: number[]; neighbors: number[] };
export type AnnualReport = { year:number; featured:string; entries:string[]; states:number; burgs:number; people:number };
export type LocalIncident = { kind: "raid" | "rebellion"; actor: number; target: number; burg?: number; resolved?: string };
export type CampaignBattleRecord = { event:number; year:number; attacker:number; defender:number; message:string };
export type DirectorState = { flexibleActions?: boolean; diplomacyUsed?: boolean; pacts?: {a:number;b:number;until:number}[]; battles?: CampaignBattleRecord[]; incident?: LocalIncident; localNews?: string[]; yearActions?: string[]; raidUsed?: boolean; migrationFoundings?: number[]; newborns?: number[]; baseline?: TurnBaseline; report?: AnnualReport; regional?: number; regionalResolved?: boolean; legacyCredit?: boolean; mode: "director" | "ruler"; ruler?: number; last: number; seen: Record<number, number>; opportunity: Opportunity | null; objective?: "chronicle"; completed: number };
import type { MilitaryCampaign } from "./military/types";
export type Campaign = { military?: MilitaryCampaign; director?: DirectorState; version: 1; phase?: "setup" | "play"; year: number; turn: number; rng: number; active: number; nations: Record<number, Nation>; hand: Card[]; crisis: Crisis | null; log: string[] };
export function random(c: Campaign): number {
  let n = c.rng >>> 0 || 1;
  n ^= n << 13; n ^= n >>> 17; n ^= n << 5;
  c.rng = n >>> 0;
  return c.rng / 4294967296;
}
export function draft(c: Campaign): Card[] {
  const choices = [...CARDS];
  const hand: Card[] = [];
  while (hand.length < 3) hand.push(choices.splice(Math.floor(random(c) * choices.length), 1)[0]);
  return hand;
}
export function newCampaign(year: number, seed: string): Campaign {
  let rng = 2166136261;
  for (const char of seed) rng = Math.imul(rng ^ char.charCodeAt(0), 16777619);
  const c: Campaign = { version: 1, year, turn: 1, rng: rng >>> 0, active: 0, nations: {}, hand: [], crisis: null, log: [] };
  c.hand = draft(c);
  return c;
}
export function nation(c: Campaign, id: number): Nation {
  return c.nations[id] ??= { gold: START_GOLD, ap: ACTIONS, income: 0 };
}
export function spendAction(c:Campaign,id:number):void{const n=nation(c,id);if(n.ap<1)throw Error("No yearly actions remaining");n.ap--;}
export function price(c: Campaign, card: Card): number {
  return Math.ceil(COST[card] * (c.hand.includes(card) ? 0.65 : 1));
}
export function canPay(c: Campaign, id: number, card: Card): boolean {
  const n = nation(c, id);
  return n.ap >= 1 && n.gold >= price(c, card);
}
export function pay(c: Campaign, id: number, card: Card): void {
  if (!canPay(c, id, card)) throw new Error("Not enough gold or actions");
  const n = nation(c, id);
  n.gold -= price(c, card); n.ap--;
}
/** Native finance is one representative day, NOT an accumulated balance. */
export function turnIncome(net: number): number {
  return Number.isFinite(net) ? Math.max(-250, Math.min(250, Math.round(net * 0.1))) : 0;
}
export function creditTurn(c: Campaign, id: number, net: number): void {
  const n = nation(c, id);
  n.income = turnIncome(net); n.gold += n.income; n.ap = ACTIONS; delete n.claim;
}
export function frontier(seed: number, count: number, neighbors: (i: number) => readonly number[], eligible: (i: number) => boolean): number[] {
  const queue = [seed], seen = new Set<number>(), result: number[] = [];
  for (let cursor = 0; cursor < queue.length && result.length < count; cursor++) {
    const cell = queue[cursor];
    if (seen.has(cell)) continue;
    seen.add(cell);
    if (!eligible(cell)) continue;
    result.push(cell); queue.push(...neighbors(cell));
  }
  return result;
}
export function advanceClock(c: Campaign): void {
  c.turn++; c.year += YEARS_PER_TURN; c.hand = draft(c);
}

/** Accept an owned border cell or adjacent neutral land; never cross a rival or water. */
export function frontierBrush(seed: number,count: number,state: number,neighbors: (i:number)=>readonly number[],owner: (i:number)=>number,land: (i:number)=>boolean): number[]{
  if(!land(seed))return [];
  const eligible=(i:number)=>land(i)&&owner(i)===0;
  const start=owner(seed)===state?neighbors(seed).find(eligible):seed;
  if(start===undefined||!eligible(start)||!neighbors(start).some(i=>owner(i)===state))return [];
  return frontier(start,count,neighbors,eligible);
}

// Find a connected segment between player-chosen waypoints. No crossings of forbidden cells.
export function pathBetween(start:number,end:number,neighbors:(i:number)=>readonly number[],eligible:(i:number)=>boolean):number[]{
  if(!eligible(start)||!eligible(end))return [];
  const queue=[start],previous=new Map<number,number>([[start,-1]]);
  for(let k=0;k<queue.length;k++){
    const i=queue[k];
    if(i===end){const path:number[]=[];for(let j=i;j!==-1;j=previous.get(j)!)path.push(j);return path.reverse();}
    for(const n of neighbors(i))if(!previous.has(n)&&eligible(n)){previous.set(n,i);queue.push(n);}
  }
  return [];
}
