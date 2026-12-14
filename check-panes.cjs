const fs=require('fs')
let code=fs.readFileSync("index.js","utf8").replace('app.setName("YunjianMail");','app.setName("PaneTest");app.setPath("userData",fs.mkdtempSync(path.join(__dirname,"test-profile-")));app.disableHardwareAcceleration();')
code=code.replace("async function run(op, p) {",`async function run(op,p){
if(op==="info"){const data=info();data.accounts=[{email:"example@qq.com",imap:"imap.qq.com"},{email:"example@qq.com",client_id:"test"},{email:"test@example.com",imap:"imap.exmail.qq.com"},{email:"sample@163.com",imap:"imap.163.com"},{email:"sample@gmail.com",client_id:"test",secret:"test"}].map(a=>({email:mailboxKey(a),address:a.email,provider:providerOf(a)}));return data}
if(op==="folders")return [{id:"INBOX",name:"收件箱"}]
if(op==="preview")return
if(op==="read")return {text:"示例正文",files:[],to:"recipient@example.com"}
if(op==="list")return [{id:1,date:new Date(),name:"邮件助手",subject:"收件箱布局测试",read:true}]
`)
code=code.slice(0,code.indexOf('  if (process.argv.includes("--preview-test") &&'))+`
win.webContents.once('did-finish-load',async()=>{
const wc=win.webContents,js=s=>wc.executeJavaScript(s),wait=()=>new Promise(r=>setTimeout(r,450)),assert=require("node:assert/strict")
try{
win.show();win.focus();await wait()
assert.deepEqual(await js("Array.from(document.querySelectorAll('#accounts .serviceIcon'),b=>b.dataset.service)"),["qq","ms","work","netease","gmail"])
assert.equal(await js("document.querySelectorAll('#providers .serviceIcon').length"),5)
assert.equal(await js("document.querySelectorAll('#rows .serviceIcon').length"),5)
await js("compose()");await wait()
assert.equal(await js("document.querySelectorAll('#sender option img').length"),5)
await js("document.querySelector('#sender').selectedIndex=1");await wait()
assert.equal(await js("document.querySelector('#sender selectedcontent img').dataset.service"),"ms")
assert.equal(await js("document.querySelector('#sender').value"),"Outlook · example@qq.com")
await js("document.querySelector('#compose').close();document.querySelector('#appMenuButton').click();document.querySelector('#menuMain button').click()")
assert.equal(await js("document.querySelectorAll('#menuSub img').length"),5)
await js("document.querySelector('#appMenu').hidePopover();document.querySelector('.row').click()");await wait()
assert.equal(await js("document.querySelectorAll('.paperhead .serviceIcon').length"),1)
const widths=()=>js("['aside','#column','article'].map(s=>document.querySelector(s).offsetWidth)")
const drag=async(i,dx,dy=0)=>{
const [x,y]=await js("(()=>{const r=document.querySelectorAll('.paneDivider')["+i+"].getBoundingClientRect();return [Math.round(r.x+3),Math.round(r.y+3)]})()")
for(const type of ['mouseMove','mouseDown','mouseMove','mouseUp']){
 const move=type==="mouseUp"||type==="mouseMove"&&drag.down
 wc.sendInputEvent({type,x:move?x+dx:x,y:move?y+dy:y,button:"left",clickCount:1,modifiers:drag.down?["leftButtonDown"]:[]})
 if(type==="mouseDown")drag.down=true
 if(type==="mouseUp")drag.down=false
}
await wait()
}
const before=await widths()
await drag(0,98);await drag(1,48)
const after=await widths()
console.log({before,after})
assert.equal(after[0],before[0]+98);assert.equal(after[1],before[1]+48)
fs.writeFileSync('panes.png',(await wc.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG())
await new Promise(resolve=>{wc.once("did-finish-load",resolve);wc.reload()});await wait()
assert.deepEqual(await widths(),after)
await js("prefs.history=true;applyPrefs()");await wait()
const historyWidth=()=>js("document.querySelector('#history').offsetWidth")
const oldWidth=await historyWidth();await drag(2,-45)
assert.equal(await historyWidth(),oldWidth+45)
fs.writeFileSync("unified.png",(await wc.capturePage(undefined,{stayHidden:true,stayAwake:true})).toPNG())
win.setSize(980,710);await wait()
await js("prefs.history=true;applyPrefs()");await wait()
assert.ok((await widths())[2]>=289)
await js("prefs.layout='bottom';applyPrefs()");await wait()
const h=await js("document.querySelector('#column').offsetHeight")
await drag(1,0,55)
assert.equal(await js("document.querySelector('#column').offsetHeight"),h+55)
console.log("PASS icons, two dividers, persistence, minimum widths, bottom layout")
app.quit()
}catch(e){console.error(e);app.exit(1)}
})
})`
fs.writeFileSync("pane-fixture.cjs",code)

