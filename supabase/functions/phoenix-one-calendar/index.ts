import {createClient} from 'npm:@supabase/supabase-js@2.49.10'
import postgres from 'npm:postgres@3.4.5'

/**
 * Calendário operacional Phoenix ONE (independente de leads/CRM).
 * GET: exceções publicáveis, sem dados pessoais.
 * POST: usuário Phoenix ONE com role owner/admin, JWT verificado e auditoria no banco.
 */
const URL=Deno.env.get('SUPABASE_URL')||''
const ANON=Deno.env.get('SUPABASE_ANON_KEY')||''
const DATABASE_URL=Deno.env.get('SUPABASE_DB_URL')||''
const ORIGIN='https://phoenix-one-ai.vercel.app'
const HEADERS={
 'Access-Control-Allow-Origin':ORIGIN,
 'Access-Control-Allow-Methods':'GET, POST, OPTIONS',
 'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info',
 'Access-Control-Max-Age':'600',
 'Content-Type':'application/json; charset=utf-8',
 'Cache-Control':'no-store',
 'Vary':'Origin',
 'X-Content-Type-Options':'nosniff'
}
const reply=(status,object)=>new Response(JSON.stringify(object),{status,headers:HEADERS})
const sql=postgres(DATABASE_URL,{max:2,prepare:false,connect_timeout:7,idle_timeout:10})
const formatDay=value=>{
 if(typeof value!=='string'||!/^20(?:2[5-9]|3[0-5])-\d\d-\d\d$/.test(value))return null
 const d=new Date(value+'T12:00:00Z')
 return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value?value:null
}
const formatTime=value=>typeof value==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)?value:null
const minutes=s=>Number(s.slice(0,2))*60+Number(s.slice(3,5))
const changeDays=(start,end)=>{
 const a=new Date(start+'T12:00:00Z'),b=new Date(end+'T12:00:00Z')
 const count=Math.round((b.getTime()-a.getTime())/86400000)+1
 if(count<1||count>31)return null
 return Array.from({length:count},(_,i)=>{
  const d=new Date(a.getTime()+i*86400000)
  return d.toISOString().slice(0,10)
 })
}
const list=async()=>{
 const rows=await sql.unsafe(
  "select day::text as date,kind as type,to_char(starts_at,'HH24:MI') as start,to_char(ends_at,'HH24:MI') as \"end\",reason as label from phoenix_one.calendar_overrides where day between '2025-01-01'::date and '2035-12-31'::date order by day limit 1000"
 )
 return rows.map(r=>({date:r.date,type:r.type,start:r.start,end:r.end,label:r.label}))
}
Deno.serve(async req=>{
 try{
  if(req.method==='OPTIONS'){
   if(req.headers.get('origin')!==ORIGIN)return reply(403,{error:'origin_not_allowed'})
   return new Response(null,{status:204,headers:HEADERS})
  }
  if(req.method==='GET'){
   // A operação é pública para cálculo de datas, mas MOTIVOS internos
   // só são visíveis a um usuário autorizado do Phoenix ONE.
   let authenticatedReader=false
   const auth=req.headers.get('authorization')||''
   const token=auth.startsWith('Bearer ')?auth.slice(7):''
   if(token.length>=40&&URL&&ANON){
    const supa=createClient(URL,ANON,{auth:{autoRefreshToken:false,persistSession:false}})
    const {data:{user},error}=await supa.auth.getUser(token)
    if(!error&&user){
     const matched=await sql.unsafe("select 1 from phoenix_one.admin_users where user_id=$1::uuid limit 1",[user.id])
     authenticatedReader=matched.length>0
    }
   }
   const overrides=await list()
   return reply(200,{overrides:authenticatedReader?overrides:overrides.map(row=>({
    ...row,label:row.type==='closed'?'Fechamento programado':'Expediente especial'
   }))})
  }
  if(req.method!=='POST')return reply(405,{error:'method_not_allowed'})
  if(req.headers.get('origin')!==ORIGIN)return reply(403,{error:'origin_not_allowed'})
  const authorization=req.headers.get('authorization')||''
  const token=authorization.startsWith('Bearer ')?authorization.slice(7):''
  if(token.length<40||!URL||!ANON)return reply(401,{error:'unauthorized'})
  const supa=createClient(URL,ANON,{auth:{autoRefreshToken:false,persistSession:false}})
  const {data:{user},error}=await supa.auth.getUser(token)
  if(error||!user)return reply(401,{error:'invalid_session'})
  const admin=await sql.unsafe(
   "select role from phoenix_one.admin_users where user_id=$1::uuid limit 1",
   [user.id]
  )
  if(!admin.length||!['owner','admin'].includes(admin[0].role))
   return reply(403,{error:'calendar_admin_required'})
  const raw=await req.text()
  if(raw.length>4000)return reply(413,{error:'request_too_large'})
  let body
  try{body=JSON.parse(raw)}catch{return reply(400,{error:'invalid_json'})}
  if(!body||typeof body!=='object')return reply(400,{error:'invalid_request'})
  if(body.action==='delete'){
   const day=formatDay(body.date)
   if(!day)return reply(400,{error:'invalid_date'})
   await sql.unsafe("delete from phoenix_one.calendar_overrides where day=$1::date",[day])
   return reply(200,{ok:true,overrides:await list()})
  }
  if(body.action!=='upsert')return reply(400,{error:'invalid_action'})
  const start=formatDay(body.date),end=formatDay(body.until||body.date)
  const days=start&&end?changeDays(start,end):null
  const type=body.type
  const label=typeof body.label==='string'?body.label.trim():''
  const startTime=type==='open'?formatTime(body.start):null
  const endTime=type==='open'?formatTime(body.end):null
  if(!days||!['open','closed'].includes(type)||label.length<3||label.length>140||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(label)||
    (type==='open'&&(!startTime||!endTime||minutes(startTime)>=minutes(endTime))))
   return reply(400,{error:'invalid_calendar_override'})
  await sql.begin(async tx=>{
   for(const day of days){
    await tx.unsafe(
     "insert into phoenix_one.calendar_overrides(day,kind,starts_at,ends_at,reason,updated_by,updated_at) values($1::date,$2,$3::time,$4::time,$5,$6::uuid,now()) on conflict(day) do update set kind=excluded.kind,starts_at=excluded.starts_at,ends_at=excluded.ends_at,reason=excluded.reason,updated_by=excluded.updated_by,updated_at=now()",
     [day,type,startTime,endTime,label,user.id]
    )
   }
  })
  return reply(200,{ok:true,updated:days.length,overrides:await list()})
 }catch(error){
  console.warn('phoenix_calendar_error',JSON.stringify({name:error?.name||'unknown'}))
  return reply(503,{error:'calendar_unavailable'})
 }
})
