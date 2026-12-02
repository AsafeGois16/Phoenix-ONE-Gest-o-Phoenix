import test from 'node:test'
import assert from 'node:assert/strict'
import {confirmedMuriloAgentSwitch,confirmedOfferHandoff} from '../server/consent-routing.js'
import {detectSdrQuoteProduct} from '../server/murilo-sdr-flow.js'
import {selectConversationAgent} from '../server/agent-routing.js'
import {respondValidated} from '../api/v1/conversations/respond.js'

const inb=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const quote='Ela não tem convênio estou atrás de um para ela'
const invite='Entendi, você gostaria de uma cotação para um convênio de pessoa física para sua esposa. Posso passar seu contato para o Murilo, nosso consultor comercial, que poderá ajudar com a cotação?'
const history=[
 inb('Oi'),
 out('Olá! Sou a Clara, concierge de atendimento da Phoenix Insurance. Como posso te chamar?'),
 inb('Ana Teste'),
 out('Como posso ajudar?'),
 inb(quote),out(invite),inb('Sim')
]
const body=messages=>({
 conversation_id:'77777777-7777-4777-8777-777777777812',
 protocolo:'20990101-9812',mode:'sugestao',
 agent_hint:'clara',contact:{kind:'lead'},messages
})
const pin={mode:'clara_murilo',revision:12,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}}
const response=()=>({statusCode:200,setHeader(){},status(v){this.statusCode=v;return this},json(v){this.data=v;return v}})

test('REGRESSÃO PRINT 02/12 às 14h58: SIM ao Murilo troca agente sem humanHandoff nem lead por transferência',()=>{
 assert.equal(detectSdrQuoteProduct(history),'saude')
 assert.equal(selectConversationAgent(body(history)),'clara')
 const result=confirmedMuriloAgentSwitch(history)
 assert.ok(result)
 assert.equal(result.agent,'murilo')
 assert.equal(result.humanHandoff,false)
 assert.equal(result.handoff,null)
 assert.match(result.reply,/plano seria|pessoas|vidas/i)
 assert.equal(confirmedOfferHandoff(history,'clara'),null)
})
test('API: aceite da oferta real faz Murilo apresentar-se, sem encaminhar Clara para Comercial',async()=>{
 const originalFetch=globalThis.fetch
 globalThis.fetch=async()=>{throw new Error('No external lookup or model calls expected')}
 try{
  const res=response()
  await respondValidated(body(history),res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(res.data.agent,'murilo')
  assert.equal(res.data.humanHandoff,false)
  assert.equal(res.data.handoff,null)
  assert.match(res.data.reply,/Sou o Murilo/i)
  assert.match(res.data.reply,/plano|vidas|pessoas/i)
  assert.doesNotMatch(res.data.reply,/Vou encaminhar seu interesse|Solicitar seu encaminhamento/i)
 }finally{globalThis.fetch=originalFetch}
})
test('Depois da troca, Murilo continua em Saúde com uma resposta curta, sem novo aceite',()=>{
 const messages=[...history,
  out('Olá! Sou o Murilo, do time comercial da Phoenix Insurance. O plano seria somente para você ou para mais vidas?'),
  inb('Somente minha esposa')]
 assert.equal(detectSdrQuoteProduct(messages),'saude')
 assert.equal(confirmedMuriloAgentSwitch(messages),null)
})
test('SIM para humano em Benefícios, Backoffice ou Auto/RE NÃO vira Murilo',()=>{
 const offers=[
  ['Posso encaminhar você à equipe de Benefícios para continuar a cotação?','beneficios'],
  ['Posso encaminhar você à equipe de Backoffice para verificar o exame?','backoffice'],
  ['Posso encaminhar seu atendimento à equipe Auto/RE?','patrimonio']
 ]
 for(const [offer,department] of offers){
  const messages=[inb('Preciso de atendimento'),out(offer),inb('Sim')]
  assert.equal(confirmedMuriloAgentSwitch(messages),null,offer)
  assert.equal(confirmedOfferHandoff(messages,'clara')?.handoff?.department,department,offer)
 }
})
test('SIM genérico ou recusa não autorizam troca; exige oferta imediatamente anterior',()=>{
 assert.equal(confirmedMuriloAgentSwitch([inb('Sim')]),null)
 assert.equal(confirmedMuriloAgentSwitch([out('Sou o Murilo, do comercial. Qual sua cidade?'),inb('Sim')]),null)
 assert.equal(confirmedMuriloAgentSwitch([...history.slice(0,-1),inb('Não')]),null)
 assert.equal(confirmedMuriloAgentSwitch([out(invite),inb('Outro assunto'),inb('Sim')]),null)
})
test('Convênio odontológico ou pet não é classificado como Saúde',()=>{
 assert.equal(detectSdrQuoteProduct([inb('Quero cotar um convênio odontológico')]),'odonto')
 assert.equal(detectSdrQuoteProduct([inb('Quero cotar Seguro Pet')]),'pet')
 assert.equal(detectSdrQuoteProduct([inb('Estou procurando um convênio médico para minha esposa')]),'saude')
 assert.equal(detectSdrQuoteProduct([inb('Ela não tem convênio, estou procurando um para ela')]),'saude')
})
test('Modo Somente Clara não aciona transferência para Murilo pela autorização',async()=>{
 const res=response()
 await respondValidated(body(history),res,{mode:'clara_only',revision:12,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}})
 assert.notEqual(res.data?.agent,'murilo')
})
