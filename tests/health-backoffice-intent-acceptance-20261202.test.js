import test from 'node:test'
import assert from 'node:assert/strict'
import {existingBenefitsServiceProduct} from '../server/benefits-service-intent.js'
import {classifyProductIncident,productIncidentFirstDecision,productIncidentContext} from '../server/incident-product-routing.js'
import {confirmedOfferHandoff,isHumanHandoffConfirmed,enforceHumanHandoffConsent} from '../server/consent-routing.js'
import {routeBenefitsToBackoffice} from '../server/benefits-handoff-routing.js'
import {respondValidated} from '../api/v1/conversations/respond.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const plan='Possuo o Plano Amil S750 e estou tentando fazer um ultrassom'
const oldOffer='Entendi, você está com o Plano Amil S750 e teve dificuldades para realizar um ultrassom. Para verificar o que pode estar acontecendo, vou encaminhar sua questão para a equipe de Benefícios, que poderá analisar sua cobertura e orientá-lo(a). Posso fazer esse encaminhamento para você?'

test('REAL 02/12: plano Amil S750 + ultrassom é serviço Saúde (Backoffice), não cotação',()=>{
 assert.equal(existingBenefitsServiceProduct(plan),'saude_servico')
 assert.equal(classifyProductIncident(plan),'saude_servico')
 const first=productIncidentFirstDecision([inc(plan)])
 assert.ok(first)
 assert.equal(first.agent,'clara')
 assert.match(first.reply,/Backoffice/)
 assert.match(first.reply,/CPF ou CNPJ/)
 assert.doesNotMatch(first.reply,/comercial|Murilo|cotação|exame autorizado/i)
 const offered=routeBenefitsToBackoffice({agent:'clara',reply:oldOffer,humanHandoff:false,handoff:null},[inc(plan)])
 assert.match(offered.reply,/equipe de Backoffice/)
 assert.doesNotMatch(offered.reply,/equipe de Benefícios/)
})

test('REAL 02/12: primeira pergunta "Posso fazer esse encaminhamento?" aceita SIM, sem repetir autorização',()=>{
 for(const answer of ['Sim','Sim pode']){
  const messages=[inc(plan),out(oldOffer),inc(answer)]
  assert.equal(isHumanHandoffConfirmed(messages),true)
  const decision=confirmedOfferHandoff(messages,'clara')
  assert.ok(decision,answer)
  assert.equal(decision.humanHandoff,true)
  const routed=routeBenefitsToBackoffice(decision,messages)
  assert.equal(routed.handoff.department,'backoffice')
  assert.equal(routed.humanHandoff,true)
  assert.match(routed.reply,/equipe de Backoffice/)
  assert.doesNotMatch(routed.reply,/Posso encaminhar/)
  assert.deepEqual(enforceHumanHandoffConsent(routed,messages),routed)
 }
})

test('Aceite genérico sem departamento explicitamente oferecido NÃO autoriza encaminhamento',()=>{
 const messages=[inc('Tenho uma dúvida'),out('Posso fazer esse encaminhamento para você?'),inc('Sim')]
 assert.equal(isHumanHandoffConfirmed(messages),false)
 assert.equal(confirmedOfferHandoff(messages,'clara'),null)
 const incomplete=[inc(plan),out('Posso dar uma olhada no assunto para você?'),inc('Sim')]
 assert.equal(confirmedOfferHandoff(incomplete,'clara'),null)
})

test('Saúde operacional: exames, dificuldades, rede e autorização; não confundir com preço',()=>{
 const operational=[
  'Tenho o plano Amil S750 e preciso agendar uma ultrassonografia',
  'Minha mãe tem plano SulAmérica e não consegue autorização para ressonância',
  'Meu plano Unimed não localiza clínica para tomografia',
  'Sou beneficiário de Hapvida e estou tentando marcar uma consulta',
  'Meu plano Bradesco Saúde negou o exame de colonoscopia',
  'Possuo plano Amil e quero saber sobre reembolso de consulta'
 ]
 for(const text of operational){
  assert.equal(existingBenefitsServiceProduct(text),'saude_servico',text)
  assert.equal(classifyProductIncident(text),'saude_servico',text)
 }
 const quotes=[
  'Quero cotar plano de saúde Amil para 3 vidas com acesso a ultrassom',
  'Gostaria de contratar um novo plano Amil S750',
  'Preciso comparar planos Unimed e Amil com rede credenciada',
  'Quero um orçamento de plano de Saúde para minha empresa',
  'Qual o preço do plano Amil S750 com exames?'
 ]
 for(const text of quotes){
  assert.equal(existingBenefitsServiceProduct(text),null,text)
  assert.equal(classifyProductIncident(text),null,text)
  const commercial=routeBenefitsToBackoffice({agent:'clara',reply:'Posso encaminhar à equipe de Benefícios?',humanHandoff:false,handoff:null},[inc(text)])
  assert.match(commercial.reply,/equipe de Benefícios/,text)
 }
})

