import test from 'node:test'
import assert from 'node:assert/strict'
import {respondValidated} from '../api/v1/conversations/respond.js'
import {rememberVerifiedRenewal,recentlyVerifiedRenewal,clearVerifiedRenewal} from '../server/renewal-verified-presence-cache.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const res=()=>({statusCode:200,setHeader(){},status(v){this.statusCode=v;return this},json(v){this.data=v;return v}})
const doc={status:'valid',type:'cpf',number:'52998224725'}
const scope={conversationId:'11111111-1111-4111-8111-111111111111',protocolo:'20990101-9893',product:'auto',document:doc}
const summary={found:true,product:'auto',count:1,insurer:'BRADESCO',expiry:'2027-10-17',policyNumber:'0971.990.0244'}
test('Memória efêmera: guarda só campos confirmados, vinculada a protocolo e documento, expira',()=>{
 assert.equal(rememberVerifiedRenewal(scope,summary,1000),true)
 const result=recentlyVerifiedRenewal(scope,2000)
 assert.deepEqual(result,{found:true,product:'auto',count:1,insurer:'confirmed',expiry:'confirmed',policyNumber:'confirmed'})
 assert.doesNotMatch(JSON.stringify(result),/BRADESCO|0971|2027-10-17|52998224725/)
 assert.equal(recentlyVerifiedRenewal({...scope,protocolo:'outro-protocolo'},2000),null)
 assert.equal(recentlyVerifiedRenewal({...scope,document:{...doc,number:'11144477735'}},2000),null)
 assert.equal(recentlyVerifiedRenewal({...scope,product:'vida'},2000),null)
 assert.equal(recentlyVerifiedRenewal({...scope,document:{status:'missing'}},2000),null)
 assert.equal(recentlyVerifiedRenewal(scope,1000+12*60*1000),null)
})
test('Não memorizar consulta inconclusiva, múltiplas apólices nem ausência de dados',()=>{
 const key={...scope,protocolo:'20990101-9894'}
 assert.equal(rememberVerifiedRenewal(key,{...summary,count:2},1000),false)
 assert.equal(rememberVerifiedRenewal(key,{...summary,found:false},1000),false)
 assert.equal(rememberVerifiedRenewal(key,{...summary,insurer:null,expiry:null,policyNumber:null},1000),false)
 assert.equal(recentlyVerifiedRenewal(key,2000),null)
})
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
 inc('Volkswagen T-Cross 2025'),
 out('O veículo está no nome de pessoa física (CPF) ou jurídica (CNPJ)?'),
 inc('CPF'),
 out('Pode me informar a placa do veículo? Se for zero-quilômetro sem placa, basta informar.'),
 inc('ABC1D23')
]
const body=messages=>({conversation_id:'77777777-7777-4777-8777-777777777777',protocolo:'20990101-9977',mode:'sugestao',agent_hint:'murilo',contact:{kind:'cliente'},messages})
const pin={mode:'clara_murilo',revision:11,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:true}}
test('REGRESSÃO print 10h55: após validação positiva Murilo não volta à seguradora mesmo se Bridge ficar indisponível',async()=>{
 const vars=['PHX_UNIVERSAL_RENEWAL_LOOKUP','PHOENIX_ONE_V4_VERIFIED_CONTEXT','PHX_MURILO_CLOSED_QUESTIONS',
  'VITE_SUPABASE_URL','PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN']
 const old=vars.map(k=>process.env[k]),previousFetch=globalThis.fetch
 process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP='true'
 process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
 process.env.PHX_MURILO_CLOSED_QUESTIONS='true'
 process.env.VITE_SUPABASE_URL='https://junior-test.invalid'
 process.env.PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN='fixture-only'
 try{
  const calls=[]
  globalThis.fetch=async(_url,opts)=>{
   const x=JSON.parse(opts.body)
   calls.push(x)
   assert.equal(x.action,'identity_context')
   return {ok:true,json:async()=>({status:'verified',policies:[{
    ramo:'Automóvel',seguradora:'BRADESCO',numero:'0971.990.0244',fim_vigencia:'2027-10-17',status:'em_vigor'
   }]})}
  }
  const first=res()
  await respondValidated(body(base),first,pin)
  assert.equal(first.statusCode,200)
  assert.equal(first.data.agent,'murilo')
  assert.match(first.data.reply,/classe de b[oô]nus/i)
  assert.equal(calls.length,1)
  const second=res()
  globalThis.fetch=async()=>{throw new Error('Bridge indisponível — cache deve evitar nova chamada')}
  const next=[...base,out(first.data.reply),inc('Não sei informar')]
  await respondValidated(body(next),second,pin)
  assert.equal(second.statusCode,200)
  assert.equal(second.data.agent,'murilo')
  assert.match(second.data.reply,/utilizado para fins particulares/i)
  assert.doesNotMatch(second.data.reply,/seguradora atual|data de vencimento|encaminhar a apólice/i)
  const third=res()
  await respondValidated(body([...next,out(second.data.reply),inc('Uso particular')]),third,pin)
  assert.equal(third.statusCode,200)
  assert.doesNotMatch(third.data.reply,/qual é a seguradora atual|data de vencimento da apólice/i)
 }finally{
  clearVerifiedRenewal({...scope,conversationId:'77777777-7777-4777-8777-777777777777',protocolo:'20990101-9977'})
  globalThis.fetch=previousFetch
  vars.forEach((key,i)=>old[i]===undefined?delete process.env[key]:process.env[key]=old[i])
 }
})
