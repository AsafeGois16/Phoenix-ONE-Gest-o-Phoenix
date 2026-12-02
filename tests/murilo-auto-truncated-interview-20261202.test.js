import test from 'node:test'
import assert from 'node:assert/strict'
import {detectSdrQuoteProduct,nextMuriloSdrDecision} from '../server/murilo-sdr-flow.js'
import {respondValidated} from '../api/v1/conversations/respond.js'
const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const truncated=[
 out('Olá! Sou o Murilo, do time comercial da Phoenix Insurance. Qual é a marca, modelo e ano do veículo?'),
 inc('Volkswagen T-Cross 2025'),
 out('O veículo está no nome de pessoa física (CPF) ou jurídica (CNPJ)?'),
 inc('CPF'),
 out('Pode me informar a placa do veículo? Se for zero-quilômetro sem placa, basta informar.'),
 inc('ABC2G13'),
 out('Qual é a classe de bônus atual?'),
 inc('Não sei informar'),
 out('O veículo é utilizado para fins particulares, comerciais ou transporte por aplicativo?'),
 inc('Fins particulares')
]
test('REGRESSÃO print 09h14: continua Seguro Auto sem pedido inicial na janela',()=>{
 assert.equal(detectSdrQuoteProduct(truncated),'auto')
 const d=nextMuriloSdrDecision(truncated)
 assert.equal(d.agent,'murilo')
 assert.equal(d.humanHandoff,false)
 assert.doesNotMatch(d.reply,/qual tipo de seguro/i)
 assert.match(d.reply,/custo-benefício|proteção mais completa|seguradora atual|data de vencimento|apólice atual|posso encaminhar/i)
})
test('Após o Murilo já perguntar seguradora e vencimento, concluir Auto em vez de perguntar produto',()=>{
 const withData=[...truncated,
  out('Qual é a seguradora atual?'),inc('Bradesco'),
  out('Qual é a data de vencimento da apólice?'),inc('12/12/2026')]
 assert.equal(detectSdrQuoteProduct(withData),'auto')
 const d=nextMuriloSdrDecision(withData)
 assert.doesNotMatch(d.reply,/qual tipo de seguro/i)
})
test('Uma pergunta isolada não basta para inferir produto; mudança de assunto limpa contexto',()=>{
 const isolated=[out('Pode me informar a placa do veículo?'),inc('ABC2G13')]
 assert.equal(detectSdrQuoteProduct(isolated),null)
 assert.match(nextMuriloSdrDecision(isolated).reply,/qual tipo de seguro/i)
 const different=[...truncated,inc('Quero falar de outro assunto'),inc('Gostaria de saber o preço')]
 assert.equal(detectSdrQuoteProduct(different),null)
 assert.match(nextMuriloSdrDecision(different).reply,/qual tipo de seguro/i)
 const vida=[...truncated,inc('Agora quero contratar Seguro de Vida')]
 assert.equal(detectSdrQuoteProduct(vida),'vida')
 assert.doesNotMatch(nextMuriloSdrDecision(vida).reply,/qual tipo de seguro/i)
})
test('Não deduzir produto ou conteúdo de anexo sem contexto autorizado',()=>{
 const attachment=[...truncated,
  out('Pode me encaminhar a apólice atual, por favor?'),
  inc('')]
 attachment[attachment.length-1].media_received=true
 attachment[attachment.length-1].media_kind='image'
 assert.equal(detectSdrQuoteProduct(attachment),null)
 const d=nextMuriloSdrDecision(attachment)
 assert.match(d.reply,/Recebi o anexo/)
 assert.doesNotMatch(d.reply,/analisei a apólice|confirmei a seguradora/i)
})
test('API oficial responde como Murilo e não reinicia produto após fins particulares',async()=>{
 const old=process.env.PHX_MURILO_CLOSED_QUESTIONS,originalFetch=globalThis.fetch
 process.env.PHX_MURILO_CLOSED_QUESTIONS='true'
 globalThis.fetch=async()=>{throw new Error('no external call expected')}
 const body={conversation_id:'77777777-7777-4777-8777-777777777799',
  protocolo:'20990101-9982',mode:'sugestao',agent_hint:'murilo',
  contact:{kind:'cliente'},messages:truncated}
 const res={statusCode:200,setHeader(){},status(x){this.statusCode=x;return this},json(v){this.data=v;return v}}
 try{
  await respondValidated(body,res,{mode:'clara_murilo',revision:17,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:true}})
  assert.equal(res.statusCode,200)
  assert.equal(res.data.agent,'murilo')
  assert.equal(res.data.humanHandoff,false)
  assert.doesNotMatch(res.data.reply,/qual tipo de seguro/i)
 }finally{
  globalThis.fetch=originalFetch
  if(old===undefined)delete process.env.PHX_MURILO_CLOSED_QUESTIONS
  else process.env.PHX_MURILO_CLOSED_QUESTIONS=old
 }
})
