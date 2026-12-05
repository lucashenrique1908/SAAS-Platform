# Matriz de reutilização multissetorial

D = diretamente pela superfície existente. C = mediante configuração suportada. A = adaptação de contrato/política/interface. R = refatoração da fronteira atual. E = específica no âmbito atual. NA = sem caso identificado no âmbito proposto. NI = não implementada. A/R expressam trabalho futuro. A coluna Barber descreve a capacidade no segmento de origem.

| Funcionalidade                                      | Developer | Barber | Hairdresser | Dentist | Personal Trainer | Marketing | Outros serviços |
| --------------------------------------------------- | --------- | ------ | ----------- | ------- | ---------------- | --------- | --------------- |
| Autenticação, sessão e recuperação                  | D         | D      | D           | D       | D                | D         | D               |
| Organizações, workspaces e memberships              | D         | D      | D           | D       | D                | D         | D               |
| Convites e atividade organizacional                 | D         | D      | D           | D       | D                | D         | D               |
| Permissões e ativação de módulos                    | D         | D      | C           | C       | A                | A         | A               |
| Perfil empresarial e fuso                           | A         | C      | A           | A       | A                | A         | A               |
| Clientes e associação a conta                       | NA        | D      | R           | R       | R                | R         | R               |
| Profissionais e gestores delegados                  | NA        | D      | R           | R       | R                | R         | R               |
| Catálogo e preços                                   | NA        | C      | R           | R       | R                | R         | R               |
| Associação profissional–serviço                     | NA        | C      | R           | R       | R                | A         | R               |
| Horários e exceções                                 | NA        | C      | R           | R       | R                | A         | R               |
| Disponibilidade e conflitos                         | NA        | D      | R           | R       | R                | A         | R               |
| Marcações internas e estados                        | NA        | D      | R           | R       | R                | A         | R               |
| Calendário operacional                              | NA        | D      | A           | A       | A                | A         | A               |
| Dashboard operacional                               | NA        | D      | A           | A       | A                | A         | A               |
| Notificações transacionais de autenticação          | D         | D      | D           | D       | D                | D         | D               |
| Notificações de operação e lembretes                | NA        | C      | R           | R       | R                | R         | R               |
| Templates, branding e preferências                  | NA        | C      | A           | A       | A                | A         | A               |
| Histórico de notificações e webhooks                | NA        | D      | R           | R       | R                | R         | R               |
| Métodos de pagamento                                | A         | C      | R           | R       | R                | R         | R               |
| Pagamentos parciais e estados financeiros           | A         | D      | R           | R       | R                | R         | R               |
| Reembolsos e histórico de movimentos                | A         | D      | R           | R       | R                | R         | R               |
| Formatação monetária e campos comuns                | D         | D      | D           | D       | D                | D         | D               |
| Gestão financeira de receitas e despesas            | NI        | NI     | NI          | NI      | NI               | NI        | NI              |
| Relatórios semanais e mensais                       | NI        | NI     | NI          | NI      | NI               | NI        | NI              |
| Agendamento público                                 | NI        | NI     | NI          | NI      | NI               | NI        | NI              |
| Faturação e subscrições do SaaS                     | NI        | NI     | NI          | NI      | NI               | NI        | NI              |
| Projetos de portfólio                               | E         | NA     | NA          | NA      | NA               | A         | NA              |
| Gestão operacional de projetos                      | NI        | NI     | NI          | NI      | NI               | NI        | NI              |
| Competências, experiência, educação e certificações | E         | NA     | NA          | NA      | A                | A         | A               |
| Perfil público, pesquisa e CV                       | E         | NA     | NA          | NA      | A                | A         | A               |
| Roadmaps e vagas                                    | E         | NA     | NA          | NA      | NA               | NA        | NA              |
| Integrações GitHub e Google Calendar                | E         | NA     | NA          | A       | A                | A         | A               |
| Armazenamento de ficheiros                          | D         | NA     | A           | A       | A                | A         | A               |
| Prontuário e dados clínicos                         | NA        | NA     | NA          | NI      | NA               | NA        | NA              |
| Pacotes, sessões de grupo e recorrência operacional | NA        | NI     | NI          | NI      | NI               | NA        | NI              |

