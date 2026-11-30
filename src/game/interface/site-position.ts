// Pure positioning helper, tested independently of the map renderer.
export type Bounds={left:number;top:number;right:number;bottom:number};
export function positionCard(x:number,y:number,width:number,height:number,bounds:Bounds,obstacles:Bounds[]=[]){
  const gap=16,margin=6;
  const left=bounds.left+margin,right=Math.max(left,bounds.right-margin-width);
  const top=bounds.top+margin,bottom=Math.max(top,bounds.bottom-margin-height);
  const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
  const candidates=[
    {left:x+gap,top:y+gap},{left:x-width-gap,top:y+gap},
    {left:x+gap,top:y-height-gap},{left:x-width-gap,top:y-height-gap},
    {left:x-width/2,top:y-height-gap},{left:x-width/2,top:y+gap}
  ].map(p=>({left:clamp(p.left,left,right),top:clamp(p.top,top,bottom)}));
  const penalty=(p:{left:number;top:number})=>{
    const r=p.left+width,b=p.top+height;
    const cursor=x>=p.left-4&&x<=r+4&&y>=p.top-4&&y<=b+4?1e9:0;
    const overlap=obstacles.reduce((sum,o)=>sum+Math.max(0,Math.min(r,o.right)-Math.max(p.left,o.left))*Math.max(0,Math.min(b,o.bottom)-Math.max(p.top,o.top)),0);
    return cursor+overlap*4+Math.hypot(p.left+width/2-x,p.top+height/2-y);
  };
  return candidates.reduce((best,p)=>penalty(p)<penalty(best)?p:best,candidates[0]);
}
