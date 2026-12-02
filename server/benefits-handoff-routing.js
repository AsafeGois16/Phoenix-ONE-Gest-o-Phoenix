import {existingBenefitsServiceProduct} from './benefits-service-intent.js'
/**
 * Regra operacional Phoenix: atendimento humano de Benefícios passa pela fila
 * Backoffice do Junior. Não muda RAG, prompt mestre, nem a própria atribuição.
 * O Junior realiza o handoff quando humanHandoff=true.
 */
const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
const mentionsBenefits=t=>/\b(?:saude|plano medico|medico|hospital|odonto\w*|odontolog\w*|dentist\w*|seguro (?:de )?vida|vida em grupo|acidentes pessoais|dit|previdencia|viagem|beneficios)\b/.test(fold(t))
const mentionsService=t=>/\b(?:sinistro|urgencia|emergencia|atendimento|autorizacao|negativa|negado|reembolso|problema|dificuldade|plano de saude|plano odontolog|apolice|falecimento|faleceu|seguro de vida|acidentes pessoais|previdencia|viagem)\b/.test(fold(t))
const isCommercial=t=>/\b(?:cotacao|cotar|orcamento|simulacao|simular|quanto custa|qual (?:e o )?preco|preco (?:de|do|da)|valores? (?:de|do|da|para)|comparar planos|novo seguro|novo plano|contratar|contratacao|proposta comercial)\b/.test(fold(t))
function relatedToBenefits(messages){
 const list=(Array.isArray(messages)?messages:[]).filter(m=>m?.direction==='inbound'&&m.author==='contact')
 const t=list.slice(-10).map(m=>m.text||'').join(' ')
 // "Sim" após uma oferta comercial não pode converter a cotação em serviço
 // só porque o texto anterior menciona "plano de saúde" ou "seguro de vida".
 const acknowledgement=t=>/^(?:sim(?:,? pode)?|claro|pode|pode sim|confirmo|autorizo|ok|tudo bem|nao|não)[.! ,]*$/.test(fold(t))
 const latestIntent=list.slice().reverse().find(m=>!acknowledgement(m.text))
 if(isCommercial(latestIntent?.text||''))return false
 // Contrato existente identificado pela operadora + pedido de exame,
 // clínica, agendamento ou dificuldade: serviço pertence ao Backoffice.
 // Exemplo real: "Possuo o Plano Amil S750 e estou tentando fazer um ultrassom".
 return Boolean(existingBenefitsServiceProduct(t))||
  mentionsBenefits(t)&&mentionsService(t)
}
/** Aplica inclusive a ofertas geradas pelo modelo a partir de RAG legada.
 * Áudio com departamento definido pelo Junior não passa por esta função.
 */
export function routeBenefitsToBackoffice(payload,messages){
 if(!payload||payload.agent!=='clara')return payload
 const benefitsContext=relatedToBenefits(messages)
 const department=payload.handoff?.department
 const reroute=payload.humanHandoff===true&&department==='beneficios'&&benefitsContext
 if(!reroute&&!benefitsContext)return payload
 const reply=String(payload.reply||'')
  .replace(/\b(?:equipe|time|setor|departamento) (?:de|da|do) Benef[ií]cios\b/gi,'equipe de Backoffice')
  .replace(/\bpara Benef[ií]cios\b/gi,'para o Backoffice')
 const handoff=reroute?{
  ...payload.handoff,
  department:'backoffice',
  reason:String(payload.handoff.reason||'Atendimento humano solicitado').slice(0,140)
 }:payload.handoff
 // O aceite já foi dado: evitar uma mensagem genérica que não deixa claro
 // ao cliente qual equipe assumirá. A gestão Junior efetiva o handoff.
 const finalReply=reroute&&/^\s*perfeito,? obrigado pela confirmacao/i.test(fold(reply))?
  'Perfeito, obrigado pela confirmação. Vou solicitar seu encaminhamento à equipe de Backoffice da Phoenix para continuar o atendimento.':reply
 return {...payload,reply:finalReply,handoff}
}
