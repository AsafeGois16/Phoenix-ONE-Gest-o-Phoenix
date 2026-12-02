/**
 * Phoenix ONE: Murilo SDR finite interview (LAB FEATURE FLAG).
 * The question bank is the ONLY source of new qualification questions.
 * Does NOT read/inspect media, invoke OCR, save contacts or override routing,
 * consent, emergency instructions, identity checks, or Junior human ownership.
 */
import {approvedQuestionsFor,SDR_PRODUCT_CODES} from './murilo-approved-questions.js'
import {healthLivesCheck,healthCityCheck,volunteeredNetworkPriority} from './murilo-conversation-quality.js'
import {isAutoInsuranceFromVehicleDescription,hasVehicleModelAndYear} from './auto-insurance-product-signal.js'
import {autoReDocumentIntake} from './auto-re-document-intake.js'
const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim()
const inbound=m=>m?.direction==='inbound'&&m.author==='contact'
const outbound=m=>m?.direction==='outbound'&&m.author==='agent'
const safe=msg=>({agent:'murilo',reply:msg,humanHandoff:false,handoff:null})
const names={
 saude:/\b(?:plano (?:de )?saude|convenio medico|seguro (?:de )?saude)\b/,
 odonto:/\b(?:odonto|odontologico|odontologia|plano dental)\b/,
 vida:/\b(?:seguro (?:de )?vida|vida em grupo)\b/,
 pet:/\b(?:seguro pet|plano pet|plano de saude (?:para )?(?:meu |um )?pet)\b/,
 previdencia:/\bprevidencia\b/,
 auto:/\b(?:seguro auto|seguro (?:de )?(?:carro|automovel|moto)|cotar (?:um )?(?:carro|automovel|moto))\b/,
 frota:/\b(?:seguro (?:de )?frota|cotacao (?:de )?frota|cotar frota)\b/,
 residencial:/\b(?:seguro residencial|seguro (?:da|minha) casa|cotacao (?:de )?residencial)\b/,
 fianca:/\b(?:seguro fianca|fianca locaticia)\b/,
 viagem:/\b(?:seguro viagem|cotacao (?:de )?viagem)\b/,
 bike:/\b(?:seguro (?:de )?(?:bike|bicicleta))\b/,
 empresarial:/\b(?:seguro empresarial|seguro patrimonial (?:da |para )?empresa)\b/,
 equipamentos:/\b(?:seguro (?:de |para )?equipamentos?)\b/,
 rc:/\b(?:responsabilidade civil|seguro rc|rc profissional)\b/,
 cyber:/\b(?:seguro cyber|seguro cibernetico)\b/,
 garantia:/\b(?:seguro garantia|seguro garantias|garantia contratual)\b/,
 credito:/\b(?:seguro (?:de )?credito|credito segurado|seguro de recebiveis)\b/
}
const patLine=new Set(['auto','frota','residencial','fianca','viagem','bike','empresarial','equipamentos','rc','cyber','garantia','credito'])
export function detectSdrQuoteProduct(messages){
 const history=(Array.isArray(messages)?messages:[]).filter(inbound).slice(-20).map(m=>fold(m.text)).filter(Boolean)
 // An earlier product is retained for short, neutral replies; a new quote
 // request supersedes it only when unambiguous. Never infer a mixed product.
 let active=null
 for(const line of history){
  if(/\b(?:quero falar de outro assunto|outro assunto)\b/.test(line)){active=null;continue}
  const matches=Object.entries(names).filter(([,re])=>re.test(line)).map(([k])=>k)
  // Na conversa de Saúde o cliente frequentemente diz apenas "convênio".
  // Reconhecer essa categoria somente quando NÃO há outro seguro explícito;
  // "convênio odontológico/pet" não deve ser confundido com Saúde.
  if(!matches.length&&/\\bconvenios?\\b/.test(line)&&
      !/\\b(?:odonto\\w*|odontolog\\w*|dental|pet|veterinari\\w*)\\b/.test(line))matches.push('saude')
  if(!matches.includes('auto')&&isAutoInsuranceFromVehicleDescription(line))matches.push('auto')
  // "Plano de saúde para pet" belongs only to Pet, not Health.
  if(matches.includes('pet'))matches.splice(matches.indexOf('saude'),matches.includes('saude')?1:0)
  if(matches.includes('frota'))matches.splice(matches.indexOf('auto'),matches.includes('auto')?1:0)
  if(matches.length>1){
   // A preference to use a hospital/benefit in a new insurance doesn't
   // amount to a second insurance product.
   if(matches.includes('saude')&&matches.includes('vida')&&!/\b(?:e seguro de vida|mais seguro de vida|saude e vida)\b/.test(line))matches.splice(matches.indexOf('vida'),1)
  }
  if(matches.length>1)return null
  if(matches.length===1)active=matches[0]
 }
 if(!active){
  // Não reiniciar o atendimento de Auto depois da classe de bônus/uso
  // particular quando o pedido de renovação já saiu da janela do Junior.
  return autoInterviewContinuation((Array.isArray(messages)?messages:[]).slice(-20))?'auto':null
 }
 const corpus=history.join(' ')
 if(active==='saude'&&/\b(?:saude empresarial|plano de saude empresarial|pme de saude)\b/.test(corpus))return 'saude_empresarial'
 if(active==='odonto'&&/\b(?:odonto empresarial|odontologico empresarial)\b/.test(corpus))return 'odonto_empresarial'
 if(active==='vida'&&/\b(?:vida em grupo|seguro de vida empresarial)\b/.test(corpus))return 'vida_grupo'
 return active
}
/**
 * Continuidade da entrevista Auto quando o Junior corta o pedido inicial
 * nas últimas mensagens. Usa SOMENTE perguntas concretas que o próprio Murilo
 * enviou (nunca usa CPF, placa ou dados de apólice para autenticar alguém).
 *
 * Exige duas perguntas distintas e próprias do questionário Auto; não deduz
 * um produto de uma única placa/veículo, nem herda perguntas após mudança
 * explícita de assunto. Anexos continuam no tratamento específico já validado.
 */
