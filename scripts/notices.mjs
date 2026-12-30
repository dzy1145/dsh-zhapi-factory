import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {atomic} from '../src/paths.mjs'

export async function notices(results){
  const roots=new Set()
  for(const result of results){
    for(const entry of Object.keys(result.metafile.inputs)){
      const match=entry.replaceAll('\\','/').match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//)
      if(match)roots.add(match[1])
    }
  }
  if(!roots.has('node_modules/three')||!roots.has('node_modules/react'))throw Error('依赖记录不完整')
  const blocks=[
    '# Third-party notices',
    'The visual workflow descends from [Town Story Engine](https://github.com/CocajolaOffical/town-story-engine) and its locally developed control room. See LICENSE for the MIT terms. The DSH runtime uses its own programmatic cast, scenery and renderer. No original project media, character packs or user data are distributed.',
    'Playwright Core is included under Apache-2.0. Its LICENSE, NOTICE and ThirdPartyNotices.txt are in the browser directory of lib/runtime.tar.gz. Microsoft Edge is supplied by the operating system.',
    'FFmpeg and FFprobe are separate executables. When absent, the plugin fetches pinned [@seankit builds](https://github.com/seansongx/ffmpeg-npm). See [FFmpeg licensing and source](https://ffmpeg.org/legal.html). Optional online narration installs [edge-tts](https://github.com/rany2/edge-tts) and its dependencies on demand from the versions in runtime/voices.lock. DeepSeek Harness, Microsoft services and Douyin have their own terms.',
    '## Bundled graphics and interface libraries'
  ]
  for(const dir of [...roots].sort()){
    const pkg=JSON.parse(await readFile(join(dir,'package.json'),'utf8'))
    const file=(await readdir(dir)).find(n=>/^licen[cs]e(?:\.md|\.txt)?$/i.test(n))
    if(!file)throw Error('缺少许可证 '+dir)
    const body=(await readFile(join(dir,file),'utf8')).replace(/\r\n/g,'\n').replace(/[ \t]+$/gm,'').trim()
    blocks.push('### '+pkg.name+' '+pkg.version+' ('+pkg.license+')\n\n~~~text\n'+body+'\n~~~')
  }
  const output=blocks.join('\n\n')+'\n'
  const previous=await readFile('THIRD_PARTY.md','utf8').catch(()=>null)
  if(previous!==output)await atomic('THIRD_PARTY.md',output)
}
