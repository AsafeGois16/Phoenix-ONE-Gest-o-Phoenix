import test from 'node:test'
import assert from 'node:assert/strict'
import {respondValidated} from '../api/v1/conversations/respond.js'
import {policyChangeContext} from '../server/policy-change-intent.js'
import {classifyConversationIntent} from '../server/agent-routing.js'
const input=text=>({text,type:'text',author:'contact',direction:'inbound'})
const output=text=>({text,type:'text',author:'agent',direction:'outbound'})
const correction='Corrigir número do cartão de crédito para renovação da apólice seguro'
test('Correção durante renovação interrompe o SDR e exige identidade antes do aceite Auto/RE',async t=>{
 const saved={...process.env}
 t.after(()=>{process.env=saved})
 process.env.VITE_SUPABASE_URL='https://example.invalid'
 process.env.PHOENIX_ONE_INTERNAL_BRIDGE_TOKEN='test'
 process.env.PHX_MURILO_CLOSED_QUESTIONS='true'
 process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP='true'
 process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
 let failed=false
 t.mock.method(globalThis,'fetch',async(_,opts)=>{
  const req=JSON.parse(opts.body)
  assert.equal(req.action,'identity_context')
  return Response.json(failed?{status:'verification_failed'}:req.proof?.birth_date==='1990-01-01'?
    {status:'verified',policies:[]}:{status:'verification_required',verification:{method:'birth_date',attempts_left:2}})
 })
 const messages=[]
 async function turn(text){
  messages.push(input(text))
  const r=await respondValidated({messages,mode:'sugestao',agent_hint:'murilo',contact:{kind:'cliente'},
   conversation_id:'11111111-1111-4111-8111-111111111111',protocolo:'20261228-0001'},
   {setHeader(){},status(){return this},json(x){return x}},{intro:{clara_apresentada:true}})
  assert.equal(r.agent,'clara')
  messages.push(output(r.reply))
  return r
 }
 assert.equal(classifyConversationIntent(correction),'service')
 assert.match((await turn(correction)).reply,/CPF ou CNPJ/)
 assert.match((await turn('Já foi preenchida, mas cartão está número incorreto')).reply,/CPF/)
 assert.match((await turn('52998224725')).reply,/nascimento/)
 assert.match((await turn('01/01/1990')).reply,/qual seguro/)
 const offer=await turn('Automóvel')
 assert.equal(offer.humanHandoff,false)
 assert.match(offer.reply,/Auto/)
 const ok=await turn('sim')
 assert.equal(ok.handoff?.department,'patrimonio',JSON.stringify(ok))
 assert.match(ok.handoff.summary,/Automóvel/)
 assert.doesNotMatch(JSON.stringify(ok),/52998224725|1990|cotação|nova_cotacao/)
 messages.splice(-2)
 failed=true
 assert.equal((await turn('sim')).humanHandoff,false)
})
test('Alterações de outros ramos e preservação de novas cotações, benefícios e sinistros',()=>{
 for(const product of ['moto','frota','residencial','empresarial','condomínio','fiança','viagem','bike','equipamentos','RC','cyber','garantia','crédito']){
  assert.ok(policyChangeContext([input('Alterar endereço da apólice do seguro '+product)])?.product,product)
 }
 for(const text of ['Quero renovar meu seguro auto','alterar cartão do plano de saúde','quero cotar seguro de carro','abrir sinistro auto']){
  assert.equal(policyChangeContext([input(text)]),null,text)
 }
 assert.equal(policyChangeContext([input(correction),input('quero cotar seguro residencial')]),null)
 assert.equal(policyChangeContext([input(correction)]).product,null)
})
test('Respostas ao Murilo mantêm a alteração até a mudança de assunto',()=>{
 const history=[input('Seguro automóvel'),input(correction),
  output('Qual tipo de seguro você deseja cotar?'),
  input('Já foi cotada já passei os dados mo tia 21/12, quero corrigir número cartão crédito.'),
  input('No dia 21/12')]
 assert.deepEqual(policyChangeContext(history),{product:'Automóvel',card:true})
 assert.equal(policyChangeContext([...history,input('preciso de segunda via do boleto')]),null)
 assert.equal(policyChangeContext([...history,input('agora quero renovar seguro de vida')]),null)
 assert.equal(policyChangeContext([input('Quero atualizar dados da apólice da frota de veículos')])?.product,'Frota')
})
test('Mudança de assunto encerra Auto/RE inclusive nas respostas curtas seguintes',()=>{
 for(const text of ['Preciso do boleto','Pode reenviar os boletos?','2ª via da fatura','Qual o valor da parcela?',
  'Corrigir o vencimento do boleto da apólice','Quero falar com o financeiro','Quero excluir meu filho',
  'Quero incluir minha esposa','Preciso de uma exclusão','Quero fazer uma movimentação',
  'Como está o andamento da minha inclusão?','Atualizar dados dos beneficiários da apólice']){
   const history=[input('Seguro auto'),input(correction),input(text)]
   assert.equal(policyChangeContext(history),null,text)
   assert.equal(policyChangeContext([...history,output('Pode confirmar?'),input('sim')]),null,text)
   assert.equal(policyChangeContext([...history,input('52998224725')]),null,text)
 }
 assert.ok(policyChangeContext([input('Alterar forma de pagamento do seguro auto')]))
})
test('Clara preserva o destino de boletos e a triagem de inclusão e exclusão após correção',async t=>{
 const saved={...process.env}
 t.after(()=>{process.env=saved})
 process.env.PHOENIX_ONE_JUNIOR_FINANCEIRO_ENABLED='true'
 const run=async messages=>respondValidated({messages,mode:'sugestao',agent_hint:'murilo',contact:{kind:'cliente'},
   conversation_id:'11111111-1111-4111-8111-111111111111',protocolo:'20261228-0001'},
   {setHeader(){},status(){return this},json(x){return x}},{intro:{clara_apresentada:true}})
 const history=[input('Seguro auto'),input(correction),output('Pode informar o CPF ou CNPJ do titular do seguro?')]
 const bill=[...history,input('Pode reenviar o boleto?')]
 const offer=await run(bill)
 const accepted=await run([...bill,output(offer.reply),input('sim')])
 assert.equal(accepted.handoff?.department,'financeiro')
 for(const text of ['Pode reenviar o boleto?', 'Quero excluir meu filho','Quero incluir minha esposa']){
  const baseline=await run([input(text)])
  const actual=await run([...history,input(text)])
  assert.equal(actual.agent,'clara')
  assert.match(actual.reply,/financeiro|plano|titular|beneficiário|saúde|odonto/i)
  assert.equal(actual.reply,baseline.reply,text)
  assert.equal(actual.handoff?.department,baseline.handoff?.department)
 }
})
