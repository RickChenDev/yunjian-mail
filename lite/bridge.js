(() => {
 const pending=new Map(), listeners=[];
 let id=0;
 window.onDesktopEvent=fn=>listeners.push(fn);
 window.mail=(op,p={})=>new Promise(resolve=>{
   pending.set(++id,resolve);
   chrome.webview.postMessage({id,op,p});
 });
 chrome.webview.addEventListener('message',({data})=>{
   if(data.action){listeners.forEach(f=>f(data.action,data.owner));return}
   const resolve=pending.get(data.id);
   if(!resolve)return;
   pending.delete(data.id);
   if(data.bytes)data.value=Uint8Array.from(atob(data.value),c=>c.charCodeAt(0));
   if(data.value?.rawHtml){
     // Only a sandboxed document may receive the original HTML.
     const doc=document.createElement("template");
     doc.innerHTML=data.value.rawHtml;
     doc.content.querySelectorAll("script,template,iframe,frame,object,embed,link,base,form,meta,svg,math,audio,video").forEach(e=>e.remove());
     doc.content.querySelectorAll("*").forEach(e=>{
       for(const a of [...e.attributes]){
         if(/^on|^(srcset|action|formaction|target|ping|download|srcdoc)$/i.test(a.name)
           || (a.name==="href"&&!/^(https?:\/\/|mailto:)/i.test(a.value))
           || (a.name==="src"&&!/^data:image\/(png|jpeg|gif|webp);base64,/i.test(a.value)))e.removeAttribute(a.name);
       }
     });
     data.value.html=doc.innerHTML;
     data.value.rich=true;
     delete data.value.rawHtml;
   }else if(data.value?.text&&!data.value.html){
     const pre=document.createElement('pre');
     for(const part of data.value.text.split(/(https?:\/\/[^\s<>]+|[\w.+-]+@[\w.-]+\.\w+)/g)){
       if(/^https?:\/\/|^[\w.+-]+@/.test(part)){
         const link=document.createElement("a");link.textContent=part;link.href=/^https?:/.test(part)?part:"mailto:"+part;pre.append(link)
       }else pre.append(part)
     }
     data.value.html=pre.outerHTML
   }
   resolve(data);
 });
})();
