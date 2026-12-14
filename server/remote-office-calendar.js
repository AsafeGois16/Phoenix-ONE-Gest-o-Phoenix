/**
 * A fonte de verdade do expediente é o banco privado Phoenix ONE.
 * O endpoint Supabase publica APENAS datas e horários, sem dados pessoais.
 * Uma falha não é tratada como calendário vazio: retorna null.
 */
let cache={expires:0,overrides:null}
export async function readOfficeCalendarOverrides({
 baseUrl=process.env.VITE_SUPABASE_URL,
 fetcher=fetch,
 now=Date.now(),
 timeout=1800,
 cacheEnabled=true
}={}){
 if(cacheEnabled&&cache.overrides!==null&&now<cache.expires)return cache.overrides
 if(typeof baseUrl!=='string')return null
 let base
 try{base=new URL(baseUrl)}catch{return null}
 if(base.protocol!=='https:'||!/^[a-z0-9-]+\.supabase\.co$/.test(base.hostname)||base.pathname!=='/')
  return null
 try{
  const res=await fetcher(base.origin+'/functions/v1/phoenix-one-calendar',{
   method:'GET',headers:{accept:'application/json',apikey:process.env.VITE_SUPABASE_PUBLISHABLE_KEY||''},signal:AbortSignal.timeout(timeout),cache:'no-store'
  })
  if(!res.ok)return null
  const json=await res.json()
  if(!Array.isArray(json?.overrides)||json.overrides.length>1000)return null
  const overrides=[]
  for(const item of json.overrides){
   if(!item||typeof item.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(item.date)||
    !['open','closed'].includes(item.type)||typeof item.label!=='string'||item.label.length>140)return null
   if(item.type==='open'&&(!/^\d{2}:\d{2}$/.test(item.start)||!/^\d{2}:\d{2}$/.test(item.end)))return null
   overrides.push({date:item.date,type:item.type,start:item.start||null,end:item.end||null,label:item.label})
  }
  if(cacheEnabled)cache={expires:now+15000,overrides}
  return overrides
 }catch{return null}
}
