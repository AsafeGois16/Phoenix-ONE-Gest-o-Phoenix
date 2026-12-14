import React,{useEffect,useMemo,useState} from 'react'
import {CalendarDays,Clock3,ChevronLeft,ChevronRight,CheckCircle2,Info,MessageCircle,ShieldCheck,Copy,RefreshCcw,ArrowRight,Users2,Headphones,CalendarClock} from 'lucide-react'
import {officeMonthInfo,officeDayInfo,simulateAttendanceHandoff,PHOENIX_TIME_ZONE} from '../server/office-hours.js'
import './attendance-calendar.css'
import AttendanceCalendarEditor from './AttendanceCalendarEditor.jsx'

const DAYS=['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']
const DEPARTMENTS=[{value:'backoffice',label:'Backoffice'},{value:'beneficios',label:'Benefícios'},{value:'patrimonio',label:'Auto/RE'}]
const PRESETS=[
 {label:'24/12 · após 12h',date:'2026-12-24',time:'13:00'},
 {label:'Natal · 25/12',date:'2026-12-25',time:'10:00'},
 {label:'Sábado aberto · 26/12',date:'2026-12-26',time:'10:00'},
 {label:'30/12 · após 12h',date:'2026-12-30',time:'13:00'},
 {label:'Recesso · 31/12',date:'2026-12-31',time:'15:00'},
 {label:'Retorno · 04/01',date:'2027-01-04',time:'09:00'}
]
function dateTodayInPhoenix(){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:PHOENIX_TIME_ZONE,
  year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  .formatToParts(new Date())
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]))
 return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute}
}
const niceDate=day=>{
 const [y,m,d]=day.split('-').map(Number)
 return new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(new Date(Date.UTC(y,m-1,d,12)))
}
const titleMonth=(year,month)=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(Date.UTC(year,month-1,1,12)))
const shortDate=day=>day.slice(8,10)+'/'+day.slice(5,7)+'/'+day.slice(0,4)
const dateMonth=day=>day.slice(0,7)
function changedMonth(current,delta){
 const [y,m]=current.split('-').map(Number)
 const date=new Date(Date.UTC(y,m-1+delta,1,12))
 const next=date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0')
 return date.getUTCFullYear()<2025||date.getUTCFullYear()>2035?current:next
}
function displayHour(hour){return hour?hour.replace(':','h'):'—'}
function changeDay(setSelected,setMonth,day){
 setSelected(day)
 setMonth(dateMonth(day))
}
export default function AttendanceCalendar({session,role}){
 const [initial]=useState(dateTodayInPhoenix)
 const [day,setDay]=useState(initial.date)
 const [time,setTime]=useState(initial.time)
 const [monthCursor,setMonthCursor]=useState(dateMonth(initial.date))
 const [department,setDepartment]=useState('backoffice')
 const [agent,setAgent]=useState('clara')
 const [copied,setCopied]=useState(false)
 const [overrides,setOverrides]=useState([])
 const [calendarState,setCalendarState]=useState('loading')
 const [calendarError,setCalendarError]=useState('')
 const calendarUrl=import.meta.env.VITE_SUPABASE_URL?import.meta.env.VITE_SUPABASE_URL+'/functions/v1/phoenix-one-calendar':''
 const reloadCalendar=async()=>{
  setCalendarState('loading');setCalendarError('')
  try{
   if(!calendarUrl)throw Error('calendar_url_unavailable')
   const response=await fetch(calendarUrl,{method:'GET',cache:'no-store',headers:{accept:'application/json',apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,Authorization:'Bearer '+session.access_token}})
   if(!response.ok)throw Error('calendar_query_unavailable')
   const json=await response.json()
   if(!Array.isArray(json.overrides))throw Error('calendar_invalid_response')
   setOverrides(json.overrides);setCalendarState('ready')
  }catch{
   setCalendarState('error');setCalendarError('Não foi possível consultar o calendário administrativo. O simulador apresenta apenas a programação padrão até reconectar.')
  }
 }
 useEffect(()=>{reloadCalendar()},[])
 const [year,month]=monthCursor.split('-').map(Number)
 const days=useMemo(()=>officeMonthInfo(year,month,'',overrides),[year,month,overrides])
 const selectedInfo=useMemo(()=>officeDayInfo(day,'',overrides),[day,overrides])
 const simulation=useMemo(()=>simulateAttendanceHandoff({date:day,time,department,agent},'',overrides),[day,time,department,agent,overrides])
 const notable=days.filter(item=>!['normal','fim_de_semana'].includes(item.kind))
 const startOffset=(new Date(Date.UTC(year,month-1,1,12)).getUTCDay()+6)%7
 const output=simulation.reply
 const schedule=simulation.schedule
 const setPreset=p=>{changeDay(setDay,setMonth,p.date);setTime(p.time);setCopied(false)}
 const moveMonth=delta=>{
  const next=changedMonth(monthCursor,delta)
  if(next!==monthCursor){setMonthCursor(next);setDay(next+'-01');setCopied(false)}
 }
 const doCopy=async()=>{
  try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(output);setCopied(true)}}catch{setCopied(false)}
 }
 return <div className="ac-root">
  <section className="ac-hero">
   <div className="ac-hero-copy">
    <div className="ac-overline"><CalendarDays size={15}/> CONTROLE DE ATENDIMENTO</div>
    <h2>Um atendimento que continua,<br/><span>mesmo fora do expediente.</span></h2>
    <p>Visualize o calendário da Phoenix e simule como Clara ou Murilo informam o próximo expediente ao concluir a triagem.</p>
    <div className="ac-hero-tags"><span><CheckCircle2 size={15}/> Regras publicadas</span><span><Clock3 size={15}/> Horário de Brasília</span></div>
   </div>
   <div className="ac-hero-icon"><CalendarClock size={86} strokeWidth={1}/></div>
  </section>
  <div className={'ac-calendar-state '+(calendarState==='error'?'error':calendarState==='ready'?'ready':'loading')}>
    {calendarState==='ready'?<><CheckCircle2 size={17}/> Exceções administrativas sincronizadas com o banco do Phoenix ONE</>:
     calendarState==='loading'?<><RefreshCcw size={17}/> Consultando exceções administrativas…</>:
     <><Info size={17}/><span>{calendarError}</span><button type="button" onClick={reloadCalendar}>Tentar novamente</button></>}
   </div>
  <div className="ac-summary">
   <article><div className="ac-summary-icon auto"><MessageCircle size={21}/></div><div><span>Triagem por IA</span><strong>Fora do expediente</strong><small>Clara e Murilo · conforme o canal habilitado</small></div></article>
   <article><div className="ac-summary-icon human"><Headphones size={21}/></div><div><span>Equipe humana</span><strong>08h30 às 17h30</strong><small>Segunda a sexta · exceto exceções</small></div></article>
   <article><div className="ac-summary-icon geo"><CalendarDays size={21}/></div><div><span>Base do calendário</span><strong>Guarulhos · SP</strong><small>Feriados nacionais, estaduais e municipais</small></div></article>
  </div>
  <div className="ac-content">
   <section className="ac-panel ac-month-panel">
    <div className="ac-panel-top">
     <div><span className="ac-kicker">VISÃO MENSAL</span><h3>Calendário de atendimento</h3><p>Selecione um dia para simular o encaminhamento.</p></div>
     <div className="ac-month-actions"><button type="button" aria-label="Mês anterior" onClick={()=>moveMonth(-1)}><ChevronLeft size={18}/></button><strong>{titleMonth(year,month)}</strong><button type="button" aria-label="Próximo mês" onClick={()=>moveMonth(1)}><ChevronRight size={18}/></button></div>
    </div>
    <div className="ac-calendar" role="group" aria-label={'Calendário de '+titleMonth(year,month)}>
     {DAYS.map(item=><div className="ac-weekday" key={item}>{item}</div>)}
     {Array.from({length:startOffset},(_,i)=><div className="ac-empty" aria-hidden="true" key={'empty-'+i}/>)}
     {days.map(info=><button type="button" key={info.date} title={info.label+(info.hours?' · '+info.hours:' · Fechado')}
      aria-pressed={info.date===day}
      className={'ac-day '+info.kind+(info.date===day?' selected':'')+(info.date===initial.date?' today':'')}
      onClick={()=>{setDay(info.date);setCopied(false)}}>
       <span className="ac-day-number">{Number(info.date.slice(8))}</span>
       <small>{info.managed?'Editado':info.kind==='especial'?'Especial':info.kind==='feriado'?'Feriado':info.kind==='recesso'?'Fechado':info.kind==='fim_de_semana'?'—':info.hours?.endsWith('12:00')?'Até 12h':'Aberto'}</small>
      </button>)}
    </div>
    <div className="ac-legend"><span><i className="ac-dot normal"/>Normal</span><span><i className="ac-dot especial"/>Especial</span><span><i className="ac-dot feriado"/>Feriado</span><span><i className="ac-dot recesso"/>Fechado</span></div>
    <div className="ac-selected-day">
     <div className="ac-selected-head"><CalendarDays size={18}/><div><strong>{niceDate(day)}</strong><span>{selectedInfo.label}</span></div></div>
     <span className={'ac-selected-hours '+(selectedInfo.open?'is-open':'is-closed')}>{selectedInfo.open?selectedInfo.hours?.replace('–',' às ').replaceAll(':','h'):'Sem atendimento humano'}</span>
    </div>
    <div className="ac-events">
     <div className="ac-events-heading"><strong>Feriados e exceções do mês</strong><span>{notable.length} registro(s)</span></div>
     {notable.length?notable.map(event=><div className="ac-event" key={event.date}>
       <span className={'ac-event-date '+event.kind}>{event.date.slice(8,10)}</span>
       <div><strong>{event.label}</strong><small>{shortDate(event.date)} · {event.hours?event.hours.replace('–',' às ').replaceAll(':','h'):'Sem expediente humano'}</small></div>
      </div>):<div className="ac-no-events">Nenhum feriado ou horário especial previsto neste mês.</div>}
    </div>
   </section>
   <section className="ac-panel ac-simulation-panel">
    <div className="ac-panel-top">
     <div><span className="ac-kicker">SIMULADOR</span><h3>Prévia da mensagem ao cliente</h3><p>Escolha o momento e o departamento. Nenhuma mensagem será enviada.</p></div>
     <div className="ac-simulator-icon"><MessageCircle size={23}/></div>
    </div>
    <div className="ac-preset-head">Cenários rápidos de fim de ano</div>
    <div className="ac-presets">{PRESETS.map(p=><button type="button" className={p.date===day&&p.time===time?'active':''} key={p.label} onClick={()=>setPreset(p)}>{p.label}</button>)}</div>
    <div className="ac-form-grid">
     <label>Data<input type="date" min="2025-01-01" max="2035-12-31" value={day} onChange={e=>{if(e.target.value)changeDay(setDay,setMonth,e.target.value);setCopied(false)}}/></label>
     <label>Horário<input type="time" value={time} onChange={e=>{setTime(e.target.value);setCopied(false)}}/></label>
     <label>Agente<select value={agent} onChange={e=>setAgent(e.target.value)}><option value="clara">Clara · Concierge</option><option value="murilo">Murilo · Comercial</option></select></label>
     <label>Departamento<select value={department} onChange={e=>setDepartment(e.target.value)}>{DEPARTMENTS.map(d=><option value={d.value} key={d.value}>{d.label}</option>)}</select></label>
    </div>
    <div className={'ac-simulation-status '+(schedule.open?'online':'offline')}>
     <span className="ac-status-icon">{schedule.open?<CheckCircle2 size={18}/>:<Clock3 size={18}/>}</span>
     <div><strong>{schedule.open?'Equipe humana em horário de atendimento':'Fora do expediente humano'}</strong><span>{schedule.open?'A triagem pode seguir para a fila responsável.':'Próxima janela: '+schedule.formattedNext+' às '+displayHour(schedule.nextStart)}</span></div>
    </div>
    <div className="ac-chat-label"><span>PRÉVIA DO WHATSAPP</span><button type="button" onClick={doCopy} aria-label="Copiar mensagem" title="Copiar mensagem"><Copy size={15}/>{copied?'Copiado':'Copiar texto'}</button></div>
    <div className="ac-chat-frame">
     <div className="ac-chat-top"><span className="ac-chat-avatar">{agent==='clara'?'C':'M'}</span><div><strong>{agent==='clara'?'Clara':'Murilo'}</strong><small>Assistente virtual · Phoenix Insurance</small></div><ShieldCheck size={18}/></div>
     <div className="ac-chat-content"><div className="ac-chat-bubble">{output}<span className="ac-chat-hour">{time} <CheckCircle2 size={12}/></span></div></div>
    </div>
    <div className="ac-disclaimer"><Info size={17}/><p><strong>Simulação, não atendimento real.</strong> O texto inicial é ilustrativo; o aviso de expediente é gerado pela mesma lógica utilizada nas transferências do Phoenix ONE. O simulador não abre tickets, não envia WhatsApp e não confirma a aceitação pelo sistema de gestão.</p></div>
   </section>
  </div>
  <AttendanceCalendarEditor
   day={day} baseline={selectedInfo} override={overrides.find(o=>o.date===day)}
   session={session} role={role} apiUrl={calendarUrl}
   calendarState={calendarState} onChange={list=>{setOverrides(list);setCalendarState('ready');setCopied(false)}}
   onReload={reloadCalendar}
  />
  <div className="ac-footer"><Users2 size={18}/><span>Os horários especiais aprovados para 24, 26, 30 e 31 de dezembro de 2026 já estão refletidos. Administradores podem cadastrar fechamentos, aberturas e horários especiais nesta tela. As alterações são salvas no banco do Phoenix ONE e reutilizadas pelos agentes na continuidade de atendimentos.</span><ArrowRight size={16}/></div>
 </div>
}
