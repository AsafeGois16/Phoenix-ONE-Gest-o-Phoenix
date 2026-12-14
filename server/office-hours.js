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

// Expediente extraordinário autorizado para o fim de ano de 2026.
// 26/12/2026 é sábado, mas a equipe funcionará excepcionalmente.
// null = fechado o dia inteiro.
const SPECIAL_HOURS_2026=Object.freeze({
 '2026-12-24':[OPEN_MINUTES,12*60],
 '2026-12-26':[OPEN_MINUTES,CLOSE_MINUTES],
 '2026-12-30':[OPEN_MINUTES,12*60],
 '2026-12-31':null
})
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
// O fechamento configurado manualmente tem prioridade; exceções de abertura
// podem funcionar mesmo aos sábados, mas não anulam feriados legais.
function businessWindow(day,closures,overrides=[]){
 const manual=Array.isArray(overrides)?overrides.find(x=>x?.date===day):null
 if(manual?.type==='closed')return null
 if(manual?.type==='open'){
  const time=s=>typeof s==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)?
   Number(s.slice(0,2))*60+Number(s.slice(3)):null
  const from=time(manual.start),to=time(manual.end)
  if(from!==null&&to!==null&&from<to)return [from,to]
 }
 if(closures.has(day))return null
 if(Object.prototype.hasOwnProperty.call(SPECIAL_HOURS_2026,day))return SPECIAL_HOURS_2026[day]
 return isBusinessDay(day,closures)?[OPEN_MINUTES,CLOSE_MINUTES]:null
}
function humanDate(day){
 const d=utcDay(...day.split('-').map(Number))
 const weekday=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'long'}).format(d)
 return weekday+' ('+day.slice(8,10)+'/'+day.slice(5,7)+'/'+day.slice(0,4)+')'
}
/**
 * Feriados e recessos adicionais só se aplicam se a Phoenix os configurar:
 * PHOENIX_ONE_CLOSED_DATES='2027-01-02,2027-02-15..2027-02-16'
 * Ponto facultativo de órgão público não significa fechamento da corretora.
 */
