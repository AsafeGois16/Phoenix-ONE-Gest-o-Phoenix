import test from 'node:test'
import assert from 'node:assert/strict'
import {STAFF_DIRECTORY,directStaffRequest,namedStaffRouting} from '../server/staff-department-routing.js'
import {confirmedOfferHandoff,routeConfirmedMuriloQuote} from '../server/consent-routing.js'
import {LEGACY_COMMERCIAL_ROUTES} from '../server/orchestration-operational.js'
import {respondValidated} from '../api/v1/conversations/respond.js'

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const msg=t=>[inc(t)]
const res=()=>({statusCode:200,setHeader(){},status(n){this.statusCode=n;return this},json(v){this.data=v;return v}})
const pin={mode:'clara_murilo',revision:31,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}}
const body=messages=>({conversation_id:'77777777-7777-4777-8777-777777777886',
 protocolo:'20990101-9986',mode:'sugestao',agent_hint:'clara',contact:{kind:'cliente'},messages})
const route=(text,financeEnabled=false)=>namedStaffRouting(msg(text),{financeEnabled})

test('Diretório inicial contém colaboradores e departamentos sem logins ou atribuição individual',()=>{
 const expectation=new Map([
  ['Amanda','backoffice'],['Kelly','beneficios'],['Carlos Moraes','patrimonio'],
  ['Carlos Eduardo','patrimonio'],['Gabriel','patrimonio'],['Fernando','financeiro']
 ])
 for(const [name,department] of expectation){
  const entry=STAFF_DIRECTORY.find(e=>e.name===name)
  assert.ok(entry,name)
  assert.ok(entry.departments.includes(department),name)
  assert.equal(entry.user_id,undefined)
 }
 assert.deepEqual(STAFF_DIRECTORY.find(e=>e.name==='Grazielle').departments,['beneficios','backoffice'])
 assert.equal(STAFF_DIRECTORY.some(e=>/junior/i.test(e.name)),false)
})
test('Pedido direto Amanda vai à FILA Backoffice e não promete atribuição nominal',()=>{
 for(const text of ['Quero falar com a Amanda','Gostaria de conversar com Amanda Arrelaro','Posso falar com a Amanda?']){
  const d=route(text)
  assert.equal(d.agent,'clara',text)
  assert.equal(d.humanHandoff,true,text)
  assert.equal(d.handoff.department,'backoffice',text)
  assert.match(d.handoff.summary,/Amanda/)
  assert.match(d.handoff.summary,/atribuição individual depende/)
  assert.match(d.reply,/disponibilidade da equipe/i)
  assert.doesNotMatch(d.reply,/transferi diretamente|ela vai te atender|já está com a Amanda/i)
 }
})
test('Kelly, Carlos, Carlos Eduardo e Gabriel seguem as filas correspondentes',()=>{
 const examples=[
  ['Quero falar com a Kelly','beneficios','Kelly'],
  ['Quero falar com o Carlos','patrimonio','Carlos'],
  ['Gostaria de falar com Carlos Eduardo','patrimonio','Carlos Eduardo'],
  ['Preciso falar com Gabriel Moraes','patrimonio','Gabriel']
 ]
 for(const [phrase,department,name] of examples){
  const d=route(phrase)
  assert.equal(d?.handoff?.department,department,phrase)
  assert.match(d?.handoff?.summary||'',new RegExp(name),phrase)
 }
})
test('Fernando só recebe proposta de transferência se Financeiro estiver integrado',()=>{
 const phrase='Quero falar com o Fernando do Financeiro'
 const unavailable=route(phrase,false)
 assert.equal(unavailable.humanHandoff,false)
 assert.equal(unavailable.handoff,null)
 assert.match(unavailable.reply,/não está disponível/)
 assert.match(unavailable.reply,/relacionamento@phoenixseg.com.br/)
 const available=route(phrase,true)
 assert.equal(available.humanHandoff,true)
 assert.equal(available.handoff.department,'financeiro')
})
test('Grazielle atende diferentes setores: perguntar assunto antes de atribuir',()=>{
 const history=msg('Quero falar com a Grazi')
 const first=namedStaffRouting(history)
 assert.equal(first.humanHandoff,false)
 assert.match(first.reply,/cotação comercial ou sobre implantação/)
 assert.equal(first.handoff,null)
 const commerciale=namedStaffRouting([...history,out(first.reply),inc('É para uma cotação de Saúde')])
 assert.equal(commerciale.humanHandoff,true)
 assert.equal(commerciale.handoff.department,'beneficios')
 const operational=namedStaffRouting([...history,out(first.reply),inc('Sobre inclusão de beneficiários')])
 assert.equal(operational.humanHandoff,true)
 assert.equal(operational.handoff.department,'backoffice')
 const ambiguous=namedStaffRouting([...history,out(first.reply),inc('Sim')])
 assert.equal(ambiguous.humanHandoff,false)
 assert.equal(ambiguous.handoff,null)
 assert.equal(route('Quero falar com Grazielle sobre uma exclusão').handoff.department,'backoffice')
})
test('Marketing não é fila contratada: pedido ao Asafe sobre Instagram não abre handoff falso',()=>{
 const marketing=route('Quero falar com o Asafe sobre o Instagram')
 assert.equal(marketing.humanHandoff,false)
 assert.equal(marketing.handoff,null)
 assert.match(marketing.reply,/fila específica de Marketing/)
 const sales=route('Quero falar com o Asafe para uma cotação de Saúde')
 assert.equal(sales.handoff.department,'beneficios')
 const first=route('Quero falar com o Asafe')
 assert.equal(first.humanHandoff,false)
 assert.match(first.reply,/cotação de seguros ou Marketing/)
 const followup=namedStaffRouting([inc('Quero falar com o Asafe'),out(first.reply),inc('É para uma cotação')])
 assert.equal(followup.handoff.department,'beneficios')
})
test('Não confundir nome mencionado, negativa ou nome de agente IA com pedido humano',()=>{
 for(const text of [
  'Meu nome é Amanda','Não quero falar com a Amanda','A Amanda me explicou a exclusão',
  'Sobre a Amanda, qual é o procedimento?','Quero falar com Murilo','Quero falar com Clara',
  'Quero falar com alguém','Quero falar com a Beatriz'
 ]){
  assert.equal(directStaffRequest(msg(text)),null,text)
  assert.equal(route(text),null,text)
 }
})
test('Não selecionar colaborador arbitrariamente quando o cliente cita dois nomes',()=>{
 const multi=route('Quero falar com Amanda e Grazielle')
 assert.equal(multi.humanHandoff,false)
 assert.equal(multi.handoff,null)
 assert.match(multi.reply,/mais de uma pessoa/)
 const other=route('Quero falar com o Carlos Eduardo ou Gabriel')
 assert.equal(other.humanHandoff,false)
})
test('Aceitar solicitações coloquiais de passagem pelo nome',()=>{
 assert.equal(route('Pode me transferir para a Amanda')?.handoff?.department,'backoffice')
 assert.equal(route('Me transfere para o Gabriel')?.handoff?.department,'patrimonio')
})
test('Moto segue patrimônio no mapeamento comercial (inclusive fallback legado)',()=>{
 assert.equal(LEGACY_COMMERCIAL_ROUTES.Moto.department,'patrimonio')
 const history=[inc('Quero cotar um Seguro Moto'),out('Posso encaminhar sua cotação a um consultor para confirmar o produto?'),inc('Sim')]
 const handoff=confirmedOfferHandoff(history,'murilo')
 assert.equal(handoff?.handoff?.department,'patrimonio')
 const old={agent:'murilo',reply:'Vou encaminhar à equipe de Benefícios.',
  humanHandoff:true,handoff:{department:'beneficios',reason:'Cotação',summary:'Cotação Moto'}}
 const correctly=routeConfirmedMuriloQuote(old,[inc('Quero cotar Seguro Moto'),out('Posso encaminhar sua cotação à equipe de Benefícios?'),inc('Sim')])
 assert.equal(correctly.handoff.department,'patrimonio')
 assert.equal(correctly.handoff.product,'moto')
})
test('API: falar com Amanda não obriga CPF ou consulta privada, nem cria nova cotação',async()=>{
 const messages=[inc('Oi'),out('Olá! Sou a Clara, concierge da Phoenix Insurance.'),inc('Quero falar com a Amanda')]
 const response=res()
 await respondValidated(body(messages),response,pin)
 assert.equal(response.statusCode,200)
 assert.equal(response.data.agent,'clara')
 assert.equal(response.data.humanHandoff,true)
 assert.equal(response.data.handoff.department,'backoffice')
 assert.match(response.data.handoff.summary,/Amanda/)
 assert.doesNotMatch(response.data.reply,/CPF|CNPJ|Junior/i)
 assert.equal(response.data.handoff.intent,undefined)
})
test('API: Amil exame + pedido por Amanda mantém preferência nominal e setor Backoffice',async()=>{
 const response=res()
 await respondValidated(body([inc('Tenho Amil e preciso falar com a Amanda sobre um exame')]),response,pin)
 assert.equal(response.statusCode,200)
 assert.equal(response.data.humanHandoff,true)
 assert.equal(response.data.handoff.department,'backoffice')
 assert.match(response.data.handoff.summary,/Amanda/)
})
test('API: somente Clara respeita a mesma solicitação direta',async()=>{
 const response=res()
 await respondValidated(body(msg('Quero falar com o Gabriel')),response,{...pin,mode:'clara_only'})
 assert.equal(response.statusCode,200)
 assert.equal(response.data.agent,'clara')
 assert.equal(response.data.handoff.department,'patrimonio')
 assert.equal(response.data.humanHandoff,true)
})

test('Segurança de Sinistros Auto tem prioridade sobre pedido nominal por Gabriel',async()=>{
 const response=res()
 await respondValidated(body([inc('Bati o carro, tenho feridos e quero falar com o Gabriel')]),response,pin)
 assert.equal(response.statusCode,200)
 assert.equal(response.data.agent,'clara')
 assert.equal(response.data.humanHandoff,false)
 assert.equal(response.data.handoff,null)
 assert.match(response.data.reply,/socorro|segurança|feridos|local seguro/i)
})