function autoInterviewContinuation(messages){
 const last=messages.at(-1)
 if(!inbound(last)||last.media_received===true)return false
 const reset=messages.findLastIndex(m=>inbound(m)&&
  /\b(?:quero falar de outro assunto|outro assunto|nova solicitacao)\b/.test(fold(m.text)))
 const scoped=messages.slice(reset+1)
 const autoPrompts=[
  /\bmarca, modelo e ano do veiculo\b/,
  /\bo veiculo esta no nome de pessoa fisica \b/,
  /\bplaca do veiculo\b/,
  /\bclasse de bonus atual\b/,
  /\bo veiculo e utilizado para fins particulares, comerciais ou transporte por aplicativo\b/
 ]
 const evidence=new Set()
 for(const msg of scoped){
  if(!outbound(msg))continue
  for(let i=0;i<autoPrompts.length;i++){
   if(autoPrompts[i].test(fold(msg.text)))evidence.add(i)
  }
 }
 return evidence.size>=2
}

const commercialEvidence=text=>/\b(?:cotacao|cotar|orcamento|contratar|quero (?:um |uma )?(?:seguro|plano)|renovacao|renovar|proposta comercial)\b/.test(fold(text))
function identityType(messages,product){
 const lines=messages.filter(inbound).map(m=>fold(m.text))
 for(let i=lines.length-1;i>=0;i--){
  const v=lines[i]
  if(/\b(?:cnpj|pessoa juridica|pelo pj|por pj|empresa(?:rial)?)\b/.test(v))return 'cnpj'
  if(/\b(?:cpf|pessoa fisica|pelo pf|por pf|individual)\b/.test(v))return 'cpf'
 }
 return ['saude_empresarial','odonto_empresarial','vida_grupo'].includes(product)?'cnpj':null
}
function newOrRenewal(messages){
 const lines=messages.filter(inbound).map(m=>fold(m.text))
 for(let i=lines.length-1;i>=0;i--){
  if(/\b(?:renovar|renovacao|ja tenho apolice|seguro atual|renovando)\b/.test(lines[i]))return true
  if(/\b(?:seguro novo|nova contratacao|primeiro seguro|primeira contratacao|pela primeira vez|sem seguro|novo seguro)\b/.test(lines[i]))return false
 }
 return null
}
function prevState(messages){
 const lines=messages.filter(inbound).map(m=>fold(m.text))
 const p=lines.findLastIndex(v=>/\b(?:previdencia)\b/.test(v))
 const after=p<0?lines:lines.slice(p)
 let hasPlan=null,thirdParty=false
 for(const v of after){
  if(/\b(?:para (?:outra|meu filho|minha filha|meus filhos|terceira) pessoa|para meus filhos)\b/.test(v))thirdParty=true
  if(/\b(?:ja tenho previdencia|possuo (?:um )?plano|tenho (?:um )?plano (?:de )?previdencia)\b/.test(v))hasPlan=true
  if(/\b(?:nao tenho previdencia|ainda nao tenho (?:um )?plano|nunca tive previdencia)\b/.test(v))hasPlan=false
 }
 // "Sim" / "Não" immediately after a previdência existing-plan question.
 const last=fold(messages.filter(inbound).at(-1)?.text),previous=fold(messages.filter(outbound).at(-1)?.text)
 if(/\b(?:ja possui|possui) algum plano de previdencia\b/.test(previous)){
  if(/^(?:sim|tenho|ja tenho)[!. ]*$/.test(last))hasPlan=true
  if(/^(?:nao|ainda nao)[!. ]*$/.test(last))hasPlan=false
 }
 return {hasPlan,thirdParty}
}
const containsAsked=(outboundText,question)=>{
 const v=fold(outboundText).replace(/[.!?]+/g,'').trim()
 const candidate=fold(question).replace(/[.!?]+/g,'').trim()
 return candidate.length>7&&(v.includes(candidate)||candidate.includes(v)&&v.length>35)
}
const privateDetails=/(?:doenca grave|preexistente|cpf do tutor|endereco do tutor)/i
const normalizations={
 'Seria pelo CPF ou CNPJ?':/\b(?:pelo cpf|pelo cnpj|pessoa fisica|pessoa juridica|empresa|empresarial)\b/,
 'Você possui plano atualmente? Se sim, qual?':/\b(?:ja tenho plano|tenho plano|nao tenho plano|meu plano atual|meu convenio atual)\b/,
 'Você possui seguro de vida atualmente? Se sim, qual?':/\b(?:ja tenho seguro de vida|nao tenho seguro de vida|meu seguro de vida atual)\b/
}
function verifiedRenewalAnswered(question,verified){
 if(!verified||verified.found!==true)return false
 const q=fold(question)
 if(verified.insurer&&(
   /\bqual e a seguradora atual\b/.test(q)||
   /\b(?:qual e )?(?:seu |o seu )?(?:plano(?: de saude| odontologico| dental)?|seguro de vida|seguro odontologico) atual\b/.test(q)
 ))return true
 if(verified.expiry&&/\bdata de vencimento da apolice\b/.test(q))return true
 // Número identificado pelo Junior (uma única apólice da categoria):
 // não pedir o PDF do cliente apenas para localizar um contrato que a
 // própria Phoenix já tem cadastrado. A equipe pode pedir documentos
 // complementares se precisar comparar coberturas ou emitir proposta.
 if(verified.policyNumber&&/\b(?:encaminhar|enviar|mandar)\b.{0,90}\bapolice atual\b/.test(q))return true
 return false
}
function volunteered(question,messages){
 const text=messages.filter(inbound).map(x=>fold(x.text)).join(' ')
 const q=fold(question)
 for(const [label,re] of Object.entries(normalizations)){if(q===fold(label)&&re.test(text))return true}
 if(/\bmarca, modelo e ano\b/.test(q)&&messages.filter(inbound).some(m=>hasVehicleModelAndYear(m.text)))return true
 if(/\bseguro novo ou renovacao\b/.test(q)&&/\b(?:seguro novo|nova contratacao|novo seguro|renovacao|renovar|primeiro seguro)\b/.test(text))return true
 if(/\bplaca do veiculo\b/.test(q)&&(/\b[a-z]{3}[- ]?\d[a-z0-9]\d{2}\b/i.test(text)||/\b(?:sem placa|ainda nao tem placa|zero quilometro sem placa)\b/.test(text)))return true
 // A data de vencimento já veio na mensagem inicial: não perguntar de novo.
 if(/\bdata de vencimento da apolice\b/.test(q)&&
  /\b(?:apolice|seguro|vence|vencimento)\b.{0,100}\b\d{2}\/\d{2}\/\d{4}\b/.test(text))return true
 if(/\bquantas (?:pessoas|vidas)\b|\bquantidade de vidas\b|\bsomente para voce ou para mais vidas\b/.test(q)&&
   (/\b\d{1,4}\s*(?:pessoas|vidas|funcionarios|colaboradores|viajantes)\b/.test(text)||/\b(?:so para mim|somente para mim|apenas para mim|so eu|eu e minha esposa|eu e meu marido)\b/.test(text)))return true
 if(/\b(?:idades? das pessoas|as idades|idade das pessoas)\b/.test(q)&&
   /\b(?:idade\s*(?:de|:)?\s*\d{1,2}|\d{1,2}\s*anos|\d{1,2}\s*e\s*\d{1,2}\s*anos)\b/.test(text))return true
 if(/\bem qual cidade\b/.test(q)&&
   /\b(?:moro|resido|moramos|cidade de|moramos em|utilizar(?:ao|a) em)\s+(?:em\s+)?[a-z]{3,}/.test(text))return true
 if(/\bcodigo cnpj|\bcnpj da empresa\b/.test(q)&&/\b(?:cnpj|\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2})\b/.test(text))return true
 if(/\bplano atual\b/.test(q)&&
   (/\b(?:tenho|temos|possuo|possuimos|usamos|atualmente temos|atualmente tenho|estou no|estamos na|nosso plano|meu plano|plano atual|ja temos)\b.{0,65}\b(?:amil|unimed|bradesco|sulamerica|sul america|hapvida|gndi|notredame|porto)\b/.test(text)||/\b(?:nao tenho plano|sem plano atualmente)\b/.test(text)))return true
 if(/\b(?:custo.beneficio|rede credenciada maior)\b/.test(q)&&volunteeredNetworkPriority(messages))return true
 if(/\bprefere\b|\bpreferencia por algum hospital\b/.test(q)&&/\b(?:prefiro|gostaria|quero)\b.{0,50}\b(?:hospital|laboratorio)\b/.test(text))return true
 if(/\bqual (?:e |é )?o destino\b/.test(q)&&/\b(?:viajaremos|destino|vamos para|iremos para)\b/.test(text))return true
 return false
}
function questionsFor(messages,product,verifiedIdentityType=null){
 const {hasPlan,thirdParty}=prevState(messages)
 // Apenas o perfil autenticado e autorizado do Junior pode dispensar a pergunta PF/PJ.
 // Um CPF digitado ou o nome do WhatsApp não confirmam titularidade.
 const type=verifiedIdentityType||identityType(messages,product),renewal=newOrRenewal(messages)
 return approvedQuestionsFor(product,{type,renewal,hasPlan,thirdParty})
}
function recentQuestionCount(messages,questions){
 const answered=new Set()
 for(const m of messages.filter(outbound)){
  for(const q of questions)if(containsAsked(m.text,q.text))answered.add(q.id)
 }
 return answered
}
const isImageMetadata=m=>inbound(m)&&m.media_received===true&&
  (!m.media_kind||['image','photo','document','pdf'].includes(m.media_kind))
