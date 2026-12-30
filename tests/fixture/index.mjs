/** Test-only, never in the release. Implements the DSH adapter contract in an empty web profile. */
export const name='zhapi-test-source'
export const inject=['llm']
function reply(s){
  if(s.includes('仅初始化会话'))return '已就绪'
  if(s.includes('只返回 guidance'))return JSON.stringify({guidance:'用两步建立规则，先展示眼前的物品，再展示街区变化。'})
  if(s.includes('本段各句 ')){
    const parts=JSON.parse(s.split('本段各句 ')[1].split('\n')[0])
    const shots=parts.map((_,i)=>({
      place:['商店','办公室','教室','公园','诊所','街道','车站','广场','家里'][i%9],
      action:['挥手','展示','跳','思考','跑','寻找','点头','惊退','转身'][i%9],
      prop:['票','苹果','钥匙','书','手机','背包','包裹','奖杯','花'][i%9].replace('背包','放大镜'),
      camera:['半身','道具特写','全景','近景','跟拍','双人','低角度','俯拍','半身'][i%9],
      mood:['高兴','好奇','震惊','紧张'][i%4],actor:['小米','阿树','阿南','小圆','方叔','小麦'][i%6],
      partner:i%9===5?'阿南':'无'
    }))
    return JSON.stringify({shots})
  }
  const count=Number(s.match(/严格返回 (\d+) 篇/)?.[1]||1)
  return JSON.stringify({stories:Array.from({length:count},(_,i)=>({
    title:'车票的另一面'+(i+1),rule:'车票上的站名每天都变。',
    narration:'在扎啤小镇，一张车票只能坐'+(i+1)+'次。小米走进商店买了一张车票，翻过来却看见一颗苹果。她拿着苹果走进办公室，抽屉里多了一串钥匙。她跳进教室打开柜子，发现一本书。她在公园看书时，电话响了。医生让她拿着放大镜在街上找一只包裹。她赶到车站，包裹里是一座奖杯。她回到广场的时候才发现，原来每个在这里认真找路的人，都已经带着自己的地图抵达了终点。',
    scenes:['售票台递出车票','打开教室柜门','广场举起奖杯']
  }))})
}
export function apply(ctx){
  const adapter={
    providerInfo:id=>({id,name:'本地测试'}),providerRetryPolicy:()=>undefined,
    listModels:async provider=>[{id:'studio-test',name:'studio-test',provider}],
    resolveModel:async(provider,id)=>({provider,id,name:id}),
    async prepareCall(provider,id){return {model:await this.resolveModel(provider,id),stream:v=>this.stream(v)}},
    async *stream(options){
      const text=reply(options.messages.at(-1).content[0].text)
      yield {type:'block-start',index:0,blockType:'text'}
      yield {type:'text-delta',index:0,text}
      yield {type:'block-end',index:0,block:{type:'text',text}}
      yield {type:'finish',reason:{kind:'stop'}}
    }
  }
  ctx.effect(()=>ctx.llm.registerAdapter(['zhapi-fixture'],adapter),'zhapi test only')
}
