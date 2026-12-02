import test from 'node:test'
import assert from 'node:assert/strict'
import {resolvePilotMode} from '../server/orchestration-pilot.js'
import handler from '../api/v1/conversations/respond.js'

const body={
 conversation_id:'77777777-7777-4777-8777-777777777807',
 protocolo:'20990101-9987',mode:'sugestao',agent_hint:'clara',contact:{kind:'lead'},
 messages:[{direction:'inbound',author:'contact',type:'texto',text:'Quero um plano de saúde para minha esposa'}]
}
const env={VERCEL_ENV:'production'}
const successful={mode:'clara_murilo',revision:27,blocked:false,
 clara_apresentada:true,murilo_apresentado:false}
const timeout=()=>Object.assign(new Error('test timeout'),{name:'TimeoutError'})

test('Bridge lenta na primeira tentativa: segundo pin válido habilita somente modo autorizado',async()=>{
 const signals=[]
 const calls=[]
 const result=await resolvePilotMode(body,env,async(action,params,signal)=>{
  calls.push(action);signals.push(signal)
  assert.equal(params.protocolo,body.protocolo)
  assert.equal(params.conversationId,body.conversation_id)
  if(calls.length===1)throw timeout()
  return successful
 })
 assert.equal(calls.length,2)
 assert.deepEqual(calls,['orchestration_pilot_pin','orchestration_pilot_pin'])
 assert.ok(signals.every(s=>s instanceof AbortSignal))
 assert.equal(result.mode,'clara_murilo')
 assert.equal(result.revision,27)
})

test('Duas tentativas sem Bridge: falha fechada, não volta para modo padrão',async()=>{
 let calls=0
 await assert.rejects(resolvePilotMode(body,env,async()=>{
  calls++
  throw timeout()
 }),e=>e.name==='TimeoutError')
 assert.equal(calls,2)
})
test('Protocolo assumido por humano não é reconsultado nem liberado por retry',async()=>{
 let calls=0
 await assert.rejects(resolvePilotMode(body,env,async()=>{
  calls++
  throw Error('protocol_not_with_agent')
 }),/protocol_not_with_agent/)
 assert.equal(calls,1)
 await assert.rejects(resolvePilotMode(body,env,async()=>{
  calls++
  return {...successful,blocked:true}
 }),/protocol_not_with_agent/)
 assert.equal(calls,2)
})
test('Resposta inválida não é aceita, nem provoca terceira tentativa',async()=>{
 let calls=0
 await assert.rejects(resolvePilotMode(body,env,async()=>{
  calls++
  return {mode:'clara_murilo',revision:1,blocked:false}
 }),/invalid_orchestration_pin/)
 assert.equal(calls,1)
})
test('API em produção retorna 503 depois dos dois timeouts, sem iniciar Murilo',async()=>{
 const keys=['VERCEL_ENV','PHOENIX_ONE_TOKEN','VITE_SUPABASE_URL','PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN']
 const originals=keys.map(k=>process.env[k]),before=globalThis.fetch
 process.env.VERCEL_ENV='production'
 process.env.PHOENIX_ONE_TOKEN='fixture-unit-token'
 process.env.VITE_SUPABASE_URL='https://junior-test.invalid'
 process.env.PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN='fixture-unit-bridge'
 let calls=0
 globalThis.fetch=async(_url,options)=>{
  const req=JSON.parse(options.body)
  assert.equal(req.action,'orchestration_pilot_pin')
  calls++
  throw timeout()
 }
 const res={statusCode:200,setHeader(){},status(s){this.statusCode=s;return this},json(x){this.data=x;return x}}
 try{
  await handler({method:'POST',headers:{authorization:'Bearer fixture-unit-token'},body},res)
  assert.equal(calls,2)
  assert.equal(res.statusCode,503)
  assert.equal(res.data.error,'orchestration_pilot_unavailable')
  assert.equal(res.data.agent,undefined)
 }finally{
  globalThis.fetch=before
  keys.forEach((key,i)=>originals[i]===undefined?delete process.env[key]:process.env[key]=originals[i])
 }
})
