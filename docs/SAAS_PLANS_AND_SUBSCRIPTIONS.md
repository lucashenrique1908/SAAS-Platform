# Planos e assinaturas

O Free é o plano padrão da conta, com duração ilimitada e acesso sem cartão. Premium custa 599 cêntimos por mês ou 5990 cêntimos por ano. O anual equivale a dez mensalidades, um desconto de cerca de 16,67% sobre doze pagamentos mensais.

O backend privilegia concessões manuais vigentes. Em seguida verifica uma assinatura ativa confirmada pelo Stripe ou uma renovação em tolerância. O patrocinador do workspace é o Owner ativo mais antigo, com desempate por identificador. A alteração dos Owners muda o patrocinador na próxima consulta. A conta pessoal de cada membro conserva o próprio plano.

| Limite provisional aplicado | Free | Premium |
| --------------------------- | ---: | ------: |
| Workspaces próprios         |    1 |       5 |
| Membros por workspace       |    2 |      10 |
| Currículos por conta        |    1 |       3 |

As quotas documentadas nos planos são aplicadas nas operações de escrita pelo mecanismo central de entitlements. Na conta pessoal, incluem workspaces próprios, currículos, projetos de portfólio, candidaturas e roadmaps. No workspace, incluem membros (adição e aceitação de convite), clientes e projetos freelance, profissionais, serviços, clientes e reservas Barber, e credenciais por projeto externo. As quantidades do workspace seguem o plano vigente do patrocinador, incluindo benefícios empresariais. As operações reavaliam o plano e a quota no momento da escrita; alterações administrativas afetam imediatamente as criações seguintes. Os fluxos concorrentes sincronizam a verificação de capacidade sem reutilizar o bloqueio da reserva pública.

A gestão de contactos compartilhados consolida vínculos a registos profissionais existentes. O catálogo não define uma quota independente para esses vínculos, tarefas, equipas ou documentos. O downgrade conserva os registos e aplica os limites a novas criações. As ligações já emitidas do portal continuam válidas até expiração ou revogação. Reservas existentes continuam consultáveis e canceláveis segundo as políticas aplicáveis.

Pagamento confirmado ativa Premium após reconciliação do webhook. A tolerância de sete dias parte da primeira transição conhecida para `past_due` após ativação, com preservação da data em novas entregas. O cancelamento programado deixa o acesso vigente até ao fim do período.

A quota mensal Barber conta agendamentos criados no mês civil do workspace. Inclui criações internas e públicas. Remarcações de registos existentes não criam nova utilização. No downgrade, as quotas travam novas criações acima do limite, mantendo consulta e edição dos registos existentes sujeitas à autorização normal. Um projeto freelance inativo só pode voltar ao conjunto ativo quando houver capacidade.

## Benefícios públicos e histórico da conta

O Super Admin pode editar os benefícios públicos reconhecidos no catálogo Free e Premium. O limite técnico existente de 20 credenciais permite configurar um valor inferior. A aplicação apresenta avisos com a utilização e o limite quando a API responde com um conflito estruturado de plano. A rota autenticada `/subscription` lista os movimentos da própria conta. Os recebimentos dos workspaces permanecem no respetivo financeiro.
