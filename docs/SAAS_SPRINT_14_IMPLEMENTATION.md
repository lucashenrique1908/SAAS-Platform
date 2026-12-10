# Sprint 14 — implementação comercial

A branch existente `feature/hairdresser-dentist-sprint-14` parte de `cb0aaf1`. O novo escopo comercial reutiliza a autenticação e os workspaces das Sprints 12 e 13.

| Área              | Código e comportamento                                                                                                                                                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Planos            | `commerce/entitlements.ts` resolve Free, benefícios manuais e estado Stripe. Limites transacionais cobrem workspaces, membros, currículos, criação de recursos Developer e Barber e volume mensal de agendamentos Barber. A emissão de ligações do portal e novas reservas públicas verificam os benefícios do workspace. |
| Administração     | `platform-admin.ts` reutiliza o papel global, exige inclusão na lista local e verifica a senha nas alterações de limites e concessões. As alterações geram auditoria. `/super-admin` apresenta métricas, edição de limites, auditoria e pesquisa de empresas. A API também permite revogar concessões com reautenticação. |
| Cobrança          | `stripe-billing.ts` usa o SDK Stripe 23.1.0, preços testados no servidor, Checkout, portal e webhooks assinados. `/subscription` mostra estado e acesso à cobrança quando configurada.                                                                                                                                    |
| Área pública      | `/pricing` apresenta o catálogo público persistido e encaminha para cadastro.                                                                                                                                                                                                                                             |
| Projetos externos | `external-projects.module.ts` oferece cadastro por Owner e API v1 de eventos de ensino com chaves limitadas a um projeto. A página do workspace emite credenciais e apresenta contagem, inscrições e recebimentos com base em eventos persistidos. A API v1 disponibiliza paginação por cursor.                           |
| Autenticação      | `/auth/change-password` e formulário no perfil. A alteração confirma a senha atual e revoga sessões e recuperações pendentes.                                                                                                                                                                                             |
| Demo              | `postgres-demo` usa a porta 5434. `seed:demo` valida a identidade antes de escrever e conserva credenciais fora do Git.                                                                                                                                                                                                   |

As migrations incrementais `176573` a `176576` criam planos e concessões, auditoria administrativa, projetos externos e estado Stripe. Os esquemas de Finance dos workspaces permanecem independentes.

Os fluxos de lançamento e a evidência disponível estão no [relatório final](SAAS_SPRINT_14_FINAL_REPORT.md).

## Persistência complementar da Sprint 14

As migrations 176577 a 176582 acrescentam o histórico de versões de preço, metadados privados, livro financeiro SaaS, estado TOTP, cenários comerciais demo e vínculos de cliente e projeto separados do catálogo. O vínculo separado preserva o catálogo público durante a limpeza do banco E2E. Os montantes e as referências recebidos do Stripe pertencem ao livro SaaS. Os pagamentos do projeto de ensino continuam em external_project_events e nunca são importados para esse livro.

A edição de catálogo e os recebimentos privados exigem reautenticação e auditoria. As operações de produção estão sujeitas ao segundo fator por sessão. Em modo local simulado, o Checkout e o portal externo ficam desativados e a interface mostra o estado de simulação. A política comercial é aplicada no backend aos relatórios, equipas avançadas, configuração de notificações e personalização Barber, além das quotas já existentes.
