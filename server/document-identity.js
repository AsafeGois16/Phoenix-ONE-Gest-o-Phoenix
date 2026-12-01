/** CPF/CNPJ are record identifiers, not proof of identity. No persistence or logging. */
export function digits(v){return String(v||'').replace(/\D/g,'')}
export function cpfValid(v){
 const d=digits(v);if(!/^\d{11}$/.test(d)||/^(\d)\1{10}$/.test(d))return false
 const check=n=>{let sum=0;for(let i=0;i<n;i++)sum+=Number(d[i])*(n+1-i);const x=sum*10%11;return x===10?0:x}
 return Number(d[9])===check(9)&&Number(d[10])===check(10)
}
export function cnpjValid(v){
 const d=digits(v);if(!/^\d{14}$/.test(d)||/^(\d)\1{13}$/.test(d))return false
 const w1=[5,4,3,2,9,8,7,6,5,4,3,2],w2=[6,...w1]
 const check=(n,w)=>{let sum=0;for(let i=0;i<n;i++)sum+=Number(d[i])*w[i];const mod=sum%11;return mod<2?0:11-mod}
 return Number(d[12])===check(12,w1)&&Number(d[13])===check(13,w2)
}
const DOCUMENTS=/(?<!\d)(?:\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{14}|\d{11})(?!\d)/g
export function findInboundDocument(messages){
 const msgs=(Array.isArray(messages)?messages:[]).filter(m=>m?.direction==='inbound'&&m.author==='contact'&&typeof m.text==='string')
 for(let i=msgs.length-1;i>=0;i--){
  const nums=[...new Set(Array.from(msgs[i].text.matchAll(DOCUMENTS),x=>digits(x[0])))]
  if(!nums.length)continue
  if(nums.length!==1)return {status:'multiple'}
  const num=nums[0],type=num.length===11?'cpf':num.length===14?'cnpj':null
  if(type&&(type==='cpf'?cpfValid(num):cnpjValid(num)))return {status:'valid',type,number:num}
  return {status:'invalid'}
 }
 return {status:'missing'}
}
export function scrubDocuments(t){return String(t||'').replace(DOCUMENTS,'[DOCUMENTO]')}
export function requiresPersonalLookup(history){
 return (Array.isArray(history)?history:[]).filter(m=>m?.direction==='inbound'&&m.author==='contact').slice(-6).some(m=>
  /(?:ap[oó]lic|seguro[s]? (?:eu tenho|tenho|contratad)|seguro[s]? em meu nome|minha[s]? parcela|meu[s]? boleto|meus? pagamentos?|meus? seguros?|minhas? ap[oó]lices?|venciment|fatura|pagamento|cobran[cç]a|carteirinha|plano[s]? em meu nome|meus? contratos?)/i.test(m.text||''))
}
export function handoffDepartment(history){
 const text=(Array.isArray(history)?history:[]).slice(-6).map(m=>m?.text||'').join(' ').toLowerCase()
 if(/sa[uú]de|odont|benefici[aá]r|dependente|inclus[aã]o|plano de sa[uú]de/.test(text))return 'beneficios'
 if(/auto|autom[oó]vel|residencial|frota|patrimonial|sinistro|inc[eê]ndio/.test(text))return 'patrimonio'
 return 'comercial'
}


/** Interpretar prova apenas quando a última resposta da Clara explicitamente a pediu.
 * Nunca armazenar ou remeter nascimento/CEP ao modelo de linguagem.
 */
export function extractVerificationProof(messages,documentType) {
 const list=Array.isArray(messages)?messages:[]
 const latest=list.at(-1)
 if(!latest||latest.direction!=='inbound'||latest.author!=='contact'||typeof latest.text!=='string')return null
 const question=[...list.slice(0,-1)].reverse().find(m=>m?.direction==='outbound'&&m?.author==='agent'&&typeof m.text==='string')
 if(!question)return null
 const previous=question.text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 const last=latest.text.trim()
 if(documentType==='cpf'&&previous.includes('data de nascimento')){
   const iso=last.match(/(?:^|\D)((?:19|20)\d{2})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/)
   const br=last.match(/(?:^|\D)(\d{1,2})[-/.](\d{1,2})[-/.]((?:19|20)\d{2})(?:\D|$)/)
   const compact=last.match(/^\D*(\d{2})(\d{2})((?:19|20)\d{2})\D*$/)
   let year,month,day
   if(iso){[,year,month,day]=iso}
   else if(br||compact){const x=br||compact;day=x[1];month=x[2];year=x[3]}
   if(year){
     const y=+year,m=+month,d=+day,dt=new Date(Date.UTC(y,m-1,d))
     if(y>=1900&&dt.getUTCFullYear()===y&&dt.getUTCMonth()+1===m&&dt.getUTCDate()===d&&dt<=new Date())
       return {birth_date:[year,String(m).padStart(2,'0'),String(d).padStart(2,'0')].join('-')}
   }
 }
 if(documentType==='cnpj'&&/\bcep\b/.test(previous)){
   const match=last.match(/(?:^|\D)(\d{5})-?(\d{3})(?:\D|$)/)
   if(match)return {cep:match[1]+match[2]}
 }
 return null
}
/**
 * Somente reconsulta ao Junior no MESMO protocolo: recupera uma prova que
 * o cliente respondeu à pergunta documental da Clara. Não é autenticação
 * local, nem é enviada ao modelo: o Junior precisa retornar "verified"
 * novamente. Nunca parear prova anterior com um documento novo.
 */
export function priorVerificationProof(messages,document){
 const list=Array.isArray(messages)?messages:[]
 if(document?.status!=='valid'||!['cpf','cnpj'].includes(document.type))return null
 for(let i=list.length-1;i>0;i--){
  const item=list[i]
  if(item?.direction!=='inbound'||item.author!=='contact'||typeof item.text!=='string')continue
  const prior=[...list.slice(0,i)].reverse().find(m=>
   m?.direction==='outbound'&&m.author==='agent'&&typeof m.text==='string')
  if(!prior)continue
  const p=prior.text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  if(document.type==='cpf'&&!/data de nascimento do titular|sua data de nascimento/.test(p))continue
  if(document.type==='cnpj'&&!/\bcep\b/.test(p))continue
  const candidate=extractVerificationProof(list.slice(0,i+1),document.type)
  if(!candidate)continue
  const paired=findInboundDocument(list.slice(0,i+1))
  if(paired.status!=='valid'||paired.number!==document.number)return null
  return candidate
 }
 return null
}

export function scrubVerificationProof(text){
 return String(text||'')
 .replace(/(?<!\d)(?:19|20)\d{2}[-/.]\d{1,2}[-/.]\d{1,2}(?!\d)/g,'[DATA DE VERIFICACAO]')
 .replace(/(?<!\d)\d{1,2}[-/.]\d{1,2}[-/.](?:19|20)\d{2}(?!\d)/g,'[DATA DE VERIFICACAO]')
 .replace(/(?<!\d)(?:0[1-9]|[12]\d|3[01])(?:0[1-9]|1[0-2])(?:19|20)\d{2}(?!\d)/g,'[DATA DE VERIFICACAO]')
 .replace(/(?<!\d)\d{5}-?\d{3}(?!\d)/g,'[CEP DE VERIFICACAO]')
}
