import test from 'node:test'
import assert from 'node:assert/strict'
import {respondValidated} from '../api/v1/conversations/respond.js'
import {isMuriloAfterPortfolioSwitch} from '../server/conversation-policy.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const introMemory={mode:'clara_murilo',revision:11,intro:{
 blocked:false,clara_apresentada:true,murilo_apresentado:true
}}
const res=()=>({statusCode:200,setHeader(){},status(x){this.statusCode=x;return this},json(x){this.data=x;return x}})
const payload=messages=>({
 conversation_id:'11111111-1111-4111-8111-111111111111',
 protocolo:'20990101-9891',mode:'sugestao',
 contact:{kind:'cliente'},agent_hint:'clara',messages
})
const overview=out('Conferi as informações autorizadas do seu cadastro.\n\nSeguros:\n1. Automóvel | Seguradora: BRADESCO | Situação: Em vigor')
const firstMessages=[inc('Olá, quero consultar meus seguros'),overview,inc('Gostaria de renovar meu seguro auto')]
test('REGRESSÃO 01/12: novo momento comercial após carteira obriga apresentação mesmo com flag antiga Murilo=true',async()=>{
 const oldFlag=process.env.PHX_MURILO_CLOSED_QUESTIONS
 const oldV4=process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP
 const oldVerified=process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT
 const originalFetch=globalThis.fetch
 process.env.PHX_MURILO_CLOSED_QUESTIONS='true'
 process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP='true'
 process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
 globalThis.fetch=async()=>{throw new Error('no external lookup expected for greeting')}
 try{
  assert.equal(isMuriloAfterPortfolioSwitch(firstMessages),true)
  const first=res()
  await respondValidated(payload(firstMessages),first,introMemory)
  assert.equal(first.statusCode,200)
  assert.equal(first.data.agent,'murilo')
  assert.equal(first.data.humanHandoff,false)
  assert.match(first.data.reply,/Olá! Sou o Murilo, do time comercial da Phoenix Insurance/i)
  assert.match(first.data.reply,/marca, modelo e ano/i)
  const nextMessages=[...firstMessages,out(first.data.reply),inc('Volkswagen T-Cross 2025')]
  assert.equal(isMuriloAfterPortfolioSwitch(nextMessages),false)
  const next=res()
  await respondValidated({...payload(nextMessages),agent_hint:'murilo'},next,introMemory)
  assert.equal(next.statusCode,200)
  assert.equal(next.data.agent,'murilo')
  assert.doesNotMatch(next.data.reply,/Sou o Murilo/i)
 }finally{
  globalThis.fetch=originalFetch
  if(oldFlag===undefined)delete process.env.PHX_MURILO_CLOSED_QUESTIONS
  else process.env.PHX_MURILO_CLOSED_QUESTIONS=oldFlag
  if(oldV4===undefined)delete process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP
  else process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP=oldV4
  if(oldVerified===undefined)delete process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT
  else process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT=oldVerified
 }
})
test('Apresentação nova só após resumo da Clara e solicitação comercial explícita',()=>{
 assert.equal(isMuriloAfterPortfolioSwitch([inc('Oi'),overview,inc('Pode listar todas as parcelas?')]),false)
 assert.equal(isMuriloAfterPortfolioSwitch([inc('Oi'),out('Qual é a marca, modelo e ano do veículo?'),inc('Quero renovar')]),false)
 assert.equal(isMuriloAfterPortfolioSwitch([inc('Oi'),overview,inc('Gostaria de renovar meu seguro auto')]),true)
 assert.equal(isMuriloAfterPortfolioSwitch([inc('Oi'),overview,inc('Quero contratar um seguro de vida')]),true)
})
