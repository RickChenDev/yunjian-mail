const fs = require('fs'), dir=process.env.LITE_ROOT+'/';
for(const name of ['lucide-static','fflate','pdfjs-dist']){
 const from='node_modules/'+name, to=dir+from;
 fs.mkdirSync(to,{recursive:true});
 for(const f of fs.readdirSync(from).filter(f=>/^(LICENSE|NOTICE)/.test(f)))fs.copyFileSync(from+'/'+f,to+'/'+f)
}
for(const f of ['fflate/esm/browser.js','pdfjs-dist/build/pdf.mjs','pdfjs-dist/build/pdf.worker.mjs','pdfjs-dist/cmaps','pdfjs-dist/standard_fonts'])
 fs.cpSync('node_modules/'+f,dir+'node_modules/'+f,{recursive:true});
const icons=["calendar-days","list-checks","users","search","command","sparkles","sliders-horizontal","folder-sync","list-filter","calendar-plus","list-plus","contact","clock","message-square","chevron-down","feather","messages-square","list","reply-all","forward","x","printer","languages","star","bookmark","notebook-pen","plus","settings","mail-open","mail","send","square-pen","refresh-cw","paperclip","chevron-right","arrow-right","external-link","globe","circle-plus","inbox","file-pen","folder","reply","download"];
for(const n of icons){
 const f='node_modules/lucide-static/icons/'+n+'.svg';
 fs.cpSync(f,dir+f)
}
fs.writeFileSync(dir+'client.txt',require('../package.json').outlookClientId);


fs.writeFileSync(dir+'version.txt',require('../package.json').version);