const photoWasRequested=messages=>messages.filter(outbound).slice(-3).some(m=>/\b(?:encaminhar|enviar|envie|mandar)\b.{0,100}\b(?:apolice|foto|nota fiscal|comprovante|relacao|documento|edital)\b/i.test(fold(m.text)))
function offer(product){
 const line=patLine.has(product)?'Auto/RE':'Benefícios da Phoenix'
 return safe('Com as informações disponíveis, um consultor pode concluir a avaliação. Posso encaminhar sua solicitação à equipe de '+line+'?')
}
// O Junior envia somente as últimas 20 mensagens: a intenção Auto pode sair
// da janela quando o cliente envia a apólice. A pergunta explícita sobre a
// placa, já enviada pelo próprio agente, é evidência de continuidade do ramo
// (não é evidência de identidade, cobertura ou conteúdo do anexo).
function autoAttachmentAfterHistoryTruncation(messages){
 const list=Array.isArray(messages)?messages:[]
 const last=list.at(-1)
 if(!inbound(last)||!isImageMetadata(last)||!photoWasRequested(list))return false
 const lastAgent=[...list.slice(0,-1)].reverse().find(outbound)
 if(!lastAgent||!/\b(?:encaminhar|enviar|mandar)\b.{0,100}\bapolice atual\b/.test(fold(lastAgent.text)))return false
 const reset=list.findLastIndex(m=>inbound(m)&&/\b(?:outro assunto|quero falar de outro assunto|nova solicitacao)\b/.test(fold(m.text)))
 const recent=list.slice(reset+1)
 return recent.some(m=>outbound(m)&&/\b(?:placa do veiculo|o veiculo esta no nome)\b/.test(fold(m.text)))
}
/**
 * Returns one deterministic, approved question per message. A photograph is
 * acknowledged only if Junior reports its receipt through trusted metadata.
 * If the question is about sensitive health/identity data, do not collect in
 * this chat. Leave it to authorized human processing.
 */
