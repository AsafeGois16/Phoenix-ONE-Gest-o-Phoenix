/**
 * Vocabulário oficial nas RESPOSTAS exibidas ao cliente.
 *
 * "Junior" é o nome interno de um integrador, não a identificação do
 * sistema de gestão ao consumidor. A substituição é na borda de saída:
 * sem alterar nomes de ferramentas, protocolos, adaptadores ou autorização.
 *
 * Aplicar somente a textos gerados para usuários (reply, answer) e resumos
 * de handoff, nunca a dados de entrada do cliente ou payloads da Bridge.
 */
export function customerFacingManagementText(value){
 if(typeof value!=='string')return value
 return value
  // Sistema de Gestão Phoenix (Junior) -> Sistema de Gestão Phoenix
  .replace(/\s*\(\s*j[uú]nior\s*\)/giu,'')
  // Evitar "gestão do sistema de gestão" ao substituir frases internas.
  .replace(/\b(?:gest[aã]o|sistema|plataforma)\s+d[oa]\s+j[uú]nior\b/giu,'sistema de gestão')
  .replace(/\bj[uú]nior\b/giu,'sistema de gestão')
}
