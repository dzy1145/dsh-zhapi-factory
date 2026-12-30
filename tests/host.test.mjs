import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,writeFile,realpath,mkdtemp,mkdir,rm,readdir,symlink,lstat} from 'node:fs/promises'
import {join,resolve,dirname,basename} from 'node:path'
import {tmpdir} from 'node:os'
import {local} from '../src/index.mjs'
import {workspace,safeDir,deployRuntime,sha,childEnv,unpackTool} from '../src/paths.mjs'
import {catalog,resolveModel,answer} from '../src/model.mjs'
import {archiveOf} from '../scripts/archive.mjs'

async function temp(t){
  const parent=await realpath(tmpdir())
  const dir=await mkdtemp(join(parent,'zhapi-test-'))
  t.after(async()=>{
    assert.equal(dirname(dir),parent)
    assert(basename(dir).startsWith('zhapi-test-')&&!(await lstat(dir)).isSymbolicLink())
    await rm(dir,{recursive:true,force:true,maxRetries:4})
  })
  return dir
}
const llm={
  listProviders:()=>[{id:'offline'},{id:'other'},{id:'deepseek-test'}],
  async listModels(id){
    if(id==='offline')throw Error('provider disconnected')
    if(id==='other')return [{id:'local'},{id:'art',inputModalities:['image']}]
    return [{id:'deepseek-pro'},{id:'deepseek-flash'},{id:'deepseek-flash'}]
  },
  async *stream(req){
    assert.equal(req.messages[0].content[0].text,'剧本')
    assert.equal(req.tools,undefined)
    yield {type:'thinking-delta',text:'hidden'}
    yield {type:'text-delta',text:'早'}
    yield {type:'text-delta',text:'安'}
    yield {type:'finish',reason:{kind:'stop'}}
  }
}
test('model catalogue skips unavailable providers and image-only routes',async()=>{
  const routes=await catalog(llm)
  assert.equal(routes.length,3)
  assert.equal(resolveModel(routes,'自动').model,'deepseek-flash')
  assert.equal(resolveModel(routes,'other / local').model,'local')
  assert.throws(()=>resolveModel(routes,'missing'),/模型/)
  assert.throws(()=>resolveModel([],'自动'),/模型/)
})
test('only a completed text response is admitted, respecting cancellation',async()=>{
  const payload={model:'自动',prompt:'剧本'}
  const signal=new AbortController().signal
  assert.equal(await answer(llm,payload,signal),'早安')
  await assert.rejects(answer(llm,payload,AbortSignal.abort()),{name:'AbortError'})
  await assert.rejects(answer({...llm,async *stream(){yield {type:'text-delta',text:'incomplete'}}},payload,signal),/未完成/)
  await assert.rejects(answer({...llm,async *stream(){yield {type:'finish',reason:{kind:'max-tokens'}}}},payload,signal),/长度限制/)
})
test('control room accepts only same-origin loopback requests',()=>{
  const ok=(host,ip='127.0.0.1',extra={})=>local({socket:{remoteAddress:ip},headers:{host,...extra}})
  assert(ok('localhost:8989','::1'))
  assert(ok('127.0.0.1:1234','::ffff:127.0.0.1',{origin:'http://127.0.0.1:1234'}))
  assert(!ok('example.net'))
  assert(!ok('localhost','203.0.113.1'))
  assert(!ok('localhost',undefined,{origin:'http://example.net'}))
  assert(!ok('localhost',undefined,{'sec-fetch-site':'cross-site'}))
  assert(Object.keys(childEnv()).every(k=>!/token|key|secret|proxy|^DSH|^PYTHON|^NODE_OPTIONS/i.test(k)))
})
test('folder selection is idempotent and does not merge into existing data',async t=>{
  const parent=await temp(t)
  const folder=join(parent,'工作 目录')
  await mkdir(folder)
  const chosen=await workspace(folder)
  assert.equal(chosen,join(folder,'扎啤工厂'))
  assert.equal(await workspace(chosen),chosen)
  assert.equal(await workspace(folder),chosen)
  const expected=['.factory','制作','会话','已发布','待发布','zhapi.workspace.json']
  assert.deepEqual((await readdir(chosen)).sort(),expected.sort())
  const occupied=join(parent,'扎啤工厂')
  await mkdir(occupied)
  await writeFile(join(occupied,'existing.txt'),'不动')
  await assert.rejects(workspace(parent),/已包含/)
  assert.deepEqual(await readdir(occupied),['existing.txt'])
  await assert.rejects(workspace('relative'))
  await assert.rejects(workspace('\\\\server\\share'))
  await assert.rejects(workspace(join(parent,'no-such-folder')))
})
test('folder selector does not walk junctions even for missing descendants',async t=>{
  const parent=await temp(t)
  const plain=join(parent,'plain')
  const link=join(parent,'link')
  await mkdir(plain)
  await symlink(plain,link,process.platform==='win32'?'junction':'dir')
  await assert.rejects(workspace(link))
  await assert.rejects(safeDir(join(link,'inside')))
  assert.deepEqual(await readdir(plain),[])
})
test('installation checks every payload entry, repairs damaged files, and preserves user folders',async t=>{
  const parent=await temp(t),root=await workspace(parent)
  const bundle=resolve('lib')
  const manifest=JSON.parse(await readFile(join(bundle,'manifest.json')))
  assert.equal(sha(await readFile(join(bundle,'runtime.tar.gz'))),manifest.sha256)
  assert.equal(manifest.version,JSON.parse(await readFile('package.json')).version)
  const dir=await deployRuntime(root,bundle)
  const files=Object.keys(manifest.files)
  assert(files.includes('studio.js')&&files.includes('browser/index.mjs')&&files.includes('factory/studio.py'))
  assert(files.every(k=>!/(?:^tests|\.bak-|\.pyc|sqlite|\.log|\.env|\.mp4|node_modules|__pycache__|fixture)/.test(k)))
  for(const [file,{hash}] of Object.entries(manifest.files)){
    assert.equal(sha(await readFile(join(dir,file))),hash,file)
  }
  const worker=join(dir,'worker.py'),movie=join(root,'待发布','用户.mp4')
  await writeFile(movie,'保留')
  await writeFile(worker,'damaged')
  assert.equal(await deployRuntime(root,bundle),dir)
  assert.equal(sha(await readFile(worker)),manifest.files['worker.py'].hash)
  assert.equal(await readFile(movie,'utf8'),'保留')
})
test('source archives and Windows checkouts reproduce the same distribution',()=>{
  const pack=eol=>archiveOf({
    'package/LICENSE':Buffer.from('MIT'+eol+'许可'+eol),
    'voices.lock':Buffer.from('test==1'+eol),
    'other.bin':Buffer.from([0,10,13,10,255])
  },'1.0.0')
  const fromGit=pack('\n')
  assert.deepEqual(fromGit,pack('\r\n'))
  assert.equal(fromGit.manifest.files['other.bin'].hash,sha(Buffer.from([0,10,13,10,255])))
})
test('bad downloads, traversal and empty runtime files fail closed',async t=>{
  const parent=await temp(t)
  const root=await workspace(parent)
  const {archive,manifest}=archiveOf({'worker.py':Buffer.from('abc')},'test')
  const hostile={...manifest,files:{'../secret':manifest.files['worker.py']}}
  await writeFile(join(parent,'manifest.json'),JSON.stringify(hostile))
  await writeFile(join(parent,'runtime.tar.gz'),archive)
  await assert.rejects(deployRuntime(root,parent),/清单无效/)
  await writeFile(join(parent,'runtime.tar.gz'),Buffer.from('tampered'))
  await assert.rejects(deployRuntime(root,parent),/校验失败/)
  assert.throws(()=>archiveOf({'../oops':Buffer.from('abc')}))
  assert.throws(()=>archiveOf({empty:Buffer.alloc(0)}))
  await assert.rejects(unpackTool('ffmpeg',Buffer.from('bad')),/校验失败/)
})
