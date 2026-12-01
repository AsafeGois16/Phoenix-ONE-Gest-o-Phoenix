import test from 'node:test'
import assert from 'node:assert/strict'
import {respondValidated} from '../api/v1/conversations/respond.js'
import {findInboundDocument,priorVerificationProof} from '../server/document-identity.js'
import {legacyVerifiedRenewalDetails,renewalRecheckAuthorized} from '../server/universal-renewal-flow.js'
import {clearVerifiedRenewal} from '../server/renewal-verified-presence-cache.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const response=()=>({statusCode:200,setHeader(){},status(x){this.statusCode=x;return this},json(x){this.data=x;return x}})
const pin={mode:'clara_murilo',revision:11,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:true}}
const activePolicy={ramo:'Automóvel',seguradora:'BRADESCO',numero:'0971.990.0244',
 fim_vigencia:'2027-10-17',premio_total:2572.90,status:'em_vigor'}
const base=[
 inc('Quero renovar meu Seguro Auto'),
 out('Olá! Sou a Clara, concierge de atendimento da Phoenix Insurance. Como posso te chamar?'),
 inc('Mariana Silva'),
 out('Para facilitar sua renovação de Seguro Auto e evitar perguntas repetidas, posso confirmar sua identidade e consultar se há um seguro da categoria cadastrado na Phoenix?'),
 inc('Sim'),
 out('Para consultar seu cadastro com segurança, pode informar o CPF ou CNPJ do titular?'),
 inc('52998224725'),
 out('Para confirmar sua identidade, pode informar a data de nascimento do titular no formato DD/MM/AAAA?'),
 inc('01/01/1990'),
 out('Confirmei que existe Seguro Auto no cadastro autorizado. Posso encaminhar sua renovação ao Murilo, nosso assistente comercial, para continuar o atendimento?'),
 inc('Sim'),
 out('Olá! Sou o Murilo, do time comercial da Phoenix Insurance. Qual é a marca, modelo e ano do veículo?'),
 inc('Hyundai HB20 2022'),
 out('O veículo está no nome de pessoa física (CPF) ou jurídica (CNPJ)?'),
 inc('CPF'),
 out('Pode me informar a placa do veículo? Se for zero-quilômetro sem placa, basta informar.'),
 inc('ABC1D23')
]
const request=messages=>({conversation_id:'11111111-1111-4111-8111-111111111111',
 protocolo:'20990101-9893',mode:'sugestao',agent_hint:'murilo',contact:{kind:'cliente'},messages})

const flags=['PHX_UNIVERSAL_RENEWAL_LOOKUP','PHOENIX_ONE_V4_VERIFIED_CONTEXT',
 'PHX_MURILO_CLOSED_QUESTIONS','VITE_SUPABASE_URL','PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN']
async function configured(fn){
 const saved=flags.map(k=>process.env[k]),fetchBefore=globalThis.fetch
 process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP='true'
 process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
 process.env.PHX_MURILO_CLOSED_QUESTIONS='true'
 process.env.VITE_SUPABASE_URL='https://junior-test.invalid'
 process.env.PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN='fixture-only'
 try{await fn()}
 finally{
  clearVerifiedRenewal({conversationId:request(base).conversation_id,protocolo:request(base).protocolo,product:'auto',document:findInboundDocument(base)})
  globalThis.fetch=fetchBefore
  flags.forEach((key,i)=>saved[i]===undefined?delete process.env[key]:process.env[key]=saved[i])
 }
}

test('Prova anterior da Clara é usada só para revalidação: mesmo CPF, protocolo e pergunta documental',()=>{
 const doc=findInboundDocument(base)
 assert.equal(doc.status,'valid')
 assert.deepEqual(priorVerificationProof(base,doc),{birth_date:'1990-01-01'})
 assert.equal(priorVerificationProof(base,{status:'valid',type:'cpf',number:'11144477735'}),null)
 assert.equal(priorVerificationProof([inc('52998224725'),inc('01/01/1990')],doc),null)
 const changed=[...base,inc('11144477735')]
 assert.equal(priorVerificationProof(changed,findInboundDocument(changed)),null)
})

test('Resumo legado somente único contrato ativo: preserva campos sem assumir outros seguros',()=>{
 const data={status:'verified',policies:[activePolicy]}
 const actual=legacyVerifiedRenewalDetails(data,'auto')
 assert.equal(actual.found,true)
 assert.equal(actual.insurer,'BRADESCO')
 assert.equal(actual.policyNumber,'0971.990.0244')
 assert.equal(actual.expiry,'2027-10-17')
 assert.equal(actual.count,1)
 assert.equal(legacyVerifiedRenewalDetails({status:'unavailable',policies:[activePolicy]},'auto'),null)
 assert.equal(legacyVerifiedRenewalDetails({status:'verified',policies:[{...activePolicy,status:'cancelado'}]},'auto'),null)
 assert.equal(legacyVerifiedRenewalDetails({status:'verified',policies:[{...activePolicy,ramo:'Moto'}]},'auto'),null)
 const more=legacyVerifiedRenewalDetails({status:'verified',policies:[activePolicy,{...activePolicy,numero:'999'}]},'auto')
 assert.equal(more.count,2)
 assert.equal(more.insurer,null)
 assert.equal(more.expiry,null)
 assert.equal(more.policyNumber,null)
})

