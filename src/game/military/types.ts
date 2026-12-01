// Campaign metadata only. Native regiment positions, units, diplomacy and events are authoritative.
export type OrderKind="march"|"defend"|"garrison"|"attack"|"occupy"|"return";
export type ArmyOrder={state:number;regiment:number;kind:OrderKind;destination:number;issuedTurn:number;targetState?:number;targetRegiment?:number;withdrawFrom?:number;path:number[];edgeProgress?:{from:number;to:number;spent:number}};
export type Occupation={cell:number;owner:number;occupier:number;since:number};
export type WarGoal={war:number;state:number;enemy:number;kind:"territory"|"settlement"|"tribute"|"defensive";cells:number[]};
export type MilitaryCampaign={orders:ArmyOrder[];occupations:Occupation[];goals:WarGoal[];engaged:Record<string,number>};
export type WarLog=(message:string,states:number[])=>void;
export const regimentKey=(state:number,regiment:number)=>state+":"+regiment;
