/**
 * Renovação universal — pré-consulta opcional com a Clara, antes da passagem
 * ao Murilo. A Bridge/Júnior é a única autoridade de autenticação e vínculo.
 * Nenhum CPF, prova, apólice, veículo, número ou verification_ref é armazenado
 * ou incluído nos textos de resposta/handoff.
 *
 * Todo o mecanismo exige opt-in server-side e V4 verificado. Se um produto
 * não tem código V4 autorizado, continua a cotação normal (sem falso "não").
 */
import {detectSdrQuoteProduct} from './murilo-sdr-flow.js'
import {clientDeclaredName} from './commercial-intake.js'
import {validProductCode} from './v4-verified-context.js'

const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .toLowerCase().replace(/\s+/g,' ').trim()
const incoming=m=>m?.direction==='inbound'&&m.author==='contact'&&typeof m.text==='string'
const outgoing=m=>m?.direction==='outbound'&&m.author==='agent'&&typeof m.text==='string'
const yes=s=>/^(?:sim|s|pode sim|sim pode|claro|quero sim|autorizo|confirmo|pode ser|ok|tudo bem)[.! ]*$/.test(fold(s))
const no=s=>/^(?:nao|nao obrigado|nao obrigada|prefiro nao|agora nao|nao quero|sem documento|prefiro nao informar)[.! ]*$/.test(fold(s))
const maps=Object.freeze({saude_empresarial:'saude',odonto_empresarial:'odonto'})
const names=Object.freeze({
 auto:'Auto',frota:'Frota',residencial:'Residencial',fianca:'Fiança',
 viagem:'Viagem',bike:'Bicicleta',empresarial:'Empresarial',vida:'Vida',
 vida_grupo:'Vida em Grupo',saude:'Saúde',odonto:'Odontológico',
 pet:'Pet',previdencia:'Previdência',rc:'Responsabilidade Civil',
 garantia:'Garantia'
})
const renewalRe=/\b(?:renovar|renovacao|renovando|renove|renova)\b/
const unsafeRe=/\b(?:cancelar|cancelamento|abrir sinistro|acionar sinistro|segunda via|excluir beneficiario|incluir dependente)\b/
export function universalRenewalContext(messages){
 const list=(Array.isArray(messages)?messages:[]).filter(incoming).slice(-24)
 if(!list.length)return null
 const reset=list.findLastIndex(m=>/\b(?:outro assunto|quero falar de outro assunto|nova solicitacao)\b/.test(fold(m.text)))
 const scoped=list.slice(reset+1)
 // Uma cotação NOVA posterior substitui a renovação anterior. Não reutilizar
 // a palavra "renovação" de um assunto já encerrado em outro produto.
 const requests=scoped.map(m=>fold(m.text)).filter(x=>/\b(?:renovar|renovacao|renovando|renove|renova|cotar|cotacao|orcamento|contratar|contratacao|seguro novo)\b/.test(x))
 const current=requests.at(-1)||''
 if(!renewalRe.test(current)||unsafeRe.test(current))return null
 const declared=detectSdrQuoteProduct(scoped)
 if(!declared)return null // tema ainda indefinido/ambíguo: fluxo de esclarecimento
 const product=maps[declared]||declared
 return {product,label:names[product]||null,queryable:validProductCode(product)&&Boolean(names[product])}
}
/**
 * Retomar a verificação só em renovação ATUAL e com autorização comprovada
 * pelo histórico do protocolo: "sim" ao convite de Clara, ou consulta
 * informativa previamente pedida pelo cliente e devolvida pela gestão.
 * Isto autoriza somente uma NOVA consulta validada pelo Junior, nunca
 * libera dados a partir do texto do histórico.
 */
