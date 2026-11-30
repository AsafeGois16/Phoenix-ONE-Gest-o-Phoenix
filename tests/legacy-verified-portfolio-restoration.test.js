import test from 'node:test'
import assert from 'node:assert/strict'
import {respondValidated} from '../api/v1/conversations/respond.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const pin={mode:'clara_murilo',revision:7,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}}
const response=()=>({statusCode:200,setHeader(){},status(v){this.statusCode=v;return this},json(v){this.data=v;return v}})
const body=()=>({conversation_id:'11111111-1111-4111-8111-111111111111',
 protocolo:'20990101-9880',mode:'sugestao',contact:{kind:'cliente'},agent_hint:'clara',
 messages:[
  inc('Bom dia, quero consultar meus seguros e parcelas em aberto.'),
  out('Olá! Sou a Clara, concierge da Phoenix Insurance. Para localizar seus seguros, pode informar o CPF ou CNPJ do titular?'),
  inc('52998224725'), // CPF sintético válido para teste local, não cadastrado em gestão real
  out('Para verificar sua identidade, pode informar sua data de nascimento no formato DD/MM/AAAA?'),
  inc('01/01/1990')
 ]})
test('REGRESSÃO 30/11: consulta de seguros e parcelas mantém contrato original após V4 de renovação ser ativado',async()=>{
 const keys=['PHOENIX_ONE_V4_VERIFIED_CONTEXT','PHX_UNIVERSAL_RENEWAL_LOOKUP','PHX_MURILO_CLOSED_QUESTIONS',
  'VITE_SUPABASE_URL','PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN']
 const previous=keys.map(k=>process.env[k])
 const original=globalThis.fetch
 process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
 process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP='true'
 delete process.env.PHX_MURILO_CLOSED_QUESTIONS
 process.env.VITE_SUPABASE_URL='https://junior-test.invalid'
 process.env.PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN='fixture-only'
 const requests=[]
 globalThis.fetch=async (_url,options)=>{
  const request=JSON.parse(options.body)
  requests.push(request)
  if(request.action==='identity_context')return {ok:true,json:async()=>({
   status:'verified',policies:[{ramo:'Auto',seguradora:'Bradesco',numero:'TESTE-01',status:'em_vigor'}],
   installments:[{apolice:'TESTE-01',ramo:'Auto',vencimento:'2026-11-15',valor:289.90,vencida:true}],
   pending:[]
  })}
  if(request.action==='context')return {ok:true,json:async()=>({})}
  throw new Error('unexpected_bridge_action')
 }
 try{
  const res=response()
  await respondValidated(body(),res,pin)
  assert.equal(res.statusCode,200)
  const calls=requests.filter(r=>r.action==='identity_context')
  assert.equal(calls.length,1)
  assert.equal(calls[0].documentType,'cpf')
  assert.equal(calls[0].proof.birth_date,'1990-01-01')
  assert.equal(calls[0].v4,undefined,'consulta de carteira não deve usar V4')
  assert.equal(calls[0].purpose,undefined,'consulta de carteira usa contrato original')
  assert.equal(res.data.agent,'clara')
  assert.equal(res.data.humanHandoff,false)
  assert.match(res.data.reply,/Seguros:/i)
  assert.match(res.data.reply,/Bradesco/)
  assert.match(res.data.reply,/Parcela vencida:/i)
  assert.match(res.data.reply,/289,90/)
  assert.doesNotMatch(res.data.reply,/não foi possível concluir a validação/i)
 }finally{
  globalThis.fetch=original
  keys.forEach((k,i)=>previous[i]===undefined?delete process.env[k]:process.env[k]=previous[i])
 }
})