test('Odonto já contratado e Vida/sinistro: Backoffice; Auto sinistro fica em patrimônio',()=>{
 const odonto='Tenho Porto Odonto e não consigo marcar consulta no dentista'
 assert.equal(existingBenefitsServiceProduct(odonto),'odonto_servico')
 assert.equal(classifyProductIncident(odonto),'odonto_servico')
 assert.equal(productIncidentContext([inc(odonto)]).profile.department,'backoffice')
 const vida='Preciso acionar meu seguro de vida por falecimento'
 assert.equal(productIncidentContext([inc(vida)]).profile.department,'backoffice')
 const auto='Roubaram meu carro agora e quero acionar meu Seguro Auto'
 assert.equal(productIncidentContext([inc(auto)]).profile.department,'patrimonio')
 const vehicularOffer=routeBenefitsToBackoffice({agent:'clara',reply:'Posso encaminhar à equipe Auto/RE?',humanHandoff:false,handoff:null},[inc(auto)])
 assert.match(vehicularOffer.reply,/Auto\/RE/)
})

test('Financeiro e movimentações mantêm seu fluxo anterior',()=>{
 assert.equal(existingBenefitsServiceProduct('Segunda via do boleto do meu plano Amil S750'),null)
 assert.equal(existingBenefitsServiceProduct('Quero incluir minha esposa no plano Amil S750'),null)
 assert.equal(existingBenefitsServiceProduct('Quero excluir meu dependente do Odonto Porto'),null)
 const quote='Quero nova cotação de Seguro Auto, Volkswagen T-Cross 2025'
 assert.equal(existingBenefitsServiceProduct(quote),null)
})

test('API homologação: SIM ao primeiro convite da Clara encerra com handoff Backoffice',async()=>{
 const body={conversation_id:'77777777-7777-4777-8777-777777777797',
  protocolo:'20990101-9997',mode:'sugestao',agent_hint:'clara',contact:{kind:'cliente'},
  messages:[inc(plan),out(oldOffer),inc('Sim')]}
 const pin={mode:'clara_murilo',revision:23,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}}
 const response={statusCode:200,setHeader(){},status(v){this.statusCode=v;return this},json(v){this.data=v;return v}}
 const original=globalThis.fetch
 globalThis.fetch=async()=>{throw new Error('no external calls in direct handoff test')}
 try{
  await respondValidated(body,response,pin)
  assert.equal(response.statusCode,200)
  assert.equal(response.data.agent,'clara')
  assert.equal(response.data.humanHandoff,true)
  assert.equal(response.data.handoff.department,'backoffice')
  assert.match(response.data.reply,/Backoffice/)
  assert.doesNotMatch(response.data.reply,/posso encaminhar/i)
 }finally{globalThis.fetch=original}
})

test('Não transformar cotação comercial de Saúde, Odonto ou Vida em Backoffice após aceite SIM',()=>{
 const scenarios=[
  'Quero cotar um novo plano de Saúde para minha empresa',
  'Gostaria de uma cotação de plano Odonto para 4 pessoas',
  'Quero cotar Seguro de Vida para mim',
  'Qual o preço do plano de Saúde com exames?',
  'Preciso comparar planos de Saúde para minha família'
 ]
 for(const request of scenarios){
  const history=[inc(request),out('Posso encaminhar sua cotação à equipe de Benefícios?'),inc('Sim')]
  const payload={agent:'clara',reply:'Vou encaminhar sua cotação à equipe de Benefícios.',
   humanHandoff:true,handoff:{department:'beneficios',reason:'Nova cotação',summary:'Cotação comercial'}}
  const routed=routeBenefitsToBackoffice(payload,history)
  assert.equal(routed.handoff.department,'beneficios',request)
  assert.match(routed.reply,/Benefícios/,request)
 }
})
test('Um novo pedido operacional depois de cotação anterior mantém Backoffice',()=>{
 const history=[
  inc('Quero cotar plano de Saúde'),
  out('Você gostaria de continuar a cotação?'),
  inc('Agora preciso de ajuda: meu plano Amil S750 não autoriza um ultrassom'),
  out('Posso encaminhar à equipe de Benefícios?'),
  inc('Sim')
 ]
 const answer=routeBenefitsToBackoffice({agent:'clara',reply:'Vou encaminhar seu atendimento à equipe de Benefícios.',
  humanHandoff:true,handoff:{department:'beneficios',reason:'Atendimento',summary:'Dúvida sobre plano'}},history)
 assert.equal(answer.handoff.department,'backoffice')
 assert.match(answer.reply,/Backoffice/)
})