export function renewalRecheckAuthorized(messages){
 const list=Array.isArray(messages)?messages:[]
 const info=universalRenewalContext(list)
 if(!info?.queryable)return null
 // Renovação de novo produto ou assunto posterior não herda autorizações
 // de uma consulta antiga e distinta.
 const reset=list.findLastIndex(m=>incoming(m)&&
  /\b(?:outro assunto|quero falar de outro assunto|nova solicitacao)\b/.test(fold(m.text)))
 const scoped=list.slice(reset+1)
 const offerAt=scoped.findLastIndex(m=>outgoing(m)&&isUniversalRenewalOffer(m.text)&&
  fold(m.text).includes('seguro '+fold(info.label)))
 if(offerAt>=0){
  const reply=scoped.slice(offerAt+1).find(incoming)
  if(reply&&yes(reply.text))return info
 }
 const summaryAt=scoped.findLastIndex(m=>outgoing(m)&&
  /^conferi as informacoes autorizadas do seu cadastro\b/.test(fold(m.text)))
 if(summaryAt<0)return null
 const askedPortfolio=scoped.slice(0,summaryAt).some(m=>incoming(m)&&
  /\b(?:meus seguros|quais seguros|minhas apolices|meus contratos)\b/.test(fold(m.text)))
 return askedPortfolio?info:null
}

export function isUniversalRenewalOffer(text){
 return /\bposso confirmar sua identidade e consultar se ha um seguro da categoria\b/.test(fold(text))
}
export function isUniversalRenewalMuriloOffer(text){
 return /\bposso encaminhar sua renovacao ao murilo\b/.test(fold(text))
}
const appeared=m=>/\b(?:sou (?:a )?clara|clara, (?:assistente|concierge)|aqui e clara)\b/.test(fold(m.text))
const muriloAppeared=m=>/\b(?:sou (?:o )?murilo|murilo, do time comercial)\b/.test(fold(m.text))
const deniedDocument=(text,question)=>/\b(?:cpf|cnpj|documento)\b/.test(fold(question))&&no(text)
export function universalRenewalClaraStage(messages){
 const list=Array.isArray(messages)?messages:[]
 if(!incoming(list.at(-1)))return null
 const info=universalRenewalContext(list)
 if(!info?.queryable)return null
 if(!clientDeclaredName(list))return null // manter acolhimento e pergunta de nome
 if(list.some(m=>outgoing(m)&&muriloAppeared(m)))return null
 if(!list.some(m=>outgoing(m)&&appeared(m)))return null
 const earlier=list.slice(0,-1).reverse().find(outgoing)
 const last=fold(list.at(-1).text)
 const offerAt=list.findLastIndex(m=>outgoing(m)&&isUniversalRenewalOffer(m.text))
 const switchAt=list.findLastIndex(m=>outgoing(m)&&/\b(?:posso|deseja|quer)\b.{0,140}\b(?:encaminhar|passar|transferir)\b.{0,120}\bmurilo\b/.test(fold(m.text)))
 if(switchAt>offerAt)return null // Cliente já recebeu convite para Murilo.
 if(offerAt<0){
  if(/\b(?:emergencia|urgencia|guincho agora|sinistro|preciso de atendimento humano)\b/.test(last))return null
  return {stage:'offer',product:info.product,label:info.label,
   reply:'Para facilitar sua renovação de Seguro '+info.label+
    ' e evitar perguntas repetidas, posso confirmar sua identidade e consultar se há um seguro da categoria cadastrado na Phoenix?'}
 }
 const firstAnswer=list.slice(offerAt+1).find(incoming)
 if(!firstAnswer)return null
 if(no(firstAnswer.text))return {stage:'continue',product:info.product,label:info.label}
 if(!yes(firstAnswer.text)){
  if(no(last))return {stage:'continue',product:info.product,label:info.label}
  return {stage:'clarify',product:info.product,label:info.label,
   reply:'Prefere confirmar sua identidade para consultar o cadastro ou continuar direto com a cotação? Pode responder sim ou não.'}
 }
 if(earlier&&deniedDocument(last,earlier.text))return {stage:'continue',product:info.product,label:info.label}
 return {stage:'verify',product:info.product,label:info.label}
}
export function universalRenewalSwitchMessage(info,found,identityConfirmed=false){
 const prefix=found===true?'Confirmei que existe Seguro '+info.label+' no cadastro autorizado. ':
  found===false?'Não localizei Seguro '+info.label+' nesta consulta. Podemos continuar com a cotação normalmente. ':
  identityConfirmed?'Confirmei sua identidade, mas não consegui concluir a consulta de Seguro '+info.label+' neste momento. Podemos continuar com a cotação normalmente. ':
  'Não consegui verificar se há Seguro '+info.label+' cadastrado nesta consulta. Podemos continuar com a cotação normalmente. '
 return prefix+'Posso encaminhar sua renovação ao Murilo, nosso assistente comercial, para continuar o atendimento?'
}
/**
 * Consulta original do Gestão Phoenix: só um retorno autenticamente 'verified'
 * autoriza afirmar que existe uma categoria na carteira. O legado já devolve
 * policies[] e installments[] para serviço; aqui aproveitamos APENAS a
 * existência da categoria, sem divulgar apólice, seguradora ou valores.
 * Ausência na lista NUNCA prova ausência do seguro (resposta inconclusiva).
 */
