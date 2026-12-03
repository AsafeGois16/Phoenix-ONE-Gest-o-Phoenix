import test from 'node:test'
import assert from 'node:assert/strict'
import {respondValidated} from '../api/v1/conversations/respond.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const response=()=>({statusCode:200,setHeader(){},status(v){this.statusCode=v;return this},json(v){this.data=v;return v}})

test('Cliente não vê o nome interno Junior após aceitar encaminhamento de exclusão ao Backoffice',async()=>{
 const original=globalThis.fetch
 const history=[
  inc('Quero excluir minha filha do meu plano de saúde'),
  out('Para localizar o plano, pode informar o CPF do titular?'),
  inc('52998224725'),
  out('Pode informar a data de nascimento do titular no formato DD/MM/AAAA?'),
  inc('01/01/1990'),
  out('Identidade confirmada. Localizei este plano de Saúde:\n1. Saúde — Amil · apólice final 4321\n\nConfirma que este é o plano de Saúde em que deseja solicitar a exclusão?'),
  inc('Sim'),
  out('Posso encaminhar sua solicitação à equipe de Backoffice para continuar a análise?'),
  inc('Sim')
 ]
 const body={
  conversation_id:'77777777-7777-4777-8777-777777777946',
  protocolo:'20990101-9946',agent_hint:'clara',mode:'sugestao',
  contact:{kind:'cliente'},messages:history
 }
 const pin={mode:'clara_murilo',revision:12,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}}
 globalThis.fetch=async(_url,opts)=>{
  const input=JSON.parse(opts.body)
  assert.equal(input.action,'identity_context')
  return {ok:true,json:async()=>({status:'verified',policies:[
   {ramo:'Saúde',seguradora:'Amil',numero:'SAU-4321',linha:'Saúde'}
  ]})}
 }
 try{
  const res=response()
  await respondValidated(body,res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(res.data.agent,'clara')
  assert.equal(res.data.humanHandoff,true)
  assert.equal(res.data.handoff.department,'backoffice')
  assert.match(res.data.reply,/ao sistema de gestão o encaminhamento ao Backoffice/i)
  assert.doesNotMatch(res.data.reply,/Junior/i)
  assert.match(res.data.reply,/Nenhuma movimentação foi realizada pela IA/i)
 }finally{globalThis.fetch=original}
})
