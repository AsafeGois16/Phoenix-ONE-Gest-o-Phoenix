import test from 'node:test'
import assert from 'node:assert/strict'
import {humanSupportSchedule,withOutOfHoursHandoffNotice} from '../server/office-hours.js'
const sp=date=>new Date(date+'-03:00')
test('segunda durante o expediente não altera triagem',()=>{
 assert.equal(humanSupportSchedule(sp('2026-12-14T11:56:00')).open,true)
})
test('sábado retorna próxima segunda-feira',()=>{
 const next=humanSupportSchedule(sp('2026-12-19T11:00:00'))
 assert.equal(next.next,'2026-12-21')
 assert.match(next.formattedNext,/segunda-feira/)
})
test('sexta 17h30 retorna próxima segunda-feira',()=>{
 assert.equal(humanSupportSchedule(sp('2026-12-18T17:30:00')).next,'2026-12-21')
})
test('Natal 2026 fechado; sábado 26 é expediente extraordinário',()=>{
 assert.equal(humanSupportSchedule(sp('2026-12-25T11:00:00')).next,'2026-12-26')
 assert.equal(humanSupportSchedule(sp('2026-12-26T08:29:00')).next,'2026-12-26')
 assert.equal(humanSupportSchedule(sp('2026-12-26T11:00:00')).open,true)
 assert.equal(humanSupportSchedule(sp('2026-12-26T17:30:00')).next,'2026-12-28')
})
test('24 de dezembro encerra às 12h e só retoma em 26/12',()=>{
 assert.equal(humanSupportSchedule(sp('2026-12-24T08:29:00')).next,'2026-12-24')
 assert.equal(humanSupportSchedule(sp('2026-12-24T11:59:00')).open,true)
 assert.equal(humanSupportSchedule(sp('2026-12-24T12:00:00')).open,false)
 assert.equal(humanSupportSchedule(sp('2026-12-24T12:00:00')).next,'2026-12-26')
 const p={agent:'clara',reply:'Encaminhamento solicitado.',humanHandoff:true,handoff:{department:'backoffice',reason:'Atendimento',summary:'Solicitação'}}
 const next=withOutOfHoursHandoffNotice(p,sp('2026-12-24T12:00:00'))
 assert.match(next.reply,/sábado \\(26\\/12\\/2026\\)/)
 assert.match(next.reply,/às 08h30/)
})
test('30/12 meio período, 31/12 folga; retorno 04/01/2027',()=>{
 assert.equal(humanSupportSchedule(sp('2026-12-30T11:59:00')).open,true)
 assert.equal(humanSupportSchedule(sp('2026-12-30T12:00:00')).next,'2027-01-04')
 assert.equal(humanSupportSchedule(sp('2026-12-31T11:00:00')).next,'2027-01-04')
 assert.equal(humanSupportSchedule(sp('2027-01-01T11:00:00')).next,'2027-01-04')
 assert.equal(humanSupportSchedule(sp('2027-01-02T11:00:00')).next,'2027-01-04')
 assert.equal(humanSupportSchedule(sp('2027-01-04T08:30:00')).open,true)
})
test('8 de dezembro é feriado municipal de Guarulhos',()=>{
 assert.equal(humanSupportSchedule(sp('2026-12-08T11:00:00')).next,'2026-12-09')
})
test('ponto facultativo municipal não fecha automaticamente a Phoenix',()=>{
 assert.equal(humanSupportSchedule(sp('2026-12-07T11:00:00')).open,true)
 assert.equal(humanSupportSchedule(sp('2026-12-07T11:00:00'),'2026-12-07').next,'2026-12-09')
})
test('Sexta Santa e Corpus Christi são feriados móveis em 2027',()=>{
 assert.equal(humanSupportSchedule(sp('2027-03-26T11:00:00')).next,'2027-03-29')
 assert.equal(humanSupportSchedule(sp('2027-05-27T11:00:00')).next,'2027-05-28')
})
test('recesso manual e virada do ano',()=>{
 assert.equal(humanSupportSchedule(sp('2026-12-30T12:00:00'),'2026-12-30..2027-01-03').next,'2027-01-04')
})
test('segunda feriado nacional: próxima terça-feira',()=>{
 assert.equal(humanSupportSchedule(sp('2026-09-05T12:00:00')).next,'2026-09-08')
})
test('não altera respostas sem handoff humano',()=>{
 const p={agent:'clara',reply:'Em que posso ajudar?',humanHandoff:false,handoff:null}
 assert.equal(withOutOfHoursHandoffNotice(p,sp('2026-12-19T12:00:00')),p)
})
test('preserva o destino e o resumo do handoff',()=>{
 const p={agent:'clara',reply:'Vou solicitar encaminhamento.',humanHandoff:true,handoff:{department:'backoffice',reason:'Solicitação',summary:'Triagem'}}
 const result=withOutOfHoursHandoffNotice(p,sp('2026-12-19T12:00:00'))
 assert.equal(result.handoff,p.handoff)
 assert.match(result.reply,/segunda-feira \(21\/12\/2026\)/)
 assert.doesNotMatch(result.reply,/ticket aberto|já registramos/)
 assert.equal(withOutOfHoursHandoffNotice(p,sp('2026-12-14T11:00:00')),p)
})
test('não duplica aviso já existente',()=>{
 const p={agent:'clara',reply:'Retomaremos no próximo expediente.',humanHandoff:true,handoff:{department:'beneficios',reason:'Cotação',summary:'Intenção'}}
 assert.equal(withOutOfHoursHandoffNotice(p,sp('2026-12-19T12:00:00')),p)
})