function matchedVerifiedLegacyPolicies(result,product){
 if(result?.status!=='verified'||!Array.isArray(result.policies)||!validProductCode(product))return null
 const labels={
  auto:/\b(?:auto|automovel|carro)\b/,moto:/\b(?:moto|motocicleta)\b/,
  frota:/\b(?:frota)\b/,residencial:/\b(?:residencial|residencia|habitacional)\b/,
  empresarial:/\b(?:empresarial|patrimonial)\b/,vida:/\b(?:vida|individual)\b/,
  vida_grupo:/\b(?:vida em grupo|vida grupo|vida coletiva|vida empresarial)\b/,
  saude:/\b(?:saude|medico|hospitalar)\b/,odonto:/\b(?:odonto|odontologico|dental)\b/,
  viagem:/\b(?:viagem)\b/,rc:/\b(?:responsabilidade civil|rc)\b/,
  fianca:/\b(?:fianca)\b/,ap:/\b(?:acidentes pessoais|acidentes pessoais individual)\b/,
  previdencia:/\b(?:previdencia)\b/,garantia:/\b(?:garantia)\b/,
  bike:/\b(?:bicicleta|bike)\b/,pet:/\b(?:pet|animal)\b/
 }
 const matcher=labels[product]
 if(!matcher)return null
 const matched=result.policies.filter(policy=>{
  if(!policy||typeof policy!=='object'||Array.isArray(policy))return false
  const status=fold(policy.status||'')
  if(/\b(?:cancelad|inativ|encerrad|rescindid)\w*/.test(status))return false
  const code=fold(policy.product_code||'')
  if(code&&validProductCode(code))return code===product
  const category=fold([policy.ramo,policy.linha].filter(x=>typeof x==='string').join(' '))
  if(product==='auto'&&/\b(?:moto|frota|motocicleta)\b/.test(category))return false
  if(product==='vida'&&/\b(?:grupo|coletiv|empresarial)\w*/.test(category))return false
  return matcher.test(category)
 })
 // Não inferir ausência de policies=[]: a Bridge legada pode retornar parcial.
 return matched.length?matched:null
}
export function legacyVerifiedCategoryPresence(result,product){
 const matched=matchedVerifiedLegacyPolicies(result,product)
 return matched?{found:true,product,count:matched.length,insurer:null,expiry:null}:null
}
/**
 * Resumo transitório, somente memória da requisição. Reutilizar dados apenas
 * de UMA apólice verificada da categoria; nunca escolher entre várias.
 * O número identifica o contrato no atendimento, não é exibido ao cliente.
 */
export function legacyVerifiedRenewalDetails(result,product){
 const matched=matchedVerifiedLegacyPolicies(result,product)
 if(!matched)return null
 const policy=matched.length===1?matched[0]:null
 const safe=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=max&&
  !/[\r\n\u0000-\u001f]/.test(s)?s.trim():null
 const date=safe(policy?.fim_vigencia,30)
 return {
  found:true,product,count:matched.length,identityType:null,
  insurer:safe(policy?.seguradora,90),
  expiry:date&&/^(?:\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})$/.test(date)?date:null,
  policyNumber:safe(policy?.numero,60)
 }
}

/**
 * O contrato atualizado do Junior distingue resultado de cobertura
 * explicitamente: nunca inferir "not_found" de policies=[].
 * Com Auto/Moto/Frota, a contagem representa o grupo consultado.
 */
