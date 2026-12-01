// A boat travels on water or along real navigable river edges, never over ordinary land.
export function waterReach(start:number,maxSteps:number,neighbors:(i:number)=>readonly number[],isWater:(i:number)=>boolean,riverEdges:(i:number)=>readonly number[],canTraverseRiver:(i:number)=>boolean):Map<number,number>{
  const visited=new Map<number,number>([[start,0]]),destinations=new Map<number,number>(),queue=[start];
  for(let k=0;k<queue.length;k++){
    const i=queue[k],distance=visited.get(i)!;if(distance>=maxSteps)continue;
    const river=new Set(riverEdges(i)),edges=new Set([...neighbors(i),...river]);
    for(const j of edges){
      const water=isWater(j),riverTravel=river.has(j)&&(water||canTraverseRiver(j))&&(isWater(i)||canTraverseRiver(i));
      if(!water&&!isWater(i)&&!riverTravel)continue;
      if(!water&&j!==start&&(!destinations.has(j)||destinations.get(j)!>distance+1))destinations.set(j,distance+1);
      // A coast is a destination, not a bridge between seas.
      if(!water&&!riverTravel)continue;
      if(water&&!isWater(i)&&i!==start&&!riverTravel)continue;
      if(!visited.has(j)){visited.set(j,distance+1);queue.push(j);}
    }
  }
  return destinations;
}
