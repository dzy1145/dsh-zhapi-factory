/** Use only the host's enabled text models. No transport credentials cross the worker pipe. */
export async function catalog(llm) {
  const routes=[]
  for(const p of await llm.listProviders()){
    try{
      for(const m of await llm.listModels(p.id)){
        if(!m.id||m.inputModalities&&!m.inputModalities.includes('text'))continue
        const key=p.id+' / '+m.id
        if(!routes.some(x=>x.key===key))routes.push({key,provider:p.id,model:m.id})
      }
    }catch{ /* A disconnected provider must not hide the rest of the catalogue. */ }
  }
  return routes
}
export function resolveModel(routes,key){
  if(key==='自动'){
    const pick=routes.find(x=>/deepseek/i.test(x.provider)&&/flash/i.test(x.model))??
      routes.find(x=>/deepseek/i.test(x.provider))??routes[0]
    if(pick)return pick
  }else{
    const pick=routes.find(x=>x.key===key)
    if(pick)return pick
  }
  throw Error('DSH 中没有可用的所选模型，请检查账号与模型设置')
}
export async function answer(llm,request,signal){
  const {provider,model}=resolveModel(await catalog(llm),request.model)
  const {prompt}=request
  if(typeof prompt!=='string'||!prompt.trim()||prompt.length>100000)throw Error('模型输入长度异常')
  let text='',finish
  const messages=[{role:'user',content:[{type:'text',text:prompt}]}]
  const input={provider,model,messages,signal}
  for await(const chunk of llm.stream(input)){
    signal.throwIfAborted()
    if(chunk.type==='text-delta')text+=chunk.text
    if(chunk.type==='finish')finish=chunk.reason.kind
    if(text.length>200000)throw Error('模型回复过长，请减小批量')
  }
  signal.throwIfAborted()
  if(finish==='max-tokens')throw Error('回复已达到模型长度限制，请减小批量')
  if(finish!=='stop'||!text.trim())throw Error('DSH 模型未完成回复，请在模型设置中核对账号和额度')
  return text.trim()
}