export function nextMuriloSdrDecision(messages,{maxQuestions=7,documentIntake=false,verifiedRenewal=null,verifiedIdentityType=null}={}){
 const list=Array.isArray(messages)?messages:[]
 const last=list.at(-1)
 if(!inbound(last))return null
 const lastCustomer=fold(last.text).replace(/[,.!]+/g,' ').replace(/\s+/g,' ').trim()
 const priorAgent=fold([...list].reverse().find(outbound)?.text)
 // Não insistir em convite já recusado: sem lead e sem novo encaminhamento.
 if(/^(?:nao|nao obrigado|nao obrigada|agora nao|prefiro nao)[.! ]*$/.test(lastCustomer)&&
    /\bposso encaminhar\b/.test(priorAgent))
  return safe('Sem problemas, não farei o encaminhamento. Continuamos à disposição.')

 const product=detectSdrQuoteProduct(list)
 if(!product||!SDR_PRODUCT_CODES.includes(product)){
  if(autoAttachmentAfterHistoryTruncation(list))
   return safe('Recebi o anexo indicado pelo sistema. A análise da apólice será feita pela equipe. Posso encaminhar sua renovação à equipe de Auto/RE?')
  return safe('Para direcionar sua cotação à equipe correta, qual tipo de seguro você deseja cotar?')
 }
 // O Junior confirmou mais de uma apólice da categoria. Nunca selecionar a
 // primeira: confirmar qual renovação e entregar a escolha ao consultor.
 if(verifiedRenewal?.found===true&&verifiedRenewal.count>1){
  const alreadyAsked=list.filter(outbound).some(m=>
   /qual contrato voce deseja renovar|qual seguro voce deseja renovar/i.test(fold(m.text)))
  if(!alreadyAsked)return safe('A consulta autorizada identificou mais de um seguro dessa categoria. Qual contrato você deseja renovar?')
  return offer(product)
 }
 // Uma única pergunta de CONFERÊNCIA quando as respostas são contraditórias.
 // Não amplia o formulário nem insiste quando o cliente não sabe responder.
 // Deve ocorrer antes do limite de sete perguntas e antes do aceite humano.
 if(['saude','saude_empresarial','odonto','odonto_empresarial'].includes(product)){
  const lives=healthLivesCheck(list)
  if(lives?.type==='question')return safe(lives.reply)
  const locality=healthCityCheck(list)
  if(locality?.type==='question')return safe(locality.reply)
 }
 const questions=questionsFor(list,product,verifiedIdentityType)
 // Coleta opcional e uma única vez do número CPF/CNPJ do titular, em todos
 // os 12 produtos Auto/RE. Documento NÃO autentica titular nem libera
 // leitura de apólices; a consulta verificada é atribuição do Gestão Phoenix.
 if(documentIntake){
  const identity=autoReDocumentIntake(list,product,questions)
  if(identity)return identity
 }
 const asked=recentQuestionCount(list,questions)
 const currentQuestionCount=asked.size
 const prefix=isImageMetadata(last)&&photoWasRequested(list)?'Recebi o anexo indicado pelo sistema. ':''
 if(currentQuestionCount>=maxQuestions)return offer(product)
 let next=null
 for(const q of questions){
  if(q.sensitive||privateDetails.test(q.text))continue
  // Tipo de pessoa confirmado no perfil autorizado do Junior: não perguntar
  // novamente PF/CNPJ. O número do documento nunca é uma prova por si só.
  if(verifiedIdentityType&&(/\bpessoa fisica \(cpf\) ou juridica \(cnpj\)/.test(fold(q.text))||/\bpelo cpf ou cnpj\b/.test(fold(q.text))))continue
  // A pergunta "novo ou renovação" pertence ao INÍCIO da entrevista.
  // Quando a conversa recente já contém pelo menos duas perguntas Auto
  // respondidas, não retroceder nessa etapa após o corte do histórico.
  if(product==='auto'&&autoInterviewContinuation(list)&&
     /\bseguro novo ou renovacao\b/.test(fold(q.text)))continue
  if(asked.has(q.id)||volunteered(q.text,list)||verifiedRenewalAnswered(q.text,verifiedRenewal))continue
  next=q
  break
 }
 if(!next)return offer(product)
 // A media flag contains neither image bytes nor OCR text; never analyze it.
 // A response to a customer FAQ may acknowledge a limitation, but must not
 // insert extra discovery questions beyond the user's approved catalogue.
 const question=next.text
 const latest=fold(last.text)
 const caveat=/\b(?:qual|quais|preco|quanto custa|cobre|cobertura|rede credenciada|hospital)\b.*\?/.test(latest)?
  'A confirmação de preços e coberturas depende da avaliação do consultor. ':''
 return safe((prefix+caveat+question).slice(0,850))
}
export function muriloMediaReceived(message){return isImageMetadata(message)}
