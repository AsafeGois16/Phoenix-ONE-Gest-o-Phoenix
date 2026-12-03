import test from 'node:test'
import assert from 'node:assert/strict'
import {respondValidated} from '../api/v1/conversations/respond.js'
import {assessBackofficeIntake,isAdministrativeMovementRequest} from '../server/backoffice-routing.js'
import {verifiedMovementDecision} from '../server/verified-movement.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const pin={mode:'clara_murilo',revision:11,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}}
const req=messages=>({
 conversation_id:'77777777-7777-4777-8777-777777777765',
 protocolo:'20990101-9765',mode:'sugestao',agent_hint:'clara',contact:{kind:'cliente'},messages
})
const response=()=>({statusCode:200,setHeader(){},status(v){this.statusCode=v;return this},json(v){this.data=v;return v}})
const history=[
 inc('Quero cancelar minha filha do plano de saúde'),
 out('Para realizar a exclusão da sua filha do plano de saúde, por favor informe o CPF do titular para localizar o contrato.'),
 inc('52998224725'),
 out('Para verificar sua identidade, pode informar sua data de nascimento no formato DD/MM/AAAA? Restam 3 tentativas de verificação.'),
 inc('01/01/1990')
]
const health={numero:'SAU-XYZ9876',ramo:'Saúde',linha:'Saúde',seguradora:'Amil'}
async function configured(fn){
 const names=['PHOENIX_ONE_V4_VERIFIED_CONTEXT','PHX_MURILO_CLOSED_QUESTIONS','PHX_UNIVERSAL_RENEWAL_LOOKUP']
 const old=names.map(n=>process.env[n]),oldFetch=globalThis.fetch
 process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='false'
 process.env.PHX_MURILO_CLOSED_QUESTIONS='true'
 process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP='false'
 try{await fn()}finally{
  globalThis.fetch=oldFetch
  names.forEach((k,i)=>old[i]===undefined?delete process.env[k]:process.env[k]=old[i])
 }
}
test('Pedir para cancelar/tirar a filha DO plano de Saúde é exclusão, não cancelamento do contrato',()=>{
 for(const phrase of [
  'Quero cancelar minha filha do plano de saúde',
  'Preciso tirar minha filha do meu plano de Saúde',
  'Cancelamento da minha filha no plano de Saúde',
  'Gostaria de excluir minha dependente do plano de Saúde'
 ]){
  assert.equal(isAdministrativeMovementRequest(phrase),true,phrase)
  const context=assessBackofficeIntake([inc(phrase)])
  assert.equal(context.type,'exclusao',phrase)
  assert.equal(context.product,'Saúde',phrase)
  assert.equal(context.relation,'dependente',phrase)
 }
 for(const phrase of [
  'Quero cancelar meu plano de Saúde por completo',
  'Quero cancelar meu seguro auto',
  'Quero incluir cobertura no plano da minha filha na nova cotação'
 ])assert.equal(isAdministrativeMovementRequest(phrase),false,phrase)
})
test('REGRESSÃO 03/12 09h22: identidade VERIFIED sem plano Saúde leva a Backoffice, não invalida identidade',async()=>{
 await configured(async()=>{
  const calls=[]
  globalThis.fetch=async(_url,opts)=>{
   calls.push(JSON.parse(opts.body))
   return {ok:true,json:async()=>({status:'verified',policies:[]})}
  }
  const res=response()
  await respondValidated(req(history),res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(calls.length,1)
  assert.equal(calls[0].action,'identity_context')
  assert.equal(calls[0].v4,undefined)
  assert.equal(calls[0].proof?.birth_date,'1990-01-01')
  assert.equal(res.data.agent,'clara')
  assert.equal(res.data.humanHandoff,false)
  assert.equal(res.data.handoff,null)
  assert.match(res.data.reply,/Posso encaminhar.*Backoffice/i)
  assert.match(res.data.reply,/identidade foi confirmada/i)
  assert.match(res.data.reply,/não localizei um plano de Saúde/i)
  assert.doesNotMatch(res.data.reply,/não foi possível concluir a validação|prova inválida|52998224725|1990-01-01/i)
  assert.doesNotMatch(JSON.stringify(res.data),/SAU-XYZ9876/)
 })
})
test('Outra categoria existente não deve aparecer como Saúde nem confirmar exclusão',async()=>{
 await configured(async()=>{
  globalThis.fetch=async()=>({ok:true,json:async()=>({status:'verified',policies:[
   {ramo:'Vida',seguradora:'Allianz',numero:'VID-9981'},
   {ramo:'Odontológico',seguradora:'Porto',numero:'ODO-7712'}
  ]})})
  const res=response()
  await respondValidated(req(history),res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(res.data.humanHandoff,false)
  assert.equal(res.data.handoff,null)
  assert.match(res.data.reply,/Posso encaminhar.*Backoffice/i)
  assert.match(res.data.reply,/identidade foi confirmada/i)
  assert.doesNotMatch(JSON.stringify(res.data),/Allianz|Porto|VID-9981|ODO-7712/)
 })
})
test('Saúde encontrado após VERIFIED: Clara pede seleção, não transfere como falha de identidade',async()=>{
 await configured(async()=>{
  globalThis.fetch=async()=>({ok:true,json:async()=>({status:'verified',policies:[health]})})
  const res=response()
  await respondValidated(req(history),res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(res.data.agent,'clara')
  assert.equal(res.data.humanHandoff,false)
  assert.match(res.data.reply,/confirma que este é o plano de Saúde/i)
  assert.match(res.data.reply,/Amil/i)
  assert.doesNotMatch(res.data.reply,/SAU-XYZ9876|não foi possível concluir a validação/i)
 })
})
test('not_found, unavailable e verification_failed nunca viram VERIFIED nem ausência de plano',async()=>{
 await configured(async()=>{
  for(const status of ['not_found','unavailable','verification_failed']){
   globalThis.fetch=async()=>({ok:true,json:async()=>({status})})
   const res=response()
   await respondValidated(req(history),res,pin)
   assert.equal(res.statusCode,200)
   assert.equal(res.data.humanHandoff,false)
   assert.equal(res.data.handoff,null)
   assert.match(res.data.reply,/Posso encaminhar.*Backoffice/i)
   assert.doesNotMatch(res.data.reply,/sua identidade foi confirmada|não localizei um plano/i)
   assert.match(res.data.reply,/Backoffice|conferência/i)
  }
 })
})
test('V4 confirma identidade mas SEM policies.read: não concluir ausência de Saúde',async()=>{
 await configured(async()=>{
  process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
  const calls=[]
  globalThis.fetch=async(_url,opts)=>{
   const input=JSON.parse(opts.body);calls.push(input)
   if(!input.v4)return {ok:true,json:async()=>({status:'not_found'})}
   return {ok:true,json:async()=>({
    status:'verified',verified_at:'2026-12-03T12:00:00Z',
    expires_at:'2099-12-01T00:00:00Z',field_scopes:['profile.basic'],
    verified_profile:{nome_tratamento:'Cliente Teste',relacao_com_contrato:'titular',tipo_pessoa:'pf'},
    policies:[health]
   })}
  }
  const res=response()
  await respondValidated({...req(history),verification_ref:'a'.repeat(48)},res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(calls.length,2)
  assert.equal(calls[1].v4,true)
  assert.equal(calls[1].purpose,'service')
  assert.equal(res.data.handoff,null)
  assert.equal(res.data.humanHandoff,false)
  assert.match(res.data.reply,/Posso encaminhar.*Backoffice/i)
  assert.match(res.data.reply,/identidade foi confirmada/i)
  assert.match(res.data.reply,/não liberou a lista de planos/i)
  assert.doesNotMatch(JSON.stringify(res.data),/Amil|SAU-XYZ9876/)
 })
})
test('Confirmação em V4 com policies.read vazia permite reportar ausência na CONSULTA',async()=>{
 await configured(async()=>{
  process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
  globalThis.fetch=async(_url,opts)=>{
   const input=JSON.parse(opts.body)
   if(!input.v4)return {ok:true,json:async()=>({status:'unavailable'})}
   return {ok:true,json:async()=>({
    status:'verified',verified_at:'2026-12-03T12:00:00Z',expires_at:'2099-12-01T00:00:00Z',
    field_scopes:['policies.read'],policies:[]
   })}
  }
  const res=response()
  await respondValidated({...req(history),verification_ref:'a'.repeat(48)},res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(res.data.handoff,null)
  assert.equal(res.data.humanHandoff,false)
  assert.match(res.data.reply,/Posso encaminhar.*Backoffice/i)
  assert.match(res.data.reply,/identidade foi confirmada/i)
  assert.match(res.data.reply,/não localizei um plano de Saúde/i)
 })
})
test('Seleção ainda exige confirmação explícita e nunca efetiva a exclusão',()=>{
 const first=verifiedMovementDecision({type:'exclusao',product:'Saúde',relation:'dependente'},[health],[inc('Preciso excluir minha filha')])
 assert.equal(first.humanHandoff,false)
 const selected=verifiedMovementDecision({type:'exclusao',product:'Saúde',relation:'dependente'},[health],[
  inc('Preciso excluir minha filha'),out(first.reply),inc('Sim')])
 assert.equal(selected.humanHandoff,true)
 assert.equal(selected.handoff.department,'backoffice')
 assert.match(selected.reply,/não foi realizada|ainda não foi realizada|não foi realizado|movimentação ainda não foi realizada/i)
})
