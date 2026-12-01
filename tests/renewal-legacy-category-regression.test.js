import test from 'node:test'
import assert from 'node:assert/strict'
import {respondValidated} from '../api/v1/conversations/respond.js'
import {legacyVerifiedCategoryPresence} from '../server/universal-renewal-flow.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const pin={mode:'clara_murilo',revision:2,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}}
const response=()=>({statusCode:200,setHeader(){},status(v){this.statusCode=v;return this},json(v){this.data=v;return v}})
const messages=[
 inc('Gostaria de renovar meu Seguro Auto'),
 out('Olá! Sou a Clara, concierge de atendimento da Phoenix Insurance. Como posso te chamar?'),
 inc('Mariana Silva'),
 out('Para facilitar sua renovação de Seguro Auto e evitar perguntas repetidas, posso confirmar sua identidade e consultar se há um seguro da categoria cadastrado na Phoenix?'),
 inc('Sim'),
 out('Para consultar seu cadastro com segurança, pode informar o CPF ou CNPJ do titular?'),
 inc('52998224725'),
 out('Para confirmar sua identidade, pode informar a data de nascimento do titular no formato DD/MM/AAAA?'),
 inc('01/01/1990')
]
const body={conversation_id:'11111111-1111-4111-8111-111111111111',protocolo:'20990101-9895',
 agent_hint:'clara',contact:{kind:'cliente'},mode:'sugestao',messages}

test('Vínculo legado: status verified e Automóvel em vigor confirmam apenas categoria, sem detalhes',()=>{
 const data={status:'verified',policies:[
  {ramo:'Automóvel',seguradora:'Bradesco',numero:'PRIVADO-01',premio_total:1000,status:'em_vigor'},
  {ramo:'Vida - Individual',seguradora:'Allianz',status:'em_vigor'}
 ]}
 assert.deepEqual(legacyVerifiedCategoryPresence(data,'auto'),{
  found:true,product:'auto',count:1,insurer:null,expiry:null
 })
 assert.equal(legacyVerifiedCategoryPresence(data,'saude'),null)
 assert.deepEqual(legacyVerifiedCategoryPresence(data,'vida'),{
  found:true,product:'vida',count:1,insurer:null,expiry:null
 })
 assert.equal(legacyVerifiedCategoryPresence({status:'unavailable',policies:data.policies},'auto'),null)
 assert.equal(legacyVerifiedCategoryPresence({status:'verification_required',policies:data.policies},'auto'),null)
 assert.equal(legacyVerifiedCategoryPresence({status:'verified',policies:[]},'auto'),null)
 assert.equal(legacyVerifiedCategoryPresence({status:'verified',policies:[{ramo:'Moto',status:'em_vigor'}]},'auto'),null)
 assert.equal(legacyVerifiedCategoryPresence({status:'verified',policies:[{ramo:'Automóvel',status:'cancelado'}]},'auto'),null)
})

test('REGRESSÃO 01/12: renovação Auto usa a mesma carteira legado já verificada e não revela dados',async()=>{
 const keys=['PHX_UNIVERSAL_RENEWAL_LOOKUP','PHOENIX_ONE_V4_VERIFIED_CONTEXT',
  'VITE_SUPABASE_URL','PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN','PHX_MURILO_CLOSED_QUESTIONS']
 const before=keys.map(k=>process.env[k]),original=globalThis.fetch
 process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP='true'
 process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
 process.env.VITE_SUPABASE_URL='https://junior-test.invalid'
 process.env.PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN='fixture-only'
 delete process.env.PHX_MURILO_CLOSED_QUESTIONS
 const calls=[]
 globalThis.fetch=async(_url,opts)=>{
  const p=JSON.parse(opts.body);calls.push(p)
  if(p.action==='identity_context')return {ok:true,json:async()=>({
   status:'verified',policies:[{ramo:'Automóvel',seguradora:'Bradesco',
    numero:'SEGREDO-456',premio_total:2572.90,fim_vigencia:'2027-10-17',status:'em_vigor'}],
   installments:[{apolice:'SEGREDO-456',valor:345,vencimento:'2027-01-17'}]
  })}
  throw new Error('Unexpected external call '+p.action)
 }
 try{
  const res=response()
  await respondValidated(body,res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(res.data.agent,'clara')
  assert.equal(res.data.humanHandoff,false)
  assert.equal(calls.length,1)
  assert.equal(calls[0].action,'identity_context')
  assert.equal(calls[0].v4,undefined)
  assert.equal(calls[0].purpose,undefined)
  assert.equal(calls[0].proof.birth_date,'1990-01-01')
  assert.match(res.data.reply,/Confirmei que existe Seguro Auto no cadastro autorizado/)
  assert.match(res.data.reply,/ao Murilo/)
  assert.doesNotMatch(res.data.reply,/Bradesco|SEGREDO|2572|2027|345|apólice n/i)
 }finally{
  globalThis.fetch=original
  keys.forEach((k,i)=>before[i]===undefined?delete process.env[k]:process.env[k]=before[i])
 }
})
