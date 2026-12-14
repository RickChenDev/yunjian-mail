const fs = require("node:fs");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
require("./check-panes.cjs");
const profile = fs.mkdtempSync(path.join(__dirname, "order-test-"));
const fixture = path.join(profile,"order.cjs");
const code = fs.readFileSync("pane-fixture.cjs","utf8")
  .replace('fs.mkdtempSync(path.join(__dirname,"test-profile-"))','process.env.ORDER_PROFILE')
  .replace(/assert.deepEqual\(await js\("Array.from[\s\S]*?app.quit\(\)/, `
const ids=()=>js("Array.from(document.querySelectorAll('#accounts > button[data-owner] img'),b=>b.dataset.service)")
const move=async(from,to)=>{
const [a,b]=await js("["+from+","+to+"].map(i=>{let r=document.querySelectorAll('#accounts > button[data-owner] img')[i].getBoundingClientRect();return {x:Math.round(r.left+5),y:Math.round(r.top+5)}})")
for(const [type,p,down] of [["mouseMove",a,false],["mouseDown",a,false],["mouseMove",b,true],["mouseUp",b,true]]){
wc.sendInputEvent({type,...p,button:"left",clickCount:1,modifiers:down?["leftButtonDown"]:[]})
await new Promise(r=>setTimeout(r,45))
}
await wait()
assert.equal(await js("email===combined"),true)
}
const saved=["work","ms","netease","qq","gmail"]
if(process.env.ORDER_PHASE==="sort"){
assert.deepEqual(await ids(),["qq","ms","work","netease","gmail"])
await js("expanded.add(synced()[0].email);sidebar()")
await move(0,3)
assert.deepEqual(await ids(),["ms","work","netease","qq","gmail"])
assert.equal(await js("document.querySelector('#accounts .subtree').previousElementSibling.querySelector('img').dataset.service"),"qq")
await move(1,0)
assert.equal(await js("synced()[0].provider"),"qq")
}
assert.deepEqual(await ids(),saved)
console.log("PASS",process.env.ORDER_PHASE)
app.quit()`);
// Keep relative application imports and assets beside the fixture.
const script = path.join(__dirname, path.basename(profile)+".cjs");
fs.writeFileSync(script,code);
try {
for(const phase of ["sort","restart"])execFileSync(require("electron"),[script],{stdio:"inherit",timeout:20000,env:{...process.env,ORDER_PROFILE:profile,ORDER_PHASE:phase}})
}finally{
fs.unlinkSync(script);
fs.rmSync(profile,{recursive:true,force:true,maxRetries:5});
}
