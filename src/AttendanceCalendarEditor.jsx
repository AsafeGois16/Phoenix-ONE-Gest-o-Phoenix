import React,{useEffect,useRef,useState} from 'react'
import {CalendarDays,CheckCircle2,Clock3,Info,LockKeyhole,RefreshCcw,Save,ShieldCheck,Trash2} from 'lucide-react'

const shortDate=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4)
const dayCount=(a,b)=>{
 const start=Date.parse(a+'T12:00:00Z'),end=Date.parse(b+'T12:00:00Z')
 return Number.isFinite(start)&&Number.isFinite(end)?Math.round((end-start)/86400000)+1:-1
}
export default function AttendanceCalendarEditor({day,baseline,override,session,role,apiUrl,calendarState,onChange,onReload}){
 const canEdit=['owner','admin'].includes(role)
 const [type,setType]=useState('closed')
 const [start,setStart]=useState('08:30')
 const [end,setEnd]=useState('12:00')
 const [until,setUntil]=useState(day)
 const [label,setLabel]=useState('')
 const [busy,setBusy]=useState(false)
 const [success,setSuccess]=useState('')
 const [error,setError]=useState('')
 const [confirmDelete,setConfirmDelete]=useState(false)
 const previousDay=useRef(day)
 useEffect(()=>{
  const changedDay=previousDay.current!==day
  previousDay.current=day
  setType(override?.type||'closed')
  setStart(override?.start||'08:30')
  setEnd(override?.end||'12:00')
  setUntil(day);setLabel(override?.label||'')
  if(changedDay){setSuccess('');setError('')}
  setConfirmDelete(false)
 },[day,override?.type,override?.start,override?.end,override?.label])
 const count=dayCount(day,until)
 const valid=canEdit&&calendarState==='ready'&&count>=1&&count<=31&&
  (type==='closed'||start<end)&&label.trim().length>=3&&label.trim().length<=140&&!busy
 const request=async payload=>{
  if(!session?.access_token||!apiUrl)throw Error('Sessão indisponível. Entre novamente.')
  const response=await fetch(apiUrl,{method:'POST',cache:'no-store',headers:{
   'Content-Type':'application/json',apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
   Authorization:'Bearer '+session.access_token
  },body:JSON.stringify(payload)})
  const data=await response.json().catch(()=>({}))
  if(!response.ok||!Array.isArray(data.overrides)){
   if(response.status===401)throw Error('Sessão expirada. Entre novamente no Phoenix ONE.')
   if(response.status===403)throw Error('Sua conta não possui permissão para editar o calendário.')
   if(response.status===400)throw Error('Verifique as datas, horários e motivo. Limite de 31 dias consecutivos.')
   throw Error('Não foi possível salvar. Confira a conexão.')
  }
  return data
 }
 const submit=async e=>{
  e.preventDefault();if(!valid)return
  setBusy(true);setSuccess('');setError('')
  try{
   const data=await request({action:'upsert',date:day,until,type,
    start:type==='open'?start:null,end:type==='open'?end:null,label:label.trim()})
   onChange(data.overrides);setSuccess(count>1?count+' dias atualizados.':'Expediente atualizado.')
  }catch(e){setError(e.message||'Falha ao salvar.')}finally{setBusy(false)}
 }
 const remove=async()=>{
  if(!canEdit||!confirmDelete||!override||busy)return
  setBusy(true);setSuccess('');setError('')
  try{
   const data=await request({action:'delete',date:day})
   onChange(data.overrides);setConfirmDelete(false);setSuccess('Exceção removida. Programação padrão restaurada.')
  }catch(e){setError(e.message||'Falha ao excluir.')}finally{setBusy(false)}
 }
 return <section className="ac-panel ac-editor-panel" aria-label="Edição do calendário">
  <div className="ac-panel-top"><div><span className="ac-kicker">GESTÃO DO EXPEDIENTE</span><h3>Editar calendário de atendimento</h3>
   <p>Cadastre folgas, recessos, dias extras e horários reduzidos.</p></div>
   <span className={'ac-editor-permission '+(canEdit?'permitted':'readonly')}>{canEdit?<><ShieldCheck size={15}/> Administrador</>:<><LockKeyhole size={15}/> Somente leitura</>}</span>
  </div>
  <div className="ac-editor-explain"><Info size={17}/><p>O calendário padrão continua automático. Uma exceção cadastrada aqui prevalece inclusive sobre sábados, domingos e feriados. A alteração vale para próximos atendimentos, sem modificar tickets existentes.</p></div>
  {calendarState!=='ready'&&<div className="ac-editor-alert"><Info size={16}/> Não foi possível confirmar os dados do calendário. Edição bloqueada. <button type="button" onClick={onReload}>Reconectar</button></div>}
  {!canEdit&&<div className="ac-editor-alert"><LockKeyhole size={16}/> Sua conta pode consultar e simular, mas somente administradores podem editar.</div>}
  <div className="ac-editor-current"><div><span>DATA SELECIONADA</span><strong><CalendarDays size={17}/> {shortDate(day)}</strong><small>{baseline.label}{baseline.hours?' · '+baseline.hours.replace('–',' às '):' · Sem expediente'}</small></div><span className={override?'ac-overridden':'ac-default'}>{override?'Personalizado':'Padrão'}</span></div>
  <form onSubmit={submit} className="ac-edit-form">
   <div className="ac-edit-grid">
    <label>Data inicial<input type="date" value={day} readOnly title="Selecione a data no calendário"/></label>
    <label>Data final (até 31 dias)<input type="date" min={day} max="2035-12-31" value={until} onChange={e=>setUntil(e.target.value||day)} disabled={!canEdit||busy}/></label>
   </div>
   <div className="ac-edit-choice">
    <button type="button" aria-pressed={type==='closed'} className={type==='closed'?'active':''} disabled={!canEdit||busy} onClick={()=>setType('closed')}><LockKeyhole size={16}/> Dia fechado / folga</button>
    <button type="button" aria-pressed={type==='open'} className={type==='open'?'active':''} disabled={!canEdit||busy} onClick={()=>setType('open')}><Clock3 size={16}/> Expediente especial</button>
   </div>
   {type==='open'&&<div className="ac-edit-grid"><label>Início<input type="time" required value={start} disabled={!canEdit||busy} onChange={e=>setStart(e.target.value)}/></label><label>Encerramento<input type="time" required value={end} disabled={!canEdit||busy} onChange={e=>setEnd(e.target.value)}/></label></div>}
   <label className="ac-edit-reason">Motivo / descrição<input type="text" required minLength={3} maxLength={140} disabled={!canEdit||busy} value={label} onChange={e=>setLabel(e.target.value)} placeholder="Ex.: Recesso, treinamento interno, meio expediente…"/></label>
   <p className="ac-edit-help">{count>=1&&count<=31?(count===1?'Será aplicada a esta data.':'Será aplicada a '+count+' dias consecutivos.'):'Escolha um intervalo de até 31 dias.'} {type==='open'&&start>=end?'O encerramento deve ser posterior ao início.':''}</p>
   <div className="ac-edit-buttons">
    <button type="submit" className="ac-save-button" disabled={!valid}>{busy?<RefreshCcw size={16}/>:<Save size={16}/>} {busy?'Salvando…':override?'Salvar alteração':'Cadastrar exceção'}</button>
    {override&&canEdit&&<button type="button" className="ac-remove-button" disabled={busy} onClick={()=>setConfirmDelete(x=>!x)}><Trash2 size={15}/>{confirmDelete?'Cancelar':'Remover exceção'}</button>}
   </div>
   {confirmDelete&&override&&<div className="ac-confirm-delete"><span>Remover a exceção de {shortDate(day)} e restaurar o expediente padrão?</span><button type="button" disabled={busy} onClick={remove}>Confirmar remoção</button></div>}
   {success&&<div className="ac-editor-feedback good"><CheckCircle2 size={16}/>{success}</div>}
   {error&&<div className="ac-editor-feedback bad"><Info size={16}/>{error}</div>}
  </form>
  <div className="ac-editor-foot"><ShieldCheck size={17}/><p>Salvo no Supabase privado do Phoenix ONE, com histórico de auditoria. As alterações passam a ser utilizadas pela Clara e pelo Murilo para calcular o próximo expediente; esta tela não envia mensagens nem transfere tickets.</p></div>
 </section>
}
