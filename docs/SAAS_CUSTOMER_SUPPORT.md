# Atendimento

Em /subscription o utilizador abre pedidos pessoais e consulta os últimos 50 com respostas. A categoria de privacidade permite iniciar uma solicitação. A pergunta ao assistente é independente. Não anexar automaticamente conversas ou documentos.

Em /super-admin/support, GET /commerce/support/queue devolve até 100 pedidos com prazo da primeira resposta. POST /commerce/support/:id/replies recebe message e status pending ou resolved. Os guards verificam privilégio de plataforma, cadastro administrativo e MFA. A resposta e o estado são gravados atomicamente. Objetivo de primeira resposta humana em 24 horas todos os dias. Faltam validação de e-mail, anexos, organização opcional, paginação e escalonamento.