function scheduleForLocal(local,closedDates='',overrides=[]){
 const closed=extraClosedDates(closedDates)
 const window=businessWindow(local.date,closed,overrides)
 const open=Boolean(window&&local.minutes>=window[0]&&local.minutes<window[1])
 if(open)return {open:true,next:null,reason:null}
 const reason=!window?'dia_nao_util':'fora_do_horario'
 let next=window&&local.minutes<window[0]?local.date:addDays(local.date,1)
 for(let tries=0;tries<370&&!businessWindow(next,closed,overrides);tries++)next=addDays(next,1)
 const nextWindow=businessWindow(next,closed,overrides)
 const start=nextWindow?nextWindow[0]:OPEN_MINUTES
 return {open:false,reason,next,nextStart:pad(Math.floor(start/60))+':'+pad(start%60),
  formattedNext:humanDate(next)}
}
export function humanSupportSchedule(now=new Date(),closedDates='',overrides=[]){
 return scheduleForLocal(localParts(now),closedDates,overrides)
}
/** Simulação determinística no horário de São Paulo, sem depender do fuso do navegador. */
export function humanSupportScheduleAt(day,time,closedDates='',overrides=[]){
 const validDay=/^\d{4}-\d{2}-\d{2}$/.test(day)&&toISO(utcDay(...day.split('-').map(Number)))===day
 const validTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
 if(!validDay||!validTime)throw new Error('invalid_office_calendar_input')
 return scheduleForLocal({date:day,minutes:Number(time.slice(0,2))*60+Number(time.slice(3))},closedDates,overrides)
}
const FIXED_HOLIDAY_NAMES=Object.freeze({
 '01-01':'Confraternização Universal',
 '04-21':'Tiradentes',
 '05-01':'Dia do Trabalho',
 '07-09':'Revolução Constitucionalista (SP)',
 '09-07':'Independência do Brasil',
 '10-12':'Nossa Senhora Aparecida',
 '11-02':'Finados',
 '11-15':'Proclamação da República',
 '11-20':'Consciência Negra',
 '12-08':'Aniversário de Guarulhos',
 '12-25':'Natal'
})
const SPECIAL_LABELS_2026=Object.freeze({
 '2026-12-24':'Véspera de Natal · meio período',
 '2026-12-26':'Abertura extraordinária (sábado)',
 '2026-12-30':'Expediente reduzido',
 '2026-12-31':'Recesso de Ano-Novo'
})
function dayHolidayName(day){
 const fixed=FIXED_HOLIDAY_NAMES[day.slice(5)]
 if(fixed)return fixed
 const easterDay=easter(Number(day.slice(0,4)))
 if(day===addDays(easterDay,-2))return 'Sexta-feira Santa'
 if(day===addDays(easterDay,60))return 'Corpus Christi'
 return ''
}
const printableWindow=window=>window?pad(Math.floor(window[0]/60))+':'+pad(window[0]%60)+'–'+pad(Math.floor(window[1]/60))+':'+pad(window[1]%60):null
export function officeDayInfo(day,closedDates='',overrides=[]){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||toISO(utcDay(...day.split('-').map(Number)))!==day)
  throw new Error('invalid_office_calendar_input')
 const closed=extraClosedDates(closedDates)
 const special=Object.prototype.hasOwnProperty.call(SPECIAL_HOURS_2026,day)
 const manual=Array.isArray(overrides)?overrides.find(x=>x?.date===day):null
 const window=businessWindow(day,closed,overrides)
 const holiday=dayHolidayName(day)
 const weekend=[0,6].includes(utcDay(...day.split('-').map(Number)).getUTCDay())
 const kind=manual?(window?'especial':'recesso'):
  closed.has(day)?'recesso':
  special?(window?'especial':'recesso'):
  holiday?'feriado':
  weekend?'fim_de_semana':'normal'
 const label=manual?.label||(closed.has(day)?'Fechamento programado':
  special?SPECIAL_LABELS_2026[day]:
  holiday|| (weekend?'Fim de semana':'Expediente regular'))
 return {date:day,kind,label,managed:!!manual,hours:printableWindow(window),
  open:Boolean(window),start:window?pad(Math.floor(window[0]/60))+':'+pad(window[0]%60):null,
  end:window?pad(Math.floor(window[1]/60))+':'+pad(window[1]%60):null}
}
export function officeMonthInfo(year,month,closedDates='',overrides=[]){
 if(!Number.isInteger(year)||year<2025||year>2035||!Number.isInteger(month)||month<1||month>12)
  throw new Error('invalid_office_calendar_input')
 const total=new Date(Date.UTC(year,month,0)).getUTCDate()
 return Array.from({length:total},(_,i)=>officeDayInfo(iso(year,month,i+1),closedDates,overrides))
}
export function outOfHoursHumanNotice(schedule){
 return 'Nosso atendimento humano está fora do expediente neste momento. A continuidade pela equipe responsável está prevista a partir de '+schedule.formattedNext+', às '+schedule.nextStart.replace(':','h')+', conforme a fila de atendimento. O expediente regular é de segunda a sexta-feira, das 08h30 às 17h30, com exceções em feriados, recessos e horários especiais.'
}
export function simulateAttendanceHandoff({date,time,department='backoffice',agent='clara'},closedDates='',overrides=[]){
 const labels={backoffice:'Backoffice',beneficios:'Benefícios',patrimonio:'Auto/RE'}
 if(!Object.prototype.hasOwnProperty.call(labels,department)||!['clara','murilo'].includes(agent))
  throw new Error('invalid_office_calendar_input')
 const schedule=humanSupportScheduleAt(date,time,closedDates,overrides)
 const base='Recebi as informações da sua solicitação. Vou solicitar o encaminhamento à equipe de '+labels[department]+' para a continuidade do atendimento.'
 return {agent,department,schedule,reply:schedule.open?base:base+'\n\n'+outOfHoursHumanNotice(schedule)}
}
/**
 * Só adiciona aviso no FINAL da triagem, quando há handoff humano.
 * Mantém departamento, resumo, consenso, protocolo e payload intactos.
 */
export function withOutOfHoursHandoffNotice(payload,now=new Date(),closedDates='',overrides=[]){
 if(payload?.humanHandoff!==true||!payload?.handoff)return payload
 const schedule=humanSupportSchedule(now,closedDates,overrides)
 if(schedule.open)return payload
 const current=String(payload.reply||'').trim()
 if(/pr[oó]ximo dia [uú]til|pr[oó]ximo expediente|fora do expediente/i.test(current))return payload
 const suffix=outOfHoursHumanNotice(schedule)
 return {...payload,reply:current?current+'\n\n'+suffix:suffix}
}
