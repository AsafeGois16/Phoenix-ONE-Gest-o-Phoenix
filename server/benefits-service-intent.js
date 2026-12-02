/**
 * Serviço de contrato JÁ EXISTENTE em Saúde e Odonto.
 * Apenas classifica intenção: não afirma cobertura, não lê dados da apólice,
 * não decide elegibilidade nem executa transferência.
 *
 * Em assuntos mistos, um pedido comercial explícito tem precedência para
 * não transformar uma cotação em atendimento operacional.
 */
const fold=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim()
const quote=t=>/\b(?:cotacao|cotar|orcamento|simulacao|simular|comparar planos|contratar|contratacao|novo seguro|novo plano|quanto custa|qual (?:e o )?preco|preco (?:de|do|da)|precos (?:de|do|da)|valor (?:de|do|da) plano|valores para contratar|comprar plano|quero uma proposta)\b/.test(t)
const finance=t=>/\b(?:boleto|fatura|segunda via|parcelas?|vencimento|pagamento|mensalidade|cobranca)\b/.test(t)
const health=t=>/\b(?:saude|plano medico|plano hospitalar|convenio medico|assistencia medica|amil|unimed|hapvida|notredame|notre dame|intermedica|bradesco saude|sulamerica|sul america|porto saude|medsenior|med senior|prevent senior|alice|care plus|omint)\b/.test(t)
const dental=t=>/\b(?:odonto|odontologia|odontologico|odontologica|plano dental|convenio odontologico|dentista|porto odonto|metlife odonto)\b/.test(t)
const help=t=>/\b(?:nao consigo|nao estou conseguindo|nao consegui|tentando|dificuldade|problema|negativa|negado|negada|recusad\w*|autorizacao|nao autorizado|nao autorizada|sem cobertura|rede credenciada|prestador|clinica|laboratorio|agendar|agendamento|marcar|realizar|atendimento|reembolso|carencia|cobertura|consulta|exame|exames|procedimento|ultrassom|ultrassonografia|ressonancia|tomografia|endoscopia|colonoscopia|polissonografia|ecocardiograma|mamografia|radiografia|raio x|terapia|tratamento|cirurgia|internacao)\b/.test(t)
export function existingBenefitsServiceProduct(text){
 const t=fold(text)
 if(!t||t.length>4000||quote(t)||!help(t))return null
 // Contas a pagar pertencem ao Financeiro; manter exceção para pedido
 // clínico operacional explícito mesmo com menção incidental a boleto.
 if(finance(t)&&!/\b(?:consulta|exame|exames|procedimento|ultrassom|negativa|autorizacao|cobertura|reembolso|cirurgia|internacao)\b/.test(t))return null
 // Não inferir um plano ativo a partir da operadora: essa classificação
 // serve somente para identificar a fila, não para confirmar o vínculo.
 if(dental(t))return 'odonto_servico'
 if(health(t))return 'saude_servico'
 return null
}
