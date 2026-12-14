const fs=require('fs'),crypto=require('crypto')
const name='Xenova/opus-mt-en-zh',dir='models/'+name+'/'
fs.mkdirSync(dir+'onnx',{recursive:true})
;(async()=>{
const m=await (await fetch('https://huggingface.co/api/models/'+name+'?blobs=true')).json()
await Promise.all(m.siblings.filter(x=>/^(config|generation_config|tokenizer|tokenizer_config)\.json$|^onnx\/(decoder_model_merged|encoder_model)_quantized\.onnx$/.test(x.rfilename)).map(async x=>{
 const f=x.rfilename
 if(fs.existsSync(dir+f)&&fs.statSync(dir+f).size===x.size)return
 for(const host of ['huggingface.co','hf-mirror.com'])for(const rev of ['main',m.sha]){
 try{const r=await fetch('https://'+host+'/'+name+'/resolve/'+rev+'/'+f,{signal:AbortSignal.timeout(600000)})
 if(!r.ok)throw Error(r.status)
 const b=Buffer.from(await r.arrayBuffer())
 if(b.length!==x.size||x.lfs&&crypto.createHash('sha256').update(b).digest('hex')!==x.lfs.sha256)throw Error('size '+b.length)
 fs.writeFileSync(dir+f,b);console.log('ok',f,b.length);return
 }catch(e){console.log(host,rev,f,e.message)}
 }
 process.exitCode=1
}))
})()
