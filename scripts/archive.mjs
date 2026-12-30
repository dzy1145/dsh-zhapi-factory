import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'

// Standard, deterministic ustar. No build-machine timestamps, identities or absolute paths.
function header(name,size){
  if(Buffer.byteLength(name)>99)throw Error('安装文件名过长 '+name)
  const h=Buffer.alloc(512)
  h.write(name,0);h.write('0000644',100);h.write('0000000',108);h.write('0000000',116)
  h.write(size.toString(8).padStart(11,'0'),124);h.write('00000000000',136)
  h.fill(32,148,156);h.write('0',156);h.write('ustar',257);h.write('00',263)
  h.write(h.reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148)
  return h
}

export function archiveOf(inputs,version){
  const manifest={version:version,files:{}},pieces=[]
  let offset=0
  for(const file of Object.keys(inputs).sort()){
    if(!/^[\w.-]+(?:\/[\w.-]+)*$/.test(file)||file.split('/').some(x=>x==='.'||x==='..'))throw Error('文件名异常 '+file)
    const input=inputs[file]
    if(!Buffer.isBuffer(input)||!input.length)throw Error('安装文件无效 '+file)
    // Preserve the two Windows text entries shipped in 1.0.0 across LF-only source checkouts.
    const data=file==='voices.lock'||file==='package/LICENSE'
      ?Buffer.from(input.toString('utf8').replace(/\r?\n/g,'\r\n')):input
    const pad=Buffer.alloc((512-data.length%512)%512)
    pieces.push(header(file,data.length),data,pad)
    manifest.files[file]={offset:offset+512,size:data.length,hash:createHash('sha256').update(data).digest('hex')}
    offset+=512+data.length+pad.length
  }
  const archive=gzipSync(Buffer.concat([...pieces,Buffer.alloc(1024)]),{level:9})
  manifest.sha256=createHash('sha256').update(archive).digest('hex')
  return {archive,manifest}
}