test('01/12: Murilo revalida no Junior e não pergunta novamente Bradesco nem vencimento',async()=>{
 await configured(async()=>{
  const calls=[]
  globalThis.fetch=async(_url,options)=>{
   const x=JSON.parse(options.body)
   calls.push(x)
   assert.equal(x.action,'identity_context')
   return {ok:true,json:async()=>({status:'verified',policies:[activePolicy],installments:[]})}
  }
  const r=response()
  await respondValidated(request(base),r,pin)
  assert.equal(r.statusCode,200)
  assert.equal(r.data.agent,'murilo')
  assert.equal(r.data.humanHandoff,false)
  assert.equal(calls.length,1)
  assert.equal(calls[0].v4,undefined)
  assert.equal(calls[0].proof.birth_date,'1990-01-01')
  assert.match(r.data.reply,/classe de b[oô]nus atual/i)
  assert.doesNotMatch(r.data.reply,/qual é a seguradora|data de vencimento/i)
  assert.doesNotMatch(r.data.reply,/Bradesco|0971|2572|2027-10-17/)
 })
})

test('Sem retorno verified da gestão, Murilo não assume seguradora ou vigência',async()=>{
 await configured(async()=>{
  const calls=[]
  globalThis.fetch=async(_url,opts)=>{
   calls.push(JSON.parse(opts.body))
   return {ok:true,json:async()=>({status:'unavailable',policies:[activePolicy]})}
  }
  const r=response()
  await respondValidated(request(base),r,pin)
  assert.equal(r.statusCode,200)
  assert.equal(calls.length,1)
  assert.match(r.data.reply,/seguradora atual/i)
  assert.doesNotMatch(r.data.reply,/BRADESCO|0971|2027/)
 })
})

test('Clara consultou a carteira antes da renovação: revalidar quando cliente pede renovar Auto no mesmo protocolo',async()=>{
 await configured(async()=>{
  const messages=[
   inc('Bom dia, gostaria de consultar quais seguros tenho na Phoenix'),
   out('Para consultar sua carteira, pode informar CPF ou CNPJ do titular?'),
   inc('52998224725'),
   out('Para verificar sua identidade, pode informar sua data de nascimento no formato DD/MM/AAAA?'),
   inc('01/01/1990'),
   out('Conferi as informações autorizadas do seu cadastro.\n\nSeguros:\n1. Automóvel | Seguradora: BRADESCO | Vigência até: 17/10/2027'),
   inc('Gostaria de renovar meu Seguro Auto'),
   out('Olá! Sou o Murilo, do time comercial da Phoenix Insurance. Qual é a marca, modelo e ano do veículo?'),
   inc('Hyundai HB20 2022'),
   out('O veículo está no nome de pessoa física (CPF) ou jurídica (CNPJ)?'),
   inc('CPF'),
   out('Pode me informar a placa do veículo? Se for zero-quilômetro sem placa, basta informar.'),
   inc('ABC1D23')
  ]
  assert.equal(renewalRecheckAuthorized(messages)?.product,'auto')
  globalThis.fetch=async()=>({ok:true,json:async()=>({status:'verified',policies:[activePolicy]})})
  const r=response()
  await respondValidated(request(messages),r,pin)
  assert.equal(r.statusCode,200)
  assert.match(r.data.reply,/classe de b[oô]nus atual/i)
 })
})

test('Sem consentimento nem consulta anterior solicitada, nenhuma revalidação é permitida',()=>{
 const noConsent=[
  inc('Quero renovar meu Seguro Auto'),
  out('Para facilitar sua renovação, posso confirmar sua identidade e consultar se há um seguro da categoria cadastrado na Phoenix?'),
  inc('Não'),
  out('Sem problemas, posso encaminhar sua renovação ao Murilo?'),
  inc('Sim')
 ]
 assert.equal(renewalRecheckAuthorized(noConsent),null)
})

test('Número único confirmado: não exigir que cliente reenvie a apólice já identificada',async()=>{
 await configured(async()=>{
  const afterBonus=[...base,
   out('Qual é a classe de bônus atual?'),inc('Não sei informar')]
  globalThis.fetch=async()=>({ok:true,json:async()=>({status:'verified',policies:[activePolicy]})})
  const verified=response()
  await respondValidated(request(afterBonus),verified,pin)
  assert.equal(verified.statusCode,200)
  assert.match(verified.data.reply,/utilizado para fins particulares/i)
  assert.doesNotMatch(verified.data.reply,/encaminhar a apólice atual/i)
  // Simular um NOVO ciclo de verificação sem contexto recente já aprovado.
  clearVerifiedRenewal({conversationId:request(base).conversation_id,protocolo:request(base).protocolo,product:'auto',document:findInboundDocument(base)})
  // Sem número da apólice verificado, o documento ainda pode ser solicitado.
  globalThis.fetch=async()=>({ok:true,json:async()=>({status:'verified',policies:[{...activePolicy,numero:null}]})})
  const noNumber=response()
  await respondValidated(request(afterBonus),noNumber,pin)
  assert.match(noNumber.data.reply,/encaminhar a apólice atual/i)
 })
})

test('Nova categoria ou novo assunto nunca herda o aceite de consulta anterior',()=>{
 const different=[...base,inc('Agora quero renovar meu Seguro de Vida')]
 assert.equal(renewalRecheckAuthorized(different),null)
 const newTopic=[...base,inc('Quero falar de outro assunto'),inc('Quero renovar meu Seguro Auto')]
 assert.equal(renewalRecheckAuthorized(newTopic),null)
 const afterPortfolio=[
  inc('Quais seguros eu tenho na Phoenix?'),
  out('Conferi as informações autorizadas do seu cadastro. Seguros: Automóvel.'),
  inc('Quero falar de outro assunto'),
  inc('Quero renovar meu Seguro Vida')
 ]
 assert.equal(renewalRecheckAuthorized(afterPortfolio),null)
})
