import {findInboundDocument,extractVerificationProof,priorVerificationProof} from './document-identity.js'
import {juniorIdentityContext} from './junior-v1.js'
import {validVerificationRef} from './v4-verified-context.js'

const ask=reply=>({agent:'clara',reply,humanHandoff:false,handoff:null})
export async function policyChangeDecision(context,messages,body){
 const {product,card}=context
 const warning=card?'Não envie número do cartão, validade, código de segurança ou foto por aqui. ':''
 const doc=findInboundDocument(messages)
 const ref=process.env.PHOENIX_ONE_V4_VERIFIED_CONTEXT==='true'&&validVerificationRef(body.verification_ref)&&['missing','valid'].includes(doc.status)
 if(!ref&&doc.status!=='valid')return ask(warning+(doc.status==='missing'?
  'Para solicitar a alteração, preciso confirmar sua identidade. Pode informar o CPF ou CNPJ do titular do seguro?':
  'Pode conferir e enviar apenas um CPF ou CNPJ válido do titular do seguro?'))
 const proof=ref?null:extractVerificationProof(messages,doc.type)||priorVerificationProof(messages,doc)
 let result=await juniorIdentityContext(body.conversation_id,body.protocolo,doc,proof,AbortSignal.timeout(10000),
  ref?{v4:true,purpose:'service',verificationRef:body.verification_ref}:{})
 if(ref&&['verification_expired','verification_required','unavailable'].includes(result.status)){
  if(doc.status!=='valid')return ask(warning+'Para confirmar sua identidade, informe o CPF ou CNPJ do titular do seguro.')
  result=await juniorIdentityContext(body.conversation_id,body.protocolo,doc,
   extractVerificationProof(messages,doc.type)||priorVerificationProof(messages,doc),AbortSignal.timeout(6000))
 }
 if(result.status==='verification_required'&&result.attemptsLeft!==0){
  if(result.method==='birth_date')return ask('Para confirmar sua identidade, informe a data de nascimento do titular (DD/MM/AAAA).')
  if(result.method==='cep')return ask('Para confirmar sua identidade, informe o CEP cadastrado da empresa (8 números).')
 }
 if(result.status!=='verified')return ask('Não consegui confirmar sua identidade. O pedido não foi encaminhado. '+warning+'Tente novamente mais tarde ou entre em contato com a Phoenix pelo canal oficial.')
 if(!product)return ask('Identidade confirmada. A qual seguro se refere a alteração?')
 const reason=card?'Correção de dados de pagamento':'Alteração de dados da apólice'
 return {agent:'clara',reply:'Vou encaminhar seu pedido de alteração à equipe Auto/RE. '+warning,
  humanHandoff:true,handoff:{department:'patrimonio',reason,summary:product+' — '+reason+'. Identidade confirmada. Nenhuma alteração executada.'}}
}
