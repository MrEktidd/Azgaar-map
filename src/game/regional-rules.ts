// Local awareness is measured in adjacent land cells, not screen pixels.
export function knownRadius(development:number):number{return Math.max(8,Math.min(24,8+Math.floor(development/3)));}
export function regionDistances(seeds:readonly number[],radius:number,neighbors:(i:number)=>readonly number[],land:(i:number)=>boolean):Map<number,number>{
  const distance=new Map<number,number>(),queue:number[]=[];
  for(const i of seeds)if(land(i)&&!distance.has(i)){distance.set(i,0);queue.push(i);}
  for(let k=0;k<queue.length;k++){const i=queue[k],n=distance.get(i)!;if(n>=radius)continue;for(const j of neighbors(i))if(land(j)&&!distance.has(j)){distance.set(j,n+1);queue.push(j);}}
  return distance;
}
export function raidChance(attacker:number,defender:number):number{
  if(attacker<=0)return 0;if(defender<=0)return 1;
  return attacker/(attacker+defender*1.2);
}
