import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {
 officeDayInfo,officeMonthInfo,humanSupportScheduleAt,
 simulateAttendanceHandoff,withOutOfHoursHandoffNotice
} from '../server/office-hours.js'
const at=s=>new Date(s+'-03:00')

test('calendário de dezembro 2026 contém os 31 dias e as exceções da Phoenix',()=>{
 const days=officeMonthInfo(2026,12)
 assert.equal(days.length,31)
 assert.deepEqual(days[0].date,'2026-12-01')
 assert.deepEqual(days.at(-1).date,'2026-12-31')
 const events=Object.fromEntries(days.map(d=>[d.date,d]))
 assert.equal(events['2026-12-08'].kind,'feriado')
 assert.equal(events['2026-12-24'].kind,'especial')
 assert.equal(events['2026-12-24'].hours,'08:30–12:00')
 assert.equal(events['2026-12-25'].kind,'feriado')
 assert.equal(events['2026-12-26'].kind,'especial')
 assert.equal(events['2026-12-26'].hours,'08:30–17:30')
 assert.equal(events['2026-12-30'].kind,'especial')
 assert.equal(events['2026-12-30'].hours,'08:30–12:00')
 assert.equal(events['2026-12-31'].kind,'recesso')
 assert.equal(events['2026-12-31'].open,false)
})

test('simulador 24/12 após 12h anuncia retorno em 26/12 às 08h30',()=>{
 const preview=simulateAttendanceHandoff({date:'2026-12-24',time:'13:00',agent:'clara',department:'backoffice'})
 assert.equal(preview.schedule.open,false)
 assert.equal(preview.schedule.next,'2026-12-26')
 assert.match(preview.reply,/Backoffice/)
 assert.match(preview.reply,/sábado \(26\/12\/2026\), às 08h30/)
 assert.doesNotMatch(preview.reply,/Junior|ticket aberto|solicitação registrada no sistema/i)
})

test('simulador 25/12 volta sábado excepcional e sábado em expediente fica disponível',()=>{
 const p=simulateAttendanceHandoff({date:'2026-12-25',time:'10:00',agent:'murilo',department:'patrimonio'})
 assert.equal(p.schedule.next,'2026-12-26')
 assert.match(p.reply,/Auto\/RE/)
 assert.match(p.reply,/08h30/)
 const open=simulateAttendanceHandoff({date:'2026-12-26',time:'10:00',agent:'murilo',department:'patrimonio'})
 assert.equal(open.schedule.open,true)
 assert.doesNotMatch(open.reply,/fora do expediente/)
})

test('simulador 30/12 após 12h e 31/12 anuncia retorno 04/01',()=>{
 for(const date of ['2026-12-30','2026-12-31','2027-01-01','2027-01-02','2027-01-03']){
  const p=simulateAttendanceHandoff({date,time:'14:00',department:'beneficios',agent:'clara'})
  assert.equal(p.schedule.next,'2027-01-04')
  assert.match(p.reply,/segunda-feira \(04\/01\/2027\), às 08h30/)
 }
 assert.equal(humanSupportScheduleAt('2026-12-30','11:59').open,true)
 assert.equal(humanSupportScheduleAt('2026-12-30','12:00').open,false)
 assert.equal(humanSupportScheduleAt('2027-01-04','08:30').open,true)
})

test('mesmo aviso no simulador e no backend sem execução de handoff',()=>{
 const inputs={date:'2026-12-24',time:'13:00',agent:'clara',department:'backoffice'}
 const preview=simulateAttendanceHandoff(inputs)
 const backend=withOutOfHoursHandoffNotice({
  agent:'clara',reply:'Recebi as informações da sua solicitação. Vou solicitar o encaminhamento à equipe de Backoffice para a continuidade do atendimento.',
  humanHandoff:true,handoff:{department:'backoffice',reason:'Teste',summary:'Teste'}
 },at('2026-12-24T13:00:00'))
 assert.equal(preview.reply,backend.reply)
})

test('fechamentos adicionais e feriados são refletidos no calendário',()=>{
 const d=officeDayInfo('2027-01-04','2027-01-04')
 assert.equal(d.kind,'recesso')
 assert.equal(d.open,false)
 assert.equal(humanSupportScheduleAt('2027-01-02','10:00','2027-01-04').next,'2027-01-05')
})

test('datas inválidas e departamentos não configurados são rejeitados',()=>{
 assert.throws(()=>officeMonthInfo(2040,12),/invalid_office_calendar_input/)
 assert.throws(()=>officeDayInfo('2026-02-30'),/invalid_office_calendar_input/)
 assert.throws(()=>humanSupportScheduleAt('2026-12-24','99:00'),/invalid_office_calendar_input/)
 assert.throws(()=>simulateAttendanceHandoff({date:'2026-12-24',time:'11:00',agent:'clara',department:'qualquer'}),/invalid_office_calendar_input/)
})

test('painel é acessível no menu e continua atrás do login existente',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8')
 const operations=readFileSync(new URL('../src/Operations.jsx',import.meta.url),'utf8')
 assert.match(app,/\['calendar','Calendário de Atendimento',CalendarDays\]/)
 assert.match(operations,/if\(page==='calendar'\)return <AttendanceCalendar session=\{session\} role=\{data.role\}\/>/)
 assert.ok(operations.indexOf("if(page==='calendar')")>operations.indexOf("if(!session)return"))
})
