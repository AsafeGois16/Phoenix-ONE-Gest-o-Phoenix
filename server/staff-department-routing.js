/**
 * Phoenix ONE: nomes conhecidos -> FILAS de departamentos.
 * Não concede acesso ao colaborador nem garante atribuição individual.
 * Manter apenas nomes públicos e aliases consentidos na operação.
 */
export const STAFF_DIRECTORY=Object.freeze([
 {name:'Amanda',aliases:['amanda','amanda arrelaro'],departments:['backoffice']},
 {name:'Grazielle',aliases:['grazielle','grazielle moraes','grazi'],departments:['beneficios','backoffice']},
 {name:'Kelly',aliases:['kelly','kelly moraes'],departments:['beneficios']},
 {name:'Asafe',aliases:['asafe','asafe gois','asafe dantas de gois'],departments:['beneficios'],otherRole:'marketing'},
 {name:'Carlos Moraes',aliases:['carlos','carlos moraes'],departments:['patrimonio']},
 {name:'Carlos Eduardo',aliases:['carlos eduardo'],departments:['patrimonio']},
 {name:'Gabriel',aliases:['gabriel','gabriel moraes'],departments:['patrimonio']},
 {name:'Fernando',aliases:['fernando','fernando sathler'],departments:['financeiro']}
].map(entry=>Object.freeze({...entry,aliases:Object.freeze(entry.aliases),
 departments:Object.freeze(entry.departments)})))
const fold=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .toLowerCase().replace(/[^a-z0-9/]+/g,' ').replace(/\s+/g,' ').trim()
const inbound=m=>m?.direction==='inbound'&&m.author==='contact'&&typeof m.text==='string'
const outbound=m=>m?.direction==='outbound'&&m.author==='agent'&&typeof m.text==='string'
const yes=t=>/^(?:sim|pode|sim pode|claro|confirmo|autorizo|pode ser|tudo bem)$/.test(t)
const direct=/\b(?:quero|preciso|gostaria|queria|desejo|posso|pode|poderia|consegue|consigo|tem como|me)\b.{0,95}\b(?:falar|conversar|transferir|transfere|encaminhar|encaminhe|passar|passe|chamar|chame|contato)\b/
const refusal=/\b(?:nao quero|nao gostaria|nao preciso|nao pode|nao me|prefiro nao)\b.{0,35}\b(?:falar|conversar|transferir|encaminhar)\b/
const verb=/\b(?:falar|conversar|transferir|transfere|encaminhar|encaminhe|passar|passe|chamar|chame|contato)\b/g
const quote=t=>/\b(?:cotacao|cotar|orcamento|contratar|contratacao|plano novo|novo plano|nova proposta|venda|comercial|proposta comercial)\b/.test(t)
const service=t=>/\b(?:backoffice|implantacao|inclusao|exclusao|dependente|beneficiario|atendimento|autorizacao|reembolso|exame|consulta medica|rede credenciada|carteirinha|movimentacao|alteracao cadastral)\b/.test(t)
const marketing=t=>/\b(?:marketing|instagram|publicidade|campanha|anuncio|rede social|site|divulgacao)\b/.test(t)
const labels={backoffice:'Backoffice',beneficios:'Comercial de Benefícios',patrimonio:'Auto/RE',financeiro:'Financeiro'}
const noHandoff=reply=>({agent:'clara',reply,humanHandoff:false,handoff:null})

