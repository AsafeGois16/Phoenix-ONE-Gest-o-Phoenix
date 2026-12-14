import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {
 humanSupportScheduleAt,officeDayInfo,officeMonthInfo,
 simulateAttendanceHandoff,withOutOfHoursHandoffNotice
} from '../server/office-hours.js'
import {readOfficeCalendarOverrides} from '../server/remote-office-calendar.js'
const sp=date=>new Date(date+'-03:00')
const calendar=[
 {date:'2026-12-26',type:'closed',start:null,end:null,label:'Fechamento adicional'},
 {date:'2026-12-27',type:'open',start:'09:00',end:'13:00',label:'Plantão excepcional de domingo'},
 {date:'2026-12-30',type:'open',start:'08:30',end:'11:00',label:'Reunião interna antecipada'},
 {date:'2027-01-04',type:'closed',start:null,end:null,label:'Recesso adicional'}
]
test('exceções administrativas prevalecem sobre especiais hardcoded',()=>{
 const day=officeDayInfo('2026-12-26','',calendar)
 assert.equal(day.kind,'recesso');assert.equal(day.open,false);assert.equal(day.managed,true)
 assert.equal(day.label,'Fechamento adicional')
 const sunday=officeDayInfo('2026-12-27','',calendar)
 assert.equal(sunday.kind,'especial')
 assert.equal(sunday.hours,'09:00–13:00')
 assert.equal(sunday.label,'Plantão excepcional de domingo')
 assert.equal(officeMonthInfo(2026,12,'',calendar).find(x=>x.date==='2026-12-30').hours,'08:30–11:00')
})
test('24/12 encerrado às 12h retorna domingo 27, pois sábado 26 foi fechado',()=>{
 const p=simulateAttendanceHandoff({date:'2026-12-24',time:'13:00'},'',calendar)
 assert.equal(p.schedule.next,'2026-12-27')
 assert.equal(p.schedule.nextStart,'09:00')
 assert.match(p.reply,/domingo \(27\/12\/2026\), às 09h00/)
})
test('feriado ou fim de semana podem ser abertos por administrador',()=>{
 const x=[{date:'2026-12-25',type:'open',start:'10:00',end:'14:00',label:'Plantão Natal'}]
 assert.equal(humanSupportScheduleAt('2026-12-25','10:00','',x).open,true)
})
test('meio expediente editado muda retorno da mesma data',()=>{
 assert.equal(humanSupportScheduleAt('2026-12-30','11:01','',calendar).next,'2027-01-05')
})
test('exceções remotas não afetam rotas, consentimento ou resumo',()=>{
 const p={agent:'clara',reply:'Encaminho ao Backoffice.',humanHandoff:true,
 handoff:{department:'backoffice',reason:'Cliente pediu Amanda',summary:'Preferência nominal'}
 }
 const v=withOutOfHoursHandoffNotice(p,sp('2026-12-24T12:05:00'),'',calendar)
 assert.equal(v.handoff,p.handoff)
 assert.equal(v.agent,'clara')
 assert.match(v.reply,/domingo \(27\/12\/2026\), às 09h00/)
})
test('feriados e recessos que não foram editados continuam no padrão',()=>{
 assert.equal(officeDayInfo('2026-12-08','',calendar).kind,'feriado')
 assert.equal(humanSupportScheduleAt('2026-12-19','12:00','',calendar).next,'2026-12-21')
})
test('consulta remota aceita apenas formato seguro e nenhuma informação pessoal',async()=>{
 const result=await readOfficeCalendarOverrides({
  baseUrl:'https://cxyxrhmpjehrqhwihxul.supabase.co',
  fetcher:async (url,init)=>{assert.match(url,/functions\/v1\/phoenix-one-calendar/);assert.equal(init.method,'GET');return {ok:true,json:async()=>({overrides:calendar})}},
  cacheEnabled:false
 })
 assert.deepEqual(result,calendar)
 const bad=await readOfficeCalendarOverrides({baseUrl:'http://localhost:3000',cacheEnabled:false,
  fetcher:()=>{throw Error('not expected')}})
 assert.equal(bad,null)
})
test('falha da consulta não vira calendário vazio',async()=>{
 const result=await readOfficeCalendarOverrides({baseUrl:'https://cxyxrhmpjehrqhwihxul.supabase.co',
  cacheEnabled:false,fetcher:async()=>({ok:false})})
 assert.equal(result,null)
})
test('front end só disponibiliza editor com sessão autenticada e papel',()=>{
 const operations=readFileSync(new URL('../src/Operations.jsx',import.meta.url),'utf8')
 const editor=readFileSync(new URL('../src/AttendanceCalendarEditor.jsx',import.meta.url),'utf8')
 const view=readFileSync(new URL('../src/AttendanceCalendar.jsx',import.meta.url),'utf8')
 const responder=readFileSync(new URL('../api/v1/conversations/respond.js',import.meta.url),'utf8')
 assert.match(operations,/if\(page==='calendar'\)return <AttendanceCalendar session={session} role={data.role}\/>/)
 assert.ok(operations.indexOf("if(!session)return")<operations.indexOf("if(page==='calendar')"))
 assert.match(editor,/canEdit=\['owner','admin'\]/)
 assert.match(editor,/Authorization:'Bearer '\+session.access_token/)
 assert.match(view,/simulateAttendanceHandoff\(\{date:day,time,department,agent\},'',overrides\)/)
 assert.match(responder,/readOfficeCalendarOverrides\(\)/)
})
