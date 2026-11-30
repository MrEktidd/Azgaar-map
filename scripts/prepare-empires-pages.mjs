// GitHub Pages build only: rapidly changing game releases must not mix cached HTML and chunks.
// No browser storage containing maps, preferences or campaigns is deleted.
import fs from "node:fs/promises";
const dist=new URL("../dist/",import.meta.url);
const worker=String.raw`// Retire the old offline worker for this scope. No fetch handler: network-only.
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  await self.clients.claim();
  await self.registration.unregister();
})()));
`;
await fs.writeFile(new URL("sw.js",dist),worker);
await fs.writeFile(new URL(".nojekyll",dist),"");
console.log("Prepared network-only Azgaar Empires Pages build");
