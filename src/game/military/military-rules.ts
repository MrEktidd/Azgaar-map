// Pure graph and campaign policy, independent of map globals.
export type MarchPath={cells:number[];cost:number};
export function cheapestPath(start:number,end:number,neighbors:(i:number)=>readonly number[],passable:(i:number)=>boolean,edge:(a:number,b:number)=>number,maxCost=Infinity):MarchPath|null{
  if(start!==end&&!passable(end))return null;
  const costs=new Map([[start,0]]),previous=new Map<number,number>(),heap:[number,number][]=[];
  const push=(v:[number,number])=>{let i=heap.push(v)-1;while(i){const p=(i-1)>>1;if(heap[p][1]<=v[1])break;heap[i]=heap[p];i=p;}heap[i]=v;};
  const pop=()=>{const first=heap[0],last=heap.pop()!;if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1][1]<heap[j][1])j++;if(heap[j][1]>=last[1])break;heap[i]=heap[j];i=j;}heap[i]=last;}return first;};
  push([start,0]);
  while(heap.length){const [i,cost]=pop();if(cost!==costs.get(i))continue;
    if(i===end){const cells=[i];while(cells[0]!==start)cells.unshift(previous.get(cells[0])!);return {cells,cost};}
    for(const j of neighbors(i)){if(!passable(j))continue;const next=cost+edge(i,j);if(!Number.isFinite(next)||next>maxCost||next>=(costs.get(j)??Infinity))continue;costs.set(j,next);previous.set(j,i);push([j,next]);}
  }return null;
}
export function marchBudget(speed:number,supply:number):number{return Math.max(0,speed)*8*120*Math.max(.35,Math.min(1,supply));}
export function warScore(occupied:number,settlements:number,wins:number,losses:number):number{return Math.max(-100,Math.min(100,occupied*4+settlements*12+(wins-losses)*10));}
export function peaceCost(cells:number,settlements:number,gold:number):number{return cells*4+settlements*12+Math.ceil(gold/5);}
