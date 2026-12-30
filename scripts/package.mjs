/** Assemble the plugin from an explicit list. No lifecycle scripts or npm backup globs. */
import {lstat,readFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {archiveOf} from './archive.mjs'
import {atomic,sha} from '../src/paths.mjs'

process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const pkg=JSON.parse(await readFile('package.json','utf8'))
const list=['package.json','icon.svg','LICENSE','README.md','THIRD_PARTY.md','cordis.patch.yml',
  'lib/index.js','lib/client.js','lib/manifest.json','lib/runtime.tar.gz']
if(pkg.name!=='dsh-zhapi-factory'||list.slice(1).sort().join()!==[...pkg.files].sort().join())
  throw Error('发布清单与 package.json 不符')
const files={}
for(const file of list){
  if(!(await lstat(file)).isFile())throw Error('文件缺失或包含链接 '+file)
  files['package/'+file]=await readFile(file)
}
const payload=JSON.parse(files['package/lib/manifest.json'])
if(payload.version!==pkg.version||sha(files['package/lib/runtime.tar.gz'])!==payload.sha256)
  throw Error('内嵌版本或校验码不符')
const {archive,manifest}=archiveOf(files,pkg.version)
const file=pkg.name+'.tgz'
await mkdir('dist',{recursive:true})
await atomic('dist/'+file,archive)
await atomic('dist/SHA256SUMS.txt',manifest.sha256+'  '+file+'\n')
console.log(file,archive.length,'bytes',manifest.sha256)
