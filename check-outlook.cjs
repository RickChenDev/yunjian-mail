const fs=require("node:fs")
let code=fs.readFileSync("index.js","utf8")
code=code.replace('app.setName("YunjianMail");','app.setName("YunjianLoginTest");app.setPath("userData",fs.mkdtempSync(path.join(__dirname,"test-profile-")));app.disableHardwareAcceleration();')
code=code.replace('const { oauth, imap, ms, check } = require("./mail");',`const {check}=require("./mail")
async function oauth(client_id){
require("node:assert").ok(validClientId(client_id))
return {email:"example@qq.com",client_id}
}
async function imap(a,op){
if(op==="verify")return
if(op==="folders")return [{id:"INBOX",name:"收件箱"}]
if(op==="list")return [{id:1,address:"test@example.com",subject:"QQ 示例",read:true,date:new Date()}]
throw Error("unexpected "+op)
}
async function ms(a,op){
if(op==="folders")return [{id:"inbox",name:"收件箱"}]
if(op==="list")return [{id:"outlook-demo",address:"test@example.com",name:"Outlook 测试",date:new Date(),subject:"已同步示例",read:true}]
throw Error("Unexpected operation "+op)
}`)
code=code.slice(0,code.indexOf('  if (process.argv.includes("--preview-test") &&'))+`
win.webContents.once("did-finish-load",async()=>{
 try{
 const js=s=>win.webContents.executeJavaScript(s)
 const wait=()=>new Promise(r=>setTimeout(r,600))
 await wait()
 await js("document.querySelector('[data-provider=ms]').click()")
 await wait()
 const assert=require('node:assert/strict')
 assert.ok(await js("!!document.querySelector('#desktop')&&!document.querySelector('#add input,#outlookPersonal,#reg')"))
 fs.writeFileSync('outlook.png',(await win.webContents.capturePage()).toPNG())
 await js("document.querySelector('#desktop').click()")
 await wait()
 assert.ok(await js("!document.querySelector('#add').open&&document.querySelector('#title').textContent==='全部收件箱'&&document.querySelector('#rows').textContent.includes('已同步示例')"))
 assert.ok(await js("document.querySelector('#accounts').textContent.includes('Outlook · example@qq.com')"))
 await js("document.querySelector('#manage').click()")
 assert.ok(await js("document.querySelector('#settings').textContent.includes('添加 QQ 邮箱')"))
 await js("document.querySelector('#settings').close()")
 await run("add",{email:"example@qq.com",user:"example@qq.com",pass:"test",imap:"mock",smtp:"mock",ip:993,sp:465})
 await run("add",{microsoft:true})
 assert.equal(accounts.length,2)
 assert.ok(fs.existsSync(vault))
 await new Promise(resolve=>{win.webContents.once("did-finish-load",resolve);win.reload()});await wait()
 assert.equal(await js("document.querySelectorAll('#accounts>button').length"),2)
 assert.ok(await js("document.querySelector('#rows').textContent.includes('QQ 示例')&&document.querySelector('#rows').textContent.includes('已同步示例')"))
 assert.equal(previews.size,2)
 assert.notEqual(previewPath(mailboxKey(accounts[0])),previewPath(mailboxKey(accounts[1])))
 assert.equal((await run("remove",{email:"example@qq.com"})).accounts[0].email,"Outlook · example@qq.com")
 console.log("PASS Outlook and QQ shared address, independent accounts, lists, cache, reauthorization and removal")
 console.log("PASS Outlook only: browser sign-in -> simulated Microsoft account -> unified inbox")
 app.quit()
 }catch(e){console.error(e);app.exit(1)}
})
})`
fs.writeFileSync('outlook-fixture.cjs',code)
