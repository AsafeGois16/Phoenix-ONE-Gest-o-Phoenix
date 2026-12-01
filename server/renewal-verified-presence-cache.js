import {createHash,randomBytes} from 'node:crypto'

// Otimização efêmera por instância de função; NÃO persiste no banco nem
// compartilha seguradora, número, prêmio ou data de vencimento.
// Apenas indicadores de que UMA apólice foi verificada pelo Junior no
// protocolo atual. A autorização ainda é conferida na requisição.
const salt=randomBytes(16).toString('hex')
const cache=new Map()
const TTL_MS=4*60*1000
const MAX_LIFETIME_MS=12*60*1000
const MAX_RECORDS=512
const cap=()=>{if(cache.size>=MAX_RECORDS){
 const first=cache.keys().next().value
 if(first)cache.delete(first)
}}
function keyFor({conversationId,protocolo,product,document}){
 if(!conversationId||!protocolo||!product||document?.status!=='valid'||
    !['cpf','cnpj'].includes(document.type)||!document.number)return null
 return createHash('sha256').update(JSON.stringify([
  salt,conversationId,protocolo,product,document.type,document.number
 ])).digest('hex')
}
export function rememberVerifiedRenewal(args,summary,now=Date.now()){
 const key=keyFor(args)
 if(!key||summary?.found!==true||summary.count!==1)return false
 if(!summary.insurer&&!summary.expiry&&!summary.policyNumber)return false
 cache.delete(key)
 cap()
 cache.set(key,{
  createdAt:now,expiresAt:now+TTL_MS,
  // Dados booleanos apenas: nunca guardar apólice ou informações privadas.
  insurer:!!summary.insurer,
  expiry:!!summary.expiry,
  policyNumber:!!summary.policyNumber
 })
 return true
}
export function recentlyVerifiedRenewal(args,now=Date.now()){
 const key=keyFor(args)
 if(!key)return null
 const entry=cache.get(key)
 if(!entry)return null
 if(now>=entry.expiresAt||now>=entry.createdAt+MAX_LIFETIME_MS){
  cache.delete(key)
  return null
 }
 entry.expiresAt=Math.min(entry.createdAt+MAX_LIFETIME_MS,now+TTL_MS)
 return {
  found:true,product:args.product,count:1,
  // Marcadores internos de presença — nunca expostos em reply/handoff.
  insurer:entry.insurer?'confirmed':null,
  expiry:entry.expiry?'confirmed':null,
  policyNumber:entry.policyNumber?'confirmed':null
 }
}
export function clearVerifiedRenewal(args){
 const key=keyFor(args)
 if(key)cache.delete(key)
}
