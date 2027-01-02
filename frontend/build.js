import {build,context} from 'esbuild'
import {readFileSync,writeFileSync,mkdirSync,existsSync,readdirSync,unlinkSync} from 'node:fs'
import {createServer} from 'node:http'
import {extname} from 'node:path'
const dev=process.argv.includes('--serve')
const out=dev?'dist':'../site'
const config={loader:{'.woff2':'dataurl'},entryPoints:['src/main.jsx'],bundle:true,jsx:'automatic',format:'esm',splitting:true,outdir:out,minify:!dev,metafile:true,define:{'process.env.NODE_ENV':JSON.stringify(dev?'development':'production')}}
if(!process.argv.includes('--preview')){
 mkdirSync(out,{recursive:true})
 for(const [name,dir] of [['Manrope','@fontsource-variable/manrope'],['Three','three']])
  writeFileSync(out+'/'+name+'-LICENSE.txt',readFileSync('node_modules/'+dir+'/LICENSE'))
 const sample=JSON.parse(readFileSync('../data/sample.json'))
 if(sample.facilities.length!==74 || sample.medicines.length!==50 || sample.samples.length!==3700)
  throw Error('The sample database must contain 74 facilities, 50 supplies and 3,700 inventory records.')
 // The catalog already identifies every row in facility/medicine order.
 const {samples,...catalog}=sample
 const fractions={}
 const bytes=[],bits=[]
 const rows=samples.map(([id,mid,...data],i)=>{
  if(catalog.facilities[Math.floor(i/catalog.medicines.length)].id!==id||
    catalog.medicines[i%catalog.medicines.length].id!==mid)throw Error('Unexpected sample order')
  // One unsigned 16-bit stock count followed by seven unsigned daily counts.
  if(!Number.isInteger(data[0])){
   fractions[i]=data[0]
   data[0]=0
  }
  if(data.length!==8||data.some((v,k)=>!Number.isInteger(v)||v<0||v>(k?255:65535)))
   throw Error('Sample value outside the packed inventory range')
  // Rice coding (k=2) keeps small daily changes compact without rounding any values.
  let sum=data[1]
  for(let j=1;j<7;j++){
   const delta=data[j+1]-Math.round(sum/j)
   sum+=data[j+1]
   const u=delta<0?-2*delta-1:2*delta
   for(let n=u>>2;n;n--)bits.push(1)
   bits.push(0,u&1,(u>>1)&1)
  }
  return [data[0]>>8,data[0]&255,data[1]]
 })
 bytes.push(...rows.flat())
 const start=bytes.length
 bits.forEach((bit,i)=>{bytes[start+(i>>3)]|=bit<<(i%8)})
 const rice=Buffer.from(bytes).toString('base64')
 writeFileSync(out+'/sample.json',JSON.stringify({...catalog,rice,fractions}))
 const template=readFileSync('index.html','utf8')
 const html=template.replace('/src/main.jsx','/main.js').replace('</head>','<link rel="stylesheet" href="/main.css"></head>')
 writeFileSync(out+'/index.html',html)
 writeFileSync(out+'/404.html',html)
 writeFileSync(out+'/_headers','/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Cache-Control: public, max-age=0, must-revalidate\n')
 for(const route of ['explore','staff','home','dashboard','simulator','how-it-works']){
  mkdirSync(out+'/'+route,{recursive:true})
  writeFileSync(out+'/'+route+'/index.html',html)
 }
 if(dev) await (await context(config)).watch()
 else {
  const result=await build({...config,loader:{'.woff2':'file'},legalComments:"linked"})
  const outputs=new Set(Object.keys(result.metafile.outputs).map(path=>path.replaceAll('\\','/').split('/').pop()))
  // Remove only obsolete generated bundles from this build's output directory.
  for(const file of readdirSync(out))if(/\.(js|css)(\.LEGAL\.txt)?$/.test(file)&&!outputs.has(file))unlinkSync(out+'/'+file)
  const inline=await build({...config,write:false,splitting:false,format:'iife'})
  const get=ext=>inline.outputFiles.find(f=>f.path.endsWith(ext)).text
  const boot=`window.needxSample=${readFileSync(out+'/sample.json','utf8')};
   document.addEventListener('click',event=>{
    const href=event.target.closest('a')?.getAttribute('href')
    if(!href?.startsWith('/'))return
    event.preventDefault()
    location.search='?page='+href.replace('?','&')
   });`
  writeFileSync('../NeedX.html',template
   .replace('</head>',()=>'<style>'+get('.css')+'</style></head>')
   .replace(/<script[^>]+><\/script>/,()=>'<script>'+boot+get('.js')+'</script>'))
 }
}
if(dev||process.argv.includes('--preview')){
 const firstPort=Number(process.env.PORT)||(dev?5173:4173)
 let port=firstPort
 const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname
  const known=['/','/explore','/staff','/home','/dashboard','/simulator','/how-it-works'].includes(path.replace(/\/$/,'')||'/')
  const asset=/^\/[\w-]+\.(js|css|json|woff2)$/.test(path)
  const file=asset?path:known?path.replace(/\/$/,'')+'/index.html':'/404.html'
  if(!existsSync(out+file)){res.writeHead(404);return res.end('Not found')}
  if(!known&&!asset)res.statusCode=404
  res.setHeader('Cache-Control','no-cache')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Type',({'.woff2':'font/woff2','.js':'text/javascript','.css':'text/css','.json':'application/json','.html':'text/html'})[extname(file)]+'; charset=utf-8')
  res.end(readFileSync(out+file))
 })
 server.on('error',error=>{
  if(error.code==='EADDRINUSE' && port<firstPort+20){
   console.log('Port '+port+' is busy. Trying '+(port+1)+'...')
   server.listen(++port,'127.0.0.1')
   return
  }
  console.error('Could not start NeedX:',error.message)
  process.exit(1)
 })
 server.once('listening',()=>console.log('NeedX: http://127.0.0.1:'+server.address().port))
 server.listen(port,'127.0.0.1')
}





