/**
 * Calendário do atendimento humano da Phoenix Insurance (Guarulhos/SP).
 * A triagem automática permanece disponível fora do horário comercial.
 * Não confirma nem executa tickets: apenas contextualiza a proposta de handoff.
 */
export const PHOENIX_TIME_ZONE='America/Sao_Paulo'
const OPEN_MINUTES=8*60+30
const CLOSE_MINUTES=17*60+30
// Feriados fixos nacionais, estadual SP (09/07) e municipal Guarulhos (08/12).
const FIXED_HOLIDAYS=new Set([
 '01-01','04-21','05-01','07-09','09-07','10-12',
 '11-02','11-15','11-20','12-08','12-25'
])
const pad=n=>String(n).padStart(2,'0')
const iso=(year,month,day)=>year+'-'+pad(month)+'-'+pad(day)
const utcDay=(year,month,day)=>new Date(Date.UTC(year,month-1,day,12))
const toISO=date=>iso(date.getUTCFullYear(),date.getUTCMonth()+1,date.getUTCDate())
const addDays=(day,offset)=>{
 const d=utcDay(...day.split('-').map(Number))
 d.setUTCDate(d.getUTCDate()+offset)
 return toISO(d)
}
function easter(year){
 // Algoritmo gregoriano de Meeus/Jones/Butcher.
 const a=year%19,b=Math.floor(year/100),c=year%100
 const d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3)
 const h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4
 const l=(32+2*e+2*i-h-k+700)%7,m=Math.floor((a+11*h+22*l)/451)
 const month=Math.floor((h+l-7*m+114)/31),day=(h+l-7*m+114)%31+1
 return iso(year,month,day)
}
function localParts(now){
 const fmt=new Intl.DateTimeFormat('en-US',{timeZone:PHOENIX_TIME_ZONE,
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 const values=Object.fromEntries(fmt.formatToParts(now).map(p=>[p.type,p.value]))
 return {date:values.year+'-'+values.month+'-'+values.day,
  minutes:Number(values.hour)*60+Number(values.minute)}
}
function extraClosedDates(value){
 const days=new Set()
 for(const raw of String(value||'').split(/[;,]/)){
  const match=raw.trim().match(/^(\d{4}-\d{2}-\d{2})(?:\.\.(\d{4}-\d{2}-\d{2}))?$/)
  if(!match)continue
  const from=match[1],to=match[2]||from
  if(to<from)continue
  for(let day=from,i=0;day<=to&&i<370;day=addDays(day,1),i++)days.add(day)
 }
 return days
}
function isHoliday(day,closures){
 if(closures.has(day))return true
 const year=Number(day.slice(0,4))
 if(FIXED_HOLIDAYS.has(day.slice(5)))return true
 const pascoa=easter(year)
 // Sexta-feira Santa e Corpus Christi: feriados religiosos de Guarulhos.
 return day===addDays(pascoa,-2)||day===addDays(pascoa,60)
}
function isBusinessDay(day,closures){
 const dow=utcDay(...day.split('-').map(Number)).getUTCDay()
 return dow!==0&&dow!==6&&!isHoliday(day,closures)
}
function humanDate(day){
 const d=utcDay(...day.split('-').map(Number))
 const weekday=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'long'}).format(d)
 return weekday+' ('+day.slice(8,10)+'/'+day.slice(5,7)+'/'+day.slice(0,4)+')'
}
/**
 * Feriados e recessos adicionais só se aplicam se a Phoenix os configurar:
 * PHOENIX_ONE_CLOSED_DATES='2026-12-24,2026-12-31..2027-01-03'
 * Ponto facultativo de órgão público não significa fechamento da corretora.
 */
export function humanSupportSchedule(now=new Date(),closedDates=''){
 const local=localParts(now),closed=extraClosedDates(closedDates)
 const business=isBusinessDay(local.date,closed)
 const open=business&&local.minutes>=OPEN_MINUTES&&local.minutes<CLOSE_MINUTES
 if(open)return {open:true,next:null,reason:null}
 const reason=!business?'dia_nao_util':'fora_do_horario'
 let next=business&&local.minutes<OPEN_MINUTES?local.date:addDays(local.date,1)
 for(let tries=0;tries<370&&!isBusinessDay(next,closed);tries++)next=addDays(next,1)
 return {open:false,reason,next,formattedNext:humanDate(next)}
}
/**
 * Só adiciona aviso no FINAL da triagem, quando há handoff humano.
 * Mantém departamento, resumo, consenso, protocolo e payload intactos.
 */
export function withOutOfHoursHandoffNotice(payload,now=new Date(),closedDates=''){
 if(payload?.humanHandoff!==true||!payload?.handoff)return payload
 const schedule=humanSupportSchedule(now,closedDates)
 if(schedule.open)return payload
 const current=String(payload.reply||'').trim()
 if(/pr[oó]ximo dia [uú]til|pr[oó]ximo expediente|fora do expediente/i.test(current))return payload
 const suffix='Nosso atendimento humano funciona de segunda a sexta-feira, das 08h30 às 17h30, exceto feriados e recessos. Como estamos fora do expediente, a continuidade pela equipe responsável está prevista a partir de '+schedule.formattedNext+', às 08h30, conforme a fila de atendimento.'
 return {...payload,reply:current?current+'\n\n'+suffix:suffix}
}
