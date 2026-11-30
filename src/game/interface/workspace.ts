// Independent game chrome: uses the native app's CSS variables and tooltip, never edits its menu.
import { Dialog } from "@/ui/dialog/dialog";
import { fitMapToScreen } from "@/ui/map/canvas";
import { showDataTip } from "@/ui/tooltips";
export const GAME_NAME = "Azgaar Empires";
export function gameRelease():string {
  return document.getElementById("empiresVersionText")?.textContent?.replace(GAME_NAME + " ", "").trim() ?? "development";
}
export function gameRequested():boolean {
  const params=new URLSearchParams(location.search);
  return params.get("empires")==="1"||params.get("kingdomos")==="1";
}
export function mountWorkspace():HTMLElement {
  const root=document.createElement("div");root.id="kingdomos-panel";root.className="ko-shell";
  document.body.append(root);document.body.classList.add("empires-layout");
  window.addEventListener("resize",()=>Dialog.setViewportTop(height));
  root.addEventListener("mousemove",showDataTip);
  const tooltip=document.getElementById("tooltip");
  if(tooltip){
    const reserve=()=>root.style.setProperty("--empires-tooltip-space",Math.ceil(tooltip.getBoundingClientRect().height)+"px");
    new ResizeObserver(reserve).observe(tooltip);reserve();
  }
  return root;
}
export function createWorkspace(root:HTMLElement){
  const side=document.createElement("aside");side.className="ko-side";side.setAttribute("aria-label","Empires");
  const tabs=document.createElement("nav");tabs.className="tab ko-side-tabs";tabs.setAttribute("aria-label","Empires panels");
  const content=document.createElement("div");content.className="tabcontent ko-side-content";
  side.append(tabs,content);root.append(side);
  return {side,tabs,content};
}

let observer:ResizeObserver|undefined;
let height=0;
export function syncHeader(header:HTMLElement):void{
  observer?.disconnect();
  const resize=()=>{
    const next=Math.ceil(header.getBoundingClientRect().height);
    if(!next||next===height)return;
    height=next;document.documentElement.style.setProperty("--empires-header-height",height+"px");
    fitMapToScreen();
    Dialog.setViewportTop(height);
  };
  observer=new ResizeObserver(resize);observer.observe(header);resize();
}