function matchName(text){
 const t=fold(text)
 if(!direct.test(t)||refusal.test(t))return null
 const verbs=[...t.matchAll(verb)]
 const matches=[]
 for(const staff of STAFF_DIRECTORY){
  for(const alias of staff.aliases){
   const name=fold(alias)
   const re=new RegExp('(?:^| )'+name+'(?: |$)','g')
   for(const found of t.matchAll(re)){
    const at=found.index+(found[0].startsWith(' ')?1:0)
    for(const v of verbs){
     const end=v.index+v[0].length
     const between=t.slice(end,at).trim()
     if(at<end||at-end>55||/\b(?:sobre|a respeito|referente|assunto|contra)\b/.test(between))continue
     if(!/^(?:(?:com|para|ao|a|o|pela|pelo|diretamente|por favor|em|contato|me|seu|sua)\s*)*$/.test(between))continue
     matches.push({staff,length:name.length,start:at,end:at+name.length})
    }
   }
  }
 }
 if(!matches.length)return null
 matches.sort((a,b)=>b.length-a.length)
 // Um alias mais longo no MESMO trecho (Carlos Eduardo) prevalece sobre Carlos.
 // Nomes separados ('Amanda e Grazielle') exigem esclarecimento, não escolha.
 const strongest=matches.filter(m=>!matches.some(other=>other!==m&&other.length>m.length&&other.start<=m.start&&other.end>=m.end))
 const unique=new Set(strongest.map(m=>m.staff.name))
 if(unique.size>1)return {multiple:true}
 // Segundo colaborador ligado por "e/ou" no mesmo pedido: não escolher
 // automaticamente o primeiro ("Amanda e Grazielle").
 for(const other of STAFF_DIRECTORY){
  if(other.name===strongest[0].staff.name)continue
  for(const alias of other.aliases){
   if(new RegExp('\\b(?:e|ou)\\s+(?:a\\s+|o\\s+)?'+fold(alias)+'\\b').test(t))return {multiple:true}
  }
 }
 return strongest[0].staff
}
export function directStaffRequest(messages){
 const last=Array.isArray(messages)?messages.at(-1):null
 return inbound(last)?matchName(last.text):null
}
function decision(staff,department,financeEnabled){
 if(department==='financeiro'&&!financeEnabled)
  return noHandoff('Entendi que você deseja falar com o Fernando, do Financeiro. A transferência automática para essa equipe ainda não está disponível nesta integração. Você pode contatar o setor pelo canal oficial relacionamento@phoenixseg.com.br.')
 const team=labels[department]
 return {agent:'clara',humanHandoff:true,
  reply:'Entendi! Vou solicitar ao sistema de gestão seu encaminhamento à equipe de '+team+', registrando sua preferência por falar com '+staff.name+'. A atribuição a essa pessoa depende da disponibilidade da equipe.',
  handoff:{department,
   reason:'Solicitação de contato com profissional do setor '+team,
   summary:'Cliente solicitou falar com '+staff.name+' ('+team+'). Encaminhar à fila '+team+' e sinalizar preferência por esse profissional. A atribuição individual depende das regras e disponibilidade no sistema de gestão. Nenhum contato direto foi confirmado.'}}
}
function clarify(staff){
 return noHandoff('Para encaminhar corretamente sua solicitação relacionada à '+staff.name+', é sobre uma cotação comercial ou sobre implantação, movimentação ou atendimento de um plano já contratado?')
}
function choose(staff,text,financeEnabled){
 const t=fold(text)
 if(staff.multiple)return noHandoff('Você mencionou mais de uma pessoa. Com qual colaborador deseja falar?')
 if(staff.otherRole){
  if(marketing(t)&&!quote(t))
   return noHandoff('Entendi que você deseja falar com '+staff.name+' sobre Marketing. Ainda não há uma fila específica de Marketing habilitada nesta integração. Qual é o assunto para eu orientar seu atendimento?')
  if(!quote(t)||marketing(t))
   return noHandoff('Para encaminhar corretamente sua solicitação relacionada a '+staff.name+', é sobre cotação de seguros ou Marketing?')
 }
 if(staff.departments.length>1){
  if(quote(t)&&!service(t))return decision(staff,'beneficios',financeEnabled)
  if(service(t)&&!quote(t))return decision(staff,'backoffice',financeEnabled)
  return clarify(staff)
 }
 const dept=staff.departments[0]
 if(dept==='backoffice'&&quote(t)&&!service(t))
  return noHandoff('A Amanda atua no Backoffice. Sua solicitação é uma cotação nova ou você deseja falar especificamente com a Amanda sobre um atendimento existente?')
 if(dept==='beneficios'&&service(t)&&!quote(t))
  return noHandoff('A equipe de Comercial de Benefícios cuida de cotações. Você deseja falar com '+staff.name+' ou precisa de suporte para um plano já contratado?')
 return decision(staff,dept,financeEnabled)
}
export function namedStaffRouting(messages,{financeEnabled=false}={}){
 const list=Array.isArray(messages)?messages:[],last=list.at(-1)
 if(!inbound(last))return null
 const staff=directStaffRequest(list)
 if(staff)return choose(staff,last.text,financeEnabled)
 // Continuação após pedido explícito para Grazielle, cujo trabalho abrange
 // dois setores. Aceite genérico não é suficiente para selecionar um deles.
 const prior=list.at(-2)
 if(!outbound(prior)||!/\bpara encaminhar corretamente sua solicitacao relacionada a\b/.test(fold(prior.text)))return null
 const priorRequest=[...list.slice(0,-2)].reverse().find(m=>inbound(m)&&matchName(m.text))
 const match=priorRequest?matchName(priorRequest.text):null
 if(!match||match.multiple||(match.departments.length<2&&!match.otherRole))return null
 const topic=fold(last.text)
 return yes(topic)?clarify(match):choose(match,topic,financeEnabled)
}