const autoGroup=new Set(['auto','moto','frota'])
export function verifiedRenewalSummary(verification,product){
 const check=verification?.coverage_check
 if(verification?.status!=='verified'||!Array.isArray(verification.field_scopes)||
    !verification.field_scopes.includes('policies.read')||
    !check||check.product_code!==product||
    !['found','not_found'].includes(check.result)||
    !Number.isInteger(check.count)||check.count<0||check.count>100000||
    (check.result==='found')!==(check.count>0))return null
 // Resultado do Junior é a autoridade; a lista pode vir parcial ou truncada.
 const found=check.result==='found'
 const policies=Array.isArray(verification.policies)?verification.policies.filter(p=>
   p&&typeof p==='object'&&(
     autoGroup.has(product)?autoGroup.has(p.product_code):p.product_code===product
   )):[]
 const single=found&&check.count===1&&policies.length===1&&policies[0]?.product_code===product?policies[0]:null
 return {found,product,identityType:verification.verified_profile?.tipo_pessoa||null,
  insurer:typeof single?.seguradora==='string'&&single.seguradora.trim()?single.seguradora.trim():null,
  expiry:typeof single?.fim_vigencia==='string'&&/^(?:\d{4}-\d{2}-\d{2}|\d{2}[/]\d{2}[/]\d{4})$/.test(single.fim_vigencia.trim())?single.fim_vigencia.trim():null,
  policyNumber:typeof single?.numero==='string'&&single.numero.trim().length<=60?
   single.numero.trim()||null:null,
  count:check.count}
}

/**
 * Só marcar como renovação um encaminhamento humano realmente autorizado
 * e vinculado a um pedido atual de renovação, preservando outras operações.
 * O Junior usa intent=renovacao para NÃO criar lead no funil de vendas.
 */
export function tagRenewalHandoff(payload,messages){
 if(payload?.humanHandoff!==true||!payload.handoff||
    !['murilo','clara'].includes(payload.agent)||
    !['patrimonio','beneficios'].includes(payload.handoff.department))return payload
 let info=universalRenewalContext(messages)
 // Quando o Junior recorta a conversa nas últimas 20 mensagens, a fala
 // original "renovar Seguro Auto" pode desaparecer. Aceitar somente a
 // continuidade inequívoca do PRÓPRIO agente: placa solicitada + apólice
 // solicitada + convite explícito para renovar com Auto/RE, aceito pelo cliente.
 if(!info&&payload.agent==='murilo'&&payload.handoff.department==='patrimonio'){
  const list=Array.isArray(messages)?messages:[]
  const last=fold(list.at(-1)?.text)
  const reset=list.findLastIndex(m=>incoming(m)&&/\b(?:outro assunto|nova solicitacao)\b/.test(fold(m.text)))
  const scoped=list.slice(reset+1)
  const offer=[...scoped.slice(0,-1)].reverse().find(outgoing)
  const renewAutoOffer=offer&&/\bposso encaminhar sua renovacao a equipe de auto\/re\b/.test(fold(offer.text))
  const vehicleQuestion=scoped.some(m=>outgoing(m)&&/\bplaca do veiculo\b/.test(fold(m.text)))
  const documentQuestion=scoped.some(m=>outgoing(m)&&/\bencaminhar a apolice atual\b/.test(fold(m.text)))
  if(yes(last)&&renewAutoOffer&&vehicleQuestion&&documentQuestion)
   info={product:'auto'}
 }
 if(!info)return payload
 // Não reutilizar o ramo de uma renovação antiga se o handoff real disser
 // respeito a outro produto; isso também evita criar categoria errada no Junior.
 const payloadProduct=maps[payload.handoff.product]||payload.handoff.product
 if(payloadProduct&&payloadProduct!==info.product)return payload
 const last=String((Array.isArray(messages)?messages:[]).at(-1)?.text||'')
 if(/\b(?:sinistro|emergencia|urgencia|cancelamento|exclusao|inclusao|segunda via)\b/i.test(fold(last)))return payload
 if(payload.handoff.intent&& !['nova_cotacao','renovacao'].includes(payload.handoff.intent))return payload
 return {...payload,handoff:{...payload.handoff,intent:'renovacao',product:info.product}}
}
