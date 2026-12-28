import {isAdministrativeMovementRequest,detectBackofficeStatusRequest} from './backoffice-routing.js'
import {isFinancialAccountQuestion} from './financial-routing.js'

const fold=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim()
const payment=/\b(?:cartao|forma de pagamento|dados bancarios|dados de pagamento|conta de debito)\b/
const changes=/\b(?:corrigir|correcao|alterar|alteracao|atualizar|atualizacao|trocar|troca|mudar|mudanca|retificar|substituir|incorret[oa]s?|errad[oa]s?)\b/
const products=[
 ['Frota',/frota/],['Automóvel',/auto|automovel|carro|veiculo|caminhao/],['Moto',/moto|motocicleta/],
 ['Residencial',/residencial|residencia|casa/],['Condomínio',/condominio/],
 ['Empresarial',/empresarial|patrimonial/],['Fiança',/fianca/],['Viagem',/viagem/],
 ['Bicicleta',/bicicleta|bike/],['Equipamentos',/equipamentos?|maquinas?/],
 ['Responsabilidade Civil',/responsabilidade civil|rc/],['Cyber',/cyber|cibernetico/],
 ['Garantia',/garantia/],['Crédito',/seguro (?:de )?credito|recebiveis/],
].map(([label,re])=>[label,new RegExp('\\b(?:'+re.source+')\\b')])
const benefits=/\b(?:saude|odonto\w*|vida|previdencia|pet|convenio|carteirinha|beneficiari[oa]s?|dependentes?)\b/
// Encerrar também o contexto anterior, para que CPF, CEP e "sim" posteriores
// continuem no fluxo de movimentação ou cobrança que originou a pergunta.
function otherService(s){
 if(benefits.test(s)||isAdministrativeMovementRequest(s)||detectBackofficeStatusRequest(s))return true
 if(/\b(?:inclusao|exclusao|movimentacoes|movimentacao|excluir|incluir|sinistro|cancelar|cancelamento)\b/.test(s))return true
 if(/\b(?:boletos?|faturas?|parcelas?|segunda via|2\s*[aª]?\s*via|financeir[oa]|cobranca|inadimplencia|vencimento)\b/.test(s))return true
 return isFinancialAccountQuestion(s)&&!(changes.test(s)&&payment.test(s))
}
export function policyChangeRequest(text){
 const s=fold(text)
 return !otherService(s)&&isChange(s)
}
function isChange(s){
 if(/\bendosso\b/.test(s)&&!/(?:o que e|como funciona|quanto custa)/.test(s))return true
 if(!changes.test(s))return false
 if(payment.test(s))return true
 if(/\b(?:cotar|nova cotacao|seguro novo|trocar de seguro)\b/.test(s)&&!/\bapolice\b/.test(s))return false
 return /\b(?:apolice|meu seguro|seguro vigente|seguro em vigor|dados (?:do|de um|de) seguro|seguro ja em vigor|condutor|placa|veiculo|chassi|cep de pernoite)\b/.test(s)||
   (/\bseguro\b/.test(s)&&products.some(([,re])=>re.test(s)))
}

// Somente texto do contato determina o produto. Uma oferta antiga do Murilo
// ou a palavra "crédito" em "cartão de crédito" não identifica o ramo.
export function policyChangeContext(messages){
 let product=null,active=false,card=false
 for(const m of messages.slice(-30)){
  const s=fold(m.text)
  if(m.direction==='outbound'&&m.author==='agent'&&s.includes('nao farei o encaminhamento')){active=false;product=null;card=false}
  if(m.direction!=='inbound'||m.author!=='contact')continue
  if(otherService(s)){active=false;product=null;card=false;continue}
  const request=isChange(s)
  if(!request&&/\b(?:outro assunto|nova solicitacao|cotar|nova cotacao|quero (?:renovar|contratar)|seguro novo|minhas apolices|desisti)\b/.test(s)){
   active=false;product=null;card=false
   continue
  }
  const matches=products.filter(([,re])=>re.test(s.replace('auto/re','')))
  if(matches.length){
   const labels=matches.map(([label])=>label)
   product=labels.length===1?labels[0]:null
   if(labels.includes('Frota')&&labels.every(x=>['Frota','Automóvel','Moto'].includes(x)))product='Frota'
  }
  else if(s==='credito')product='Crédito'
  const detail=product&&changes.test(s)&&/\b(?:dados|endereco|cep|cobertura|cadastro|telefone|email)\b/.test(s)
  if(request||(detail&&!/\b(?:cotacao|cotar|sinistro|cancelar|seguro novo)\b/.test(s)))active=true
  if(active&&payment.test(s))card=true
 }
 return active?{product,card}:null
}

