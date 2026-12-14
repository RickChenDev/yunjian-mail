const fs=require('fs')
const fixture=`<html><head><style>
body{font:16px/1.75 "Microsoft YaHei UI";color:#192a3c}
.card{width:700px;max-width:96%;margin:62px auto;border-radius:4px;box-shadow:0 2px 10px #0003;border-top:3px solid #3187f6}
.content{padding:54px 50px 28px}
.values{background:#f6f8fa;padding:12px 30px;margin-top:10px}
.values td{padding:4px 10px 4px 0}
.values td:first-child{color:#738190}
.footer{margin-top:58px;font-size:13px;color:#9ea8b3}
#toolbar{display:none!important}
</style></head><body><div class="card"><div class="content">
<div style="font-weight:bold">你好，测试用户</div>
<p>系统检测到你的邮箱账号 <a href="mailto:design@example.com">design@example.com</a> 通过应用“Chrome”获取了邮箱访问权限。</p>
<div class="values"><table cellpadding="0" cellspacing="0"><tr><td>登录地点</td><td>示例城市</td></tr><tr><td>登录时间</td><td>2026-12-14 11:23 +08:00</td></tr><tr><td>设备名称</td><td>web</td></tr><tr><td>IP 地址</td><td>192.0.2.1</td></tr></table></div>
<div class="footer">邮件助手 · 测试邮件</div></div></div><img src="https://example.org/pixel"></body></html>`
let s=fs.readFileSync('index.js','utf8')
s=s.replace('app.setName("YunjianMail");', 'app.setName("YunjianTest");app.setPath("userData",fs.mkdtempSync(path.join(__dirname,"test-profile-")));')
s=s.replace('  ipcMain.handle(', '  accounts=[{email:"team@example.com"},{email:"design@example.com"},{email:"web:test",kind:"qq",label:"QQ 邮箱"}];ipcMain.handle(')
s=s.replace('async function run(op, p) {',`async function run(op, p) {
global.counts??={folders:0,list:0,read:0}
if(op==="startupState"||op==="setStartup"){
 if (op==="setStartup")global.mockStartup=p.enabled
 return loginEnabled()
}
if(op==="add"&&p.microsoft){global.microsoftRequest=p;throw Error("模拟取消授权")}
if(op==="previewFile")return global.samples[p.file]
if(Object.hasOwn(global.counts,op)){global.counts[op]++;if(global.offline)throw Error('offline')}
const t=p.email==='team@example.com'
if(op==='createFolder'||op==='readAll'){global.treeAction={op,owner:p.email,box:p.folder,parent:p.parent};return 2}
if(op==='folders')return [{id:t?'A':'B',name:'收件箱'},{id:'sent',name:'已发送'},{id:'drafts',name:'草稿箱'},{id:'trash',name:'已删除'},{id:'junk',name:'垃圾邮件'},{id:'work',name:'工作往来'}]
if(op==='list'&&p.folder==='sent')return [{id:9,date:new Date(),recipients:['mail@example.com'],subject:'Sent sample'}]
if(op==='list'&&t&&global.arrival)return [{id:global.arrival,name:"示例发件人",subject:"示例主题",date:new Date(),read:false}]
if(op==='list')return [{id:1,date:new Date(Date.now()-(t?3600000:1200000)),read:true,name:t?'邮件助手':'陈一凡',address:'mail@example.com',subject:t?'邮箱登录提醒（示例）':'设计评审'}]
if(op==='read'){if(p.folder!==(t?'A':'B'))throw Error("folder");return {files:t?["会议纪要.pdf","进度表.xlsx","方案.docx","演示.pptx","说明.txt","图片.png","档案.zip"].map((name,id)=>({id,name,size:10240})):[],...require('./reading').format(p.email+' Hello, the meeting has been moved to Friday afternoon. Please confirm your attendance. https://example.com/',t?${JSON.stringify(fixture)}:null),to:p.email}}
`)
s=s.replace('return shell.openExternal(sites[p.kind]);','global.lastSite=sites[p.kind];return;')
s=s.slice(0,s.indexOf('  if (process.argv.includes("--preview-test") &&'))+`
win.webContents.once('did-finish-load',async()=>{
const wc=win.webContents, js=x=>wc.executeJavaScript(x).catch(e=>{console.log('FAILED',x);throw e}), wait=()=>new Promise(r=>setTimeout(r,350))
try{
await wait()
const assert=require("assert/strict")
app.getLoginItemSettings=()=>({openAtLogin:false,executableWillLaunchAtLogin:true,launchItems:[{scope:'user',name:'YunjianMail',enabled:!!global.mockStartup,path:process.execPath,args:[]},{scope:'user',name:'other',enabled:true,path:process.execPath}]})
assert.equal(loginEnabled(),false)
global.mockStartup=true
assert.equal(loginEnabled(),true)
global.mockStartup=false
console.log("PASS named Windows login entry with missing arguments")
const countInbox=()=>js("Array.from(document.querySelectorAll('aside button')).filter(b=>b.textContent.trim()==='全部收件箱').length")
assert.equal(await countInbox(),1)
assert.equal(await js("document.querySelector('#title').textContent"),"全部收件箱")
assert.ok(tray&&!tray.isDestroyed())
win.close();await wait()
assert.ok(!win.isDestroyed()&&!win.isVisible())
tray.emit("click");await wait()
assert.ok(win.isVisible())
win.close();await wait()
app.emit("second-instance");await wait()
assert.ok(win.isVisible())
console.log("PASS close to tray, tray click and relaunch")
await js("document.querySelector('#accounts button').click()");await wait()
assert.equal(await js("document.querySelector('#folders button').textContent.trim()"),"收件箱")
await js("document.querySelector('#combined').click()");await wait()
assert.deepEqual(global.counts,{folders:2,list:2,read:0})
await js("document.querySelector('#refresh').click()");await wait()
assert.deepEqual(global.counts,{folders:4,list:4,read:0})
console.log("PASS zero repeat requests on switch, manual refresh bypasses cache")
global.offline=true
const raw=fs.readFileSync(previewPath('design@example.com'))
assert.equal(raw.includes(Buffer.from('设计评审')),false)
previews.clear();restorePreviews()
assert.equal(previews.size,2)
await new Promise(resolve=>{wc.once('did-finish-load',resolve);wc.reload()});await wait()
assert.equal(await js("document.querySelectorAll('.row').length"),2)
assert.match(await js("document.querySelector('.hint').textContent"),/offline/)
global.offline=false
await js("document.querySelector('#refresh').click()");await wait()
console.log("PASS encrypted disk restore, offline fallback and recovery")
assert.equal(await countInbox(),1)
assert.equal(await js("document.querySelectorAll('#folders button').length"),0)
console.log("PASS one combined inbox after account switch and refresh")
assert.equal(await js("document.querySelectorAll('.row').length"),2)
assert.equal(await js("document.querySelector('.source').textContent"),"design@example.com")
await js("document.querySelector('.row').click()");await wait()
assert.match(await js("document.querySelector('pre').textContent"),/design@/)
await js("document.querySelectorAll('#accounts > button')[1].click()");await wait()
await js("document.querySelector('.row').click()");await wait()
assert.equal(global.counts.read,1)
await js("document.querySelector('#combined').click()");await wait()
await js("document.querySelector('.row').click()");await wait()
assert.equal(global.counts.read,1)
console.log("PASS message body shared across views")
assert.equal(await js("document.querySelector('#mailBody a:last-child').href"),"https://example.com/")
await js("document.querySelector('#translate').click()")
for(let i=0;i<35;i++){await wait();if(!await js("document.querySelector('#translated').textContent.includes('正在')"))break}
assert.match(await js("document.querySelector('#translated').textContent"),/星期五|周五/)
await js("document.querySelector('#more').click()");await wait()
win.restore();win.show();await wait();fs.writeFileSync("classic.png",(await wc.capturePage()).toPNG())
assert.equal(await js("document.querySelector('#menu').matches(':popover-open')"),true)
await js("document.querySelector('#menu').hidePopover()")
await js("document.querySelector('[data-do=all]').click()")
assert.equal(await js("document.querySelector('#letter').elements.to.value"),"mail@example.com")
await wait();fs.writeFileSync("compose.png",(await wc.capturePage()).toPNG())
await js("document.querySelector('#compose').close()");await wait()
await js("document.querySelector('[data-do=print]').click()")
assert.ok(await js("document.querySelector('#printNow')!==null"))
await js("document.querySelector('#tools').close()");await wait()
await js("document.querySelector('#pinTitle').click()");await wait()
assert.equal(await js("document.querySelector('#pinTitle').textContent"),"★")
console.log("PASS reply all, preview, pin, links, local translation")


await js("document.querySelector('#reply').click()")
assert.equal(await js("document.querySelector('#sender').value"),"design@example.com")

await js("document.querySelector('#compose').close()")
assert.equal(await js("document.querySelectorAll('#accounts > button').length"),2)
assert.equal(win.contentView.children.length,0)
await js("document.querySelectorAll('#accounts > button')[0].click()");await wait()
await js("document.querySelector('.row').click()");await wait()
win.restore();win.show();await wait()
fs.writeFileSync('original.png',(await wc.capturePage()).toPNG())
const frame="document.querySelector('#mailBody iframe')"
assert.equal(await js(frame+".contentDocument.querySelector('.values').getBoundingClientRect().width>450"),true)
assert.equal(await js(frame+".contentWindow.getComputedStyle("+frame+".contentDocument.querySelector('.values')).backgroundColor"),"rgb(246, 248, 250)")
assert.equal(await js(frame+".contentDocument.querySelectorAll('img').length"),0)
assert.ok(await js("document.querySelector('#toolbar').offsetHeight>0"))
assert.ok(await js(frame+".offsetHeight>400"))
win.setSize(990,700);await wait()
assert.ok(await js(frame+".contentDocument.documentElement.scrollWidth<="+frame+".clientWidth+2"))
win.setSize(1260,830);await wait()
await js("document.querySelector('[data-do=print]').click()");await wait()
assert.ok(await js("document.querySelector('#printBody iframe').contentDocument.querySelector('.card')!==null"))
await js("document.querySelector('#tools').close()");await wait()
console.log('PASS isolated rich layout, table, remote image blocking and print preview')
const zipSample=(key,xml)=>require('fflate').zipSync({[key]:Buffer.from(xml)})
const pageXml='<root><p><t>测试文字</t></p></root>'
const sampleWin=new BrowserWindow({show:false})
await sampleWin.loadURL("data:text/html;charset=utf-8,"+encodeURIComponent('<style>body{font:16px/1.9 Microsoft YaHei;color:#27435f;padding:48px}h1{border-top:5px solid #397ab2;padding-top:22px;font-size:30px}p{color:#667e92}h2{font-size:20px;margin-top:32px}section{break-before:page}</style><h1>产品设计评审 · 会议纪要</h1><p>2026 年 12 月 14 日　 /　 产品设计组　 /　 示例文件</p><h2>一、附件阅读体验</h2>点击文件名即可预览附件，保留独立的另存为入口。<br>支持在阅读窗口中缩放图片、翻阅多页 PDF。<h2>二、下一步安排</h2>整理各类邮件附件的显示效果，完成测试后汇总反馈。<section>第二页</section>'))
const samplePdf=await sampleWin.webContents.printToPDF({printBackground:true})
sampleWin.close()
global.samples=[samplePdf,zipSample("xl/worksheets/sheet1.xml","<worksheet><row><c r='A1'><v>测试文字</v></c></row></worksheet>"),zipSample("word/document.xml",pageXml),zipSample("ppt/slides/slide1.xml",pageXml),Buffer.from("测试文字"),(await wc.capturePage()).toPNG()]
assert.equal(await js("document.querySelectorAll('.showAttachment').length"),6)
assert.equal(await js("document.querySelectorAll('.saveAttachment').length"),7)
for(const i of [1,2,3,4,5,0]){
await js("document.querySelectorAll('.showAttachment')["+i+"].click()")
await wait()
if(!i){await wait();await wait()}
const state=await js("document.querySelector('.attachmentStage').innerText.slice(0,80)")
console.log("preview",i,state)
if(!i||i===5){
assert.ok(await js("document.querySelector('.attachmentStage canvas')?.width>0"))
if(!i){
assert.ok(await js("(()=>{const c=document.querySelector('.attachmentStage canvas');return c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x<120)})()"))
fs.writeFileSync("preview.png",(await wc.capturePage()).toPNG())
await js("document.querySelectorAll('.attachmentControls .standard')[1].click()");await wait()
assert.ok(await js("document.querySelector('.attachmentControls').innerText.includes('2 / 2')"))
await js("document.querySelectorAll('.attachmentControls .standard')[4].click()");await wait()
assert.ok(await js("document.querySelector('.attachmentControls').innerText.includes('120%')"))
}
}else assert.ok(state.includes("测试文字"))
await js("document.querySelector('.attachmentViewer').close()");await wait()
}
console.log("PASS PDF, XLSX, DOCX, PPTX, TXT, PNG and download-only ZIP")
const openMain=()=>js("document.querySelector('#appMenuButton').click()")
const chooseMain=i=>js("document.querySelectorAll('#menuMain button')["+i+"].click()")
const chooseSub=i=>js("document.querySelectorAll('#menuSub button')["+i+"].click()")
await openMain();await wait()
assert.equal(await js("document.querySelector('#appMenu').matches(':popover-open')"),true)
fs.writeFileSync("mainmenu.png",(await wc.capturePage()).toPNG())
await chooseMain(4);await wait()
fs.writeFileSync("layoutmenu.png",(await wc.capturePage()).toPNG())
await chooseSub(1);await wait()
assert.equal(await js("document.body.dataset.layout"),"bottom")
await openMain();await chooseMain(5);await chooseSub(2)
assert.equal(await js("JSON.parse(localStorage.getItem('view-settings')).font"),115)
await openMain();await chooseMain(3)
assert.equal(await js("document.querySelector('#history').hidden"),false)
await wait();assert.ok(await js("document.querySelector('#history').innerText.includes('Sent sample')"))
await openMain();await chooseMain(9)
await js("document.querySelector('#resetPrefs').click();document.querySelector('#savePrefs').click()")
assert.equal(await js("document.body.dataset.layout"),"right")
await js("perform('popup')");await wait()
const childWindow=()=>BrowserWindow.getAllWindows().find(w=>w!==win)
assert.equal(await childWindow().webContents.executeJavaScript("!!document.querySelector('#mailBody iframe')"),true)
await childWindow().webContents.executeJavaScript("document.querySelectorAll('.showAttachment')[4].click()")
await wait();assert.ok(await childWindow().webContents.executeJavaScript("document.querySelector('.attachmentStage').innerText.includes('测试文字')"))
childWindow().close();await wait()
const sample=path.join(app.getPath('userData'),'sample.eml')
fs.writeFileSync(sample,['Subject: Test','From: Test <test@example.com>','MIME-Version: 1.0','Content-Type: multipart/mixed; boundary=test123','','--test123','Content-Type: text/plain','','Body','--test123','Content-Type: text/plain','Content-Disposition: attachment; filename=sample.txt','','Test attachment','--test123--'].join(String.fromCharCode(13,10)))
await require('./desktop-tools').storeFile(sample)
const archiveResult=await runDesktop(win,'imports',{kind:'list'})
assert.equal(archiveResult.items.length,1)
await runDesktop(win,'viewImport',{id:archiveResult.items[0].id});await wait()
assert.ok(await childWindow().webContents.executeJavaScript("document.querySelector('#mailBody').innerText.includes('Body')"))
await childWindow().webContents.executeJavaScript("document.querySelector('.showAttachment').click()")
await wait();assert.ok(await childWindow().webContents.executeJavaScript("document.querySelector('.attachmentStage').innerText.includes('Test attachment')"))
childWindow().close()
console.log("PASS main menu, layout, preferences, separate reader, local EML")
await wait()
assert.equal(childWindow(),undefined)
await openMain();await chooseMain(9);await wait()
fs.writeFileSync("notifications.png",(await wc.capturePage()).toPNG())
assert.equal(await js("document.querySelector('#optrealtime').checked"),true)
await js("document.querySelector('#startAtLogin').click();document.querySelector('#savePrefs').click()");await wait()
assert.equal(global.mockStartup,true)
await openMain();await chooseMain(9);await wait()
assert.equal(await js("document.querySelector('#startAtLogin').checked"),true)
await js("document.querySelector('#startAtLogin').click();document.querySelector('#savePrefs').click()");await wait()
assert.equal(global.mockStartup,false)
await openMain();await chooseMain(9);await wait()
await js("document.querySelector('#testNotification').click()");await wait()
assert.ok(await childWindow().webContents.executeJavaScript("document.body.innerText.includes('测试提醒')"))
const dismissNotice=async()=>{await childWindow().webContents.executeJavaScript("document.querySelector('#dismiss').click()");await wait()}
await dismissNotice()
await js("document.querySelector('#optnotifications').click();document.querySelector('#savePrefs').click()")
assert.equal(await js("JSON.parse(localStorage.getItem('view-settings')).notifications"),false)
const tick=async()=>{wc.send('desktop-event','poll');await wait();await wait()}
global.arrival=2
const beforeOff=global.counts.list
await tick()
assert.equal(global.counts.list,beforeOff)
assert.equal(childWindow(),undefined)
await openMain();await chooseMain(9)
await js("document.querySelector('#optnotifications').click();document.querySelector('#optminutes').value='3';document.querySelector('#savePrefs').click()")
await wait()
assert.equal(childWindow(),undefined)
assert.equal(await js("JSON.parse(localStorage.getItem('view-settings')).minutes"),3)
win.minimize();await wait()
global.arrival=3;await tick()
assert.ok(win.isMinimized())
assert.ok(await childWindow().webContents.executeJavaScript("document.body.innerText.includes('收到一封新邮件')&&!document.body.innerText.includes('示例主题')"))
fs.writeFileSync("toast.png",(await childWindow().webContents.capturePage()).toPNG())
await childWindow().webContents.executeJavaScript("document.querySelector('#open').click()");await wait()
assert.ok(!win.isMinimized())
await tick();assert.equal(childWindow(),undefined)
win.close();await wait()
assert.equal(win.isVisible(),false)
global.arrival=33
const beforePush=global.counts.list
wc.send("desktop-event","delivery",{owner:"team@example.com"});await wait();await wait()
assert.equal(global.counts.list,beforePush+1)
assert.ok(childWindow()?.isVisible())
assert.equal(win.isVisible(),false)
await childWindow().webContents.executeJavaScript("document.querySelector('#open').click()");await wait()
assert.ok(win.isVisible())
console.log("PASS push delivery in tray, targeted refresh, startup switch, notification restore")
await openMain();await chooseMain(9)
await js("document.querySelector('#optshowSender').click();document.querySelector('#savePrefs').click()")
global.arrival=34;await tick()
assert.ok(await childWindow().webContents.executeJavaScript("document.body.innerText.includes('示例主题')"))
await dismissNotice()
console.log("PASS desktop notification test, opt-out, opt-in, privacy, minimized, click, duplicate suppression")
await js("document.querySelector('#plus').click();document.querySelector('[data-provider=ms]').click()")
assert.equal(await js("document.querySelector('#add input')"),null)
assert.ok(await js("!document.querySelector('#add').innerText.includes('开发者')"))
assert.equal(await js("document.querySelector('#outlookPersonal')"),null)
await js("info.client='12345678-1234-1234-1234-123456789abc';add('ms')");await wait()
assert.equal(await js("document.querySelector('#desktop').textContent"),"使用 Microsoft 账号登录")
assert.equal(await js("document.querySelector('#add input')"),null)
fs.writeFileSync("outlook.png",(await wc.capturePage()).toPNG())
await js("document.querySelector('#desktop').click()");await wait()
assert.equal(global.microsoftRequest.microsoft,true)
assert.equal(global.microsoftRequest.pass,undefined)
console.log("PASS Outlook setup, Microsoft browser authorization request without password")
assert.ok(await js("document.querySelector('#device')!==null && document.querySelector('#web')===null"))
for(const [kind,site] of Object.entries({qq:"mail.qq.com",netease:"mail.163.com",work:"exmail.qq.com",gmail:"myaccount.google.com",other:"mail.126.com"})){
await js("document.querySelector('#add').close()");await wait()
await js("document.querySelector('[data-provider="+kind+"]').click()")
if(kind==='gmail')await js("document.querySelector('#appPass').click()")
if(kind==='other')await js("document.querySelector('#service').value='mail126';document.querySelector('#service').dispatchEvent(new Event('change'))")
if(kind==='qq'){await wait();fs.writeFileSync('shortcut.png',(await wc.capturePage()).toPNG())}
assert.ok(await js("document.querySelector('#credentialPage')?.offsetWidth>0"),kind)
await js("document.querySelector('#credentialPage').click()")
await wait()
assert.equal(new URL(global.lastSite).hostname,site)
assert.ok(await js("document.activeElement.name==='pass'"))
}
console.log('PASS five credential links and password focus')
console.log("PASS native only, unified, dates, routing, reply, legacy hidden, QR entry")
await js("document.querySelector('#add').close();openBox('team@example.com')");await wait()
const rightClick=s=>js("document.querySelector('"+s+"').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:130,clientY:230}))")
const chooseTree=label=>js("Array.from(document.querySelectorAll('#treeMenu button')).find(b=>b.querySelector('span').textContent==='"+label+"').click()")
await rightClick("#accounts>button");await chooseTree("更多操作");await chooseTree("收取设置");await wait()
assert.equal(await js("document.querySelectorAll('#treeMenu>div').length"),3)
fs.writeFileSync("account-context.png",(await wc.capturePage()).toPNG())
await chooseTree("仅收取邮件头")
await rightClick("#folders button");await wait()
fs.writeFileSync("folder-context.png",(await wc.capturePage()).toPNG())
await chooseTree("添加到常用文件夹")
assert.ok(await js("document.querySelector('#favoriteFolders button').title.includes('team@example.com')"))
await js("expanded.add('design@example.com');sidebar();window.confirm=()=>true;void 0")
await rightClick("#accounts .subtree button");await chooseTree("全部标为已读");await wait()
assert.equal(global.treeAction.owner,"design@example.com")
assert.equal(global.treeAction.box,"B")
await rightClick("#folders button");await chooseTree("新建文件夹…");await wait()
await js("document.querySelector('#treeForm input').value='测试';document.querySelector('#treeForm .primary').click()");await wait()
assert.equal(global.treeAction.parent,"A")
assert.equal(global.treeAction.owner,"team@example.com")
console.log("PASS account menu, nested collection settings, pins, folder actions and cross-account routing")
app.quit()
}catch(err){console.error(err);app.exit(1)}
})
})`
fs.writeFileSync('check-ui.cjs',s.replace('app.setName("YunjianTest")','app.disableHardwareAcceleration();app.setName("YunjianTest")'))



