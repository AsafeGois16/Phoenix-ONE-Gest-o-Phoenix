# Phoenix ONE — Diretório inicial de colaboradores para encaminhamento

Atualizado em 09/12/2026. Esta é uma lista de **preferência de contato por setor**, não uma agenda de usuários do sistema de gestão.

| Nome reconhecido | Variações reconhecidas | Fila contratada |
|---|---|---|
| Amanda | Amanda Arrelaro | Backoffice `backoffice` |
| Grazielle | Grazielle Moraes, Grazi | Comercial de Benefícios `beneficios` **ou** Backoffice `backoffice`, conforme o assunto |
| Kelly | Kelly Moraes | Comercial de Benefícios `beneficios` |
| Asafe | Asafe Gois, Asafe Dantas de Gois | Cotação: `beneficios`. Marketing: sem fila automática nesta integração |
| Carlos Moraes | Carlos | Auto/RE `patrimonio` |
| Carlos Eduardo | Carlos Eduardo | Auto/RE `patrimonio` |
| Gabriel | Gabriel Moraes | Auto/RE `patrimonio` |
| Fernando | Fernando Sathler | Financeiro `financeiro`, **somente se a integração estiver habilitada** |

## Regras

1. Só considerar pedidos **explícitos** de falar com uma pessoa conhecida, como “Quero falar com a Amanda” ou “Me transfere para o Gabriel”.
2. Enviar `humanHandoff:true` para o **departamento**, com o nome solicitado em `handoff.summary`. Não criar campo de atribuição individual que o contrato da Bridge não suporta.
3. Nenhum atendente específico é reservado ou atribuído pelo Phoenix ONE. A atribuição real pertence ao sistema de gestão.
4. Se o nome pertence a mais de uma área (Grazielle, Asafe), perguntar o assunto e não inventar uma fila.
5. Solicitações de Marketing não são encaminhadas a uma fila fictícia. Financeiro só recebe transferência se a chave de integração estiver habilitada.
6. Sem reconhecimento inequívoco de nome, não presumir setor. Se o cliente citar várias pessoas, esclarecer com quem deseja falar.
7. Urgências/sinistros e segurança mantêm precedência sobre o encaminhamento nominal.
8. Para novas cotações Moto, o destino é Auto/RE (`patrimonio`), preservando `moto` no resumo comercial após consentimento, sem substituir o banco de perguntas Auto.
9. Não expor nomes internos de integrações ou identificadores de colaboradores ao cliente.

## Exemplos de homologação

- “Quero falar com a Amanda” → Backoffice, preferência Amanda.
- “Quero falar com a Grazi” → perguntar se é cotação ou atendimento de plano já contratado.
- “Quero falar com a Kelly sobre uma cotação” → Comercial de Benefícios.
- “Quero falar com o Gabriel” → Auto/RE.
- “Quero falar com o Fernando” → Financeiro se disponível; caso contrário, informar canal oficial.
- “Quero falar com o Asafe sobre o Instagram” → não inventar uma fila de Marketing.
- “Quero cotar um Seguro Moto” → fluxo comercial, Auto/RE ao final da qualificação.

Mudanças de equipe, aliases e permissões precisam ser confirmadas com a Phoenix antes de atualizar o diretório.
