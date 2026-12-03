import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {respondValidated} from '../api/v1/conversations/respond.js'
import {customerFacingManagementText} from '../server/customer-facing-terminology.js'

const privateName=/j[uú]nior/iu
const cases=[
 ['Vou solicitar ao Junior o encaminhamento ao Backoffice.','Vou solicitar ao sistema de gestão o encaminhamento ao Backoffice.'],
 ['O Junior poderá solicitar uma confirmação adicional.','O sistema de gestão poderá solicitar uma confirmação adicional.'],
 ['O Júnior poderá pedir confirmação.','O sistema de gestão poderá pedir confirmação.'],
 ['O sistema do Junior confirmou a identidade.','O sistema de gestão confirmou a identidade.'],
 ['Conferi na gestão do Júnior e não encontrei o plano.','Conferi no sistema de gestão e não encontrei o plano.'],
 ['Sistema de Gestão Phoenix (Junior) respondeu corretamente.','Sistema de Gestão Phoenix respondeu corretamente.'],
 ['Encaminhado pelo JUNIOR ao departamento correto.','Encaminhado pelo sistema de gestão ao departamento correto.'],
 ['Não foi possível localizar o seguro no Junior.','Não foi possível localizar o seguro no sistema de gestão.']
]

test('Regra global: Clara e Murilo nunca exibem nome interno do integrador, independentemente da variação',()=>{
 for(const [input,expected] of cases){
  assert.equal(customerFacingManagementText(input),expected)
  assert.doesNotMatch(customerFacingManagementText(input),privateName)
 }
 assert.equal(customerFacingManagementText(''), '')
 assert.equal(customerFacingManagementText(null),null)
})
test('Transforma somente termo interno, preservando nome de agentes, finalidade e campos verificados',()=>{
 const original='Clara verificou identidade, seguro Auto e vigência no sistema do Junior. Murilo encaminhará a cotação para Auto/RE.'
 const edited=customerFacingManagementText(original)
 assert.match(edited,/Clara verificou identidade, seguro Auto e vigência no sistema de gestão/)
 assert.match(edited,/Murilo encaminhará a cotação para Auto\/RE/)
 assert.doesNotMatch(edited,privateName)
})

const inc=text=>({direction:'inbound',author:'contact',type:'texto',text})
const out=text=>({direction:'outbound',author:'agent',type:'texto',text})
const reply=()=>({statusCode:200,setHeader(){},status(v){this.statusCode=v;return this},json(v){this.data=v;return v}})
const pin={mode:'clara_murilo',revision:8,intro:{blocked:false,clara_apresentada:true,murilo_apresentado:false}}

test('API oficial: confirmação de renovação não expõe nome interno nem altera necessidade de CPF',async()=>{
 const keys=['PHX_UNIVERSAL_RENEWAL_LOOKUP','PHOENIX_ONE_V4_VERIFIED_CONTEXT']
 const previous=keys.map(k=>process.env[k])
 const fetchBefore=globalThis.fetch
 process.env.PHX_UNIVERSAL_RENEWAL_LOOKUP='true'
 process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT='true'
 globalThis.fetch=async()=>{throw Error('Consulta externa não autorizada antes de receber o documento')}
 try{
  const messages=[
   inc('Quero renovar meu seguro de vida.'),
   out('Olá! Sou a Clara, concierge da Phoenix Insurance. Como posso te chamar?'),
   inc('Mariana Silva')
  ]
  const body={conversation_id:'11111111-1111-4111-8111-111111111999',
   protocolo:'20990101-9998',mode:'sugestao',agent_hint:'murilo',
   contact:{kind:'lead'},messages}
  const first=reply()
  await respondValidated(body,first,pin)
  assert.equal(first.statusCode,200)
  assert.match(first.data.reply,/posso confirmar sua identidade e consultar/i)
  const res=reply()
  await respondValidated({...body,messages:[...messages,out(first.data.reply),inc('Sim')]},res,pin)
  assert.equal(res.statusCode,200)
  assert.equal(res.data.agent,'clara')
  assert.equal(res.data.humanHandoff,false)
  assert.equal(res.data.handoff,null)
  assert.match(res.data.reply,/CPF ou CNPJ/i)
  assert.match(res.data.reply,/sistema de gestão/i)
  assert.doesNotMatch(res.data.reply,privateName)
 }finally{
  globalThis.fetch=fetchBefore
  keys.forEach((key,i)=>previous[i]===undefined?delete process.env[key]:process.env[key]=previous[i])
 }
})

test('Camadas de saída oficial e do laboratório obrigatoriamente usam o mesmo filtro',()=>{
 const production=readFileSync(new URL('../api/v1/conversations/respond.js',import.meta.url),'utf8')
 const laboratory=readFileSync(new URL('../api/phoenix-answer.js',import.meta.url),'utf8')
 assert.match(production,/reply=customerFacingManagementText\(reply\)/)
 assert.match(production,/reason:customerFacingManagementText\(payload\.handoff\.reason\)/)
 assert.match(production,/summary:customerFacingManagementText\(payload\.handoff\.summary\)/)
 assert.match(laboratory,/answer:customerFacingManagementText\(protectedAnswer\.answer\)/)
})