## Barber por capacidade

| Capacidade                              | Fronteira, adaptação e impacto                                                                                                                                                                                                                              | Testes de preservação                                                                                                                       |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Perfil empresarial e identidade visual  | Os campos de contacto, timezone e branding aplicam-se aos quatro segmentos de serviços. Mapear ao tenant e eventualmente localização. Separar marca de equipamento e dados clínicos. Impacto baixo nos contratos, médio se partilhado entre módulos.        | Defaults, fallback, mudança de fuso, herança e escopo.                                                                                      |
| Clientes                                | Cabeleireiro, dentista, treinador e serviços podem reutilizar o conceito. A tabela, o responsável e as regras de associação de conta pertencem a Barber. Uma identidade comercial compartilhada exige regras de acesso e correspondência explícitas.        | Duplicados, exclusão, associação de conta, isolamento, história e email opcional.                                                           |
| Profissionais e delegação               | Os quatro segmentos podem usar o modelo de profissional, responsável e gestor. Licenças clínicas, várias localizações e competências são extensões. A atual FK à membership e a relação com catálogo exigem adaptação e impacto médio/alto nas referências. | Desativação, remoção de membership, exceção de profissional, equipa e limites de acesso.                                                    |
| Catálogo e horários                     | Duração e preço por serviço aplicam-se a todos. Cabeleireiro pode exigir etapas, dentista cadeira/equipamento, treinador sessão de grupo e outros serviços recursos próprios. Agenda atual associa um profissional a um serviço.                            | Sobreposição, pausas, calendário local, DST, combinações profissional–serviço, compatibilidade de preços.                                   |
| Disponibilidade, marcações e calendário | As políticas de conflito são reutilizáveis conceptualmente. O motor consulta tabelas Barber, usa passo de 15 minutos e assume capacidade individual. Contrato e calendário visual podem evoluir de forma independente.                                      | Concorrência, estados, alterações de duração, conflitos, reagendamento, cancelamento e foco no calendário.                                  |
| Eventos, lembretes e histórico          | Os quatro segmentos beneficiam de eventos e email. A fila conhece appointment, profissionais, clientes e templates Barber. Extrair primeiro contrato de entrega e workers quando houver segundo produtor.                                                   | Entrega atrasada, cancelamento de lembrete, retry, lease, deduplicação, privacidade e expiração.                                            |
| Templates, branding e webhooks          | Renderização, validação e entrega são transversais. Variáveis, texto e regras de divulgação pertencem ao uso. Dentista exige mensagens discretas. Adaptar resolução de branding e eventos sem generalizar o conteúdo.                                       | Placeholders, escaping, visibilidade, assinatura, replay e ordem de atualização.                                                            |
| Métodos, pagamentos e reembolsos        | Todos os segmentos de serviços podem usar registo de caixa. O saldo depende da marcação e a FK torna a generalização arquitetural. Separar proveniência, autorização, cálculo e consulta.                                                                   | Idempotência com repetição e divergência, concorrência, reembolso acima do saldo, métodos arquivados, snapshots e limites por profissional. |
| Histórico e permissões financeiras      | A paginação por marcação é útil em cada vertical. Permissão depende de responsável e do papel. Para relatórios agregados é necessário escopo explícito de caixa e direito de conciliação.                                                                   | Owner/Admin/Member, operador delegado, histórico após alterações e filtros por tenant.                                                      |

O vocabulário de barbeiro, textos de comunicação e navegação de cada vertical podem continuar específicos. As referências a tabelas, guards, roles e snapshots em vários fluxos tornam a reutilização um problema de contratos e dados. Ver [evolução](SAAS_ARCHITECTURE_EVOLUTION_PLAN.md).
