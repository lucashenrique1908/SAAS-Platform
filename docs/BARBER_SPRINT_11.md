# Sprint 11 — Agendamento público

Branch `feature/barber-sprint-11`, criada a partir de `4eb6722` da Sprint 10. A missão é a referência de aceitação.

## Entrega em validação

- Página pública em `/agendar/:slug/:module` e configuração Owner/Admin em `/workspace/:slug/barber/public-booking`.
- Ativação explícita, confirmação AUTO ou MANUAL, lista autorizada de serviços e profissionais, intervalo de publicação e identidade visual. A API calcula preço e duração a partir do catálogo do tenant.
- Nome e telefone para a ficha administrativa. Email opcional quando publicado. A regra de email dos fluxos internos permanece própria desses fluxos. O agendamento público não cria conta nem executa pagamentos.
- Os comandos usam a mesma agenda Barber, as mesmas janelas, exceções e verificações de sobreposição. A fonte empresarial usa uma política e um adaptador. A origem fica em `public_booking_records` e o criador interno pode ser nulo.
- A quota de dois ativos por telefone, organização e dia local vive no registo partilhado e toma lock transacional. O adaptador Barber sincroniza estados e alterações internas através do trigger da migração. Outros módulos futuros devem sincronizar a respetiva fonte.
- Os formatos portugueses locais, com indicativo e prefixo 00 são normalizados antes da quota. O telefone continua a ser contacto fornecido pelo visitante e não comprova a identidade.
- Consultar, cancelar ou remarcar requer um token opaco. O servidor guarda o hash e expira o acesso no início da marcação. O cancelamento e a conclusão revogam o token. Sem SMS ou WhatsApp, um token perdido exige contacto com a empresa. Uma resposta de repetição idempotente não reemite o token.
- A fila existente recebe criação, confirmação, cancelamento e remarcação. Sem destinatário, a entrega por email é tratada pelo worker sem inventar endereços.

```mermaid
flowchart LR
  Visitante --> Proxy[BFF público com origem verificada]
  Proxy --> Booking[PublicBookingService]
  Booking --> Policy[Publicação, tokens e quota por tenant]
  Booking --> Adapter[Adaptador Barber]
  Adapter --> Agenda[Horários, exceções, conflitos e snapshots existentes]
  Agenda --> Postgres[(PostgreSQL)]
  Adapter --> Queue[Fila de notificações]
  Policy --> Postgres
```

## Segurança e operação

O BFF público encaminha apenas operações da capacidade, valida origem nos pedidos de escrita, limita o tamanho do JSON e mantém as respostas fora da cache. O Nest continua a aplicar CSRF e limites por endpoint. A aplicação expõe catálogos publicados sem sessão autenticada. Os limites de IP do throttler são locais ao processo e precisam de adaptação quando houver várias réplicas ou proxy comum a todo o tráfego.

A migração é aditiva e mantém os registos anteriores. O rollback só é possível com as tabelas novas vazias e nenhuma marcação sem autor interno. A configuração pode ser desativada para retirar a página enquanto os dados permanecem preservados.

## Validação executada

| Verificação              | Resultado                                                                     |
| ------------------------ | ----------------------------------------------------------------------------- |
| API unitária             | 105 aprovados                                                                 |
| API E2E                  | 37 aprovados na execução completa                                             |
| Frontend                 | 62 aprovados                                                                  |
| Lint, typecheck e builds | Ambos os workspaces aprovados. Frontend recompilado após ajustar SSR.         |
| Formatação               | API aprovada. Frontend com 53 avisos históricos fora dos ficheiros da missão. |
| PostgreSQL isolado       | Aplicação, rollback vazio e reaplicação da migração testados.                 |
| Browser                  | Bloqueado, sem matriz visual válida para a Sprint 11.                         |

O caso E2E público verificou publicação desativada e ativa, operação sem sessão, preço autoritativo, confirmação automática e manual, concorrência, idempotência, quota normalizada por telefone/dia/tenant, quota em origem sintética de outro módulo, remarcação, revogação, rate limiting, CSRF e processamento de notificação sem email. O caso focado foi repetido em série depois de acrescentar expiração de token e passou.

## Bloqueio e checkpoint

- Branch ativa `feature/barber-sprint-11`, HEAD `4eb6722`. Implementação e documentação da Sprint 11 no working tree e sem commit.
- Edge iniciou com perfil temporário. O GET de catálogo devolveu HTTP 200 pela API e pelo BFF. Na primeira análise, os assets do frontend responderam HTTP 200 e a página ficou no estado de carregamento sem iniciar o pedido de catálogo.
- O catálogo passou a ser obtido e renderizado no servidor. O novo build verificou typecheck e passou. A resposta HTML passou a incluir o catálogo publicado. O ensaio no Edge continuou a exceder o tempo ao aguardar a página carregada. Não foi possível confirmar a matriz de 20 combinações, o fluxo interativo completo ou o resultado de acessibilidade.
- Retomar a partir deste working tree. A próxima ação é reproduzir a rota da aplicação integrada num browser local, verificar navegação e interação e guardar evidência dos quatro perfis. Em seguida, correr a revisão staged, `git diff --check`, `git diff --cached --check` e criar o commit local da Sprint 11.
- A recuperação de um token perdido exige contacto com a empresa. Antes de disponibilizar publicamente, devem ser decididos os limites de abuso no proxy e entre réplicas, a retenção de contactos e a observabilidade dos workers.

**SPRINT NÃO APROVADA PARA PULL REQUEST**

## Verificação adicional da missão de finalização

A verificação do Edge identificou uma página que apresentava indisponibilidade enquanto o catálogo estava publicado. A aplicação passou a distinguir 404 de falhas temporárias do catálogo e a permitir nova tentativa via proxy. O primeiro ensaio Chrome confirmou a apresentação deste estado temporário e a ação de repetição. A aprovação integral depende da execução do ciclo de marcação, gestão, reagendamento e cancelamento e da matriz dos quatro perfis nas cinco larguras.

Os resultados desta execução, a evidência e os critérios pendentes constam em [Validação final das Sprints 9, 10 e 11](SAAS_SPRINTS_9_10_11_FINAL_VALIDATION.md).

## Alterações em revisão nesta missão

O fluxo atualizado torna o email obrigatório para novas reservas públicas e conserva os históricos. Owner/Admin podem definir separadamente as antecedências de reserva, cancelamento e remarcação. O calendário consulta uma data por pedido sem máximo comercial. Na remarcação o modo atual da organização determina o estado. As regras já guardadas de antecedência para reservar continuam aplicáveis. Veja o estado da expiração, das reservas combinadas e da prova de identidade no [relatório final](BARBER_SPRINT_11_FINAL_REPORT.md).

## Missão definitiva da Sprint 11

A missão definitiva adiciona o ciclo de vida persistente, NO_SHOW, reservas com vários serviços, verificação simulada e recuperação. A evidência por etapa está no [checkpoint do relatório final](BARBER_SPRINT_11_FINAL_REPORT.md#checkpoint-da-missão-definitiva).

## Verificação de 4 de dezembro de 2026

A conexão pelo socket do contentor confirmou o PostgreSQL isolado. O rastreio E2E localizou um timeout na abertura da ligação de leitura pelo driver Node, antes das migrations. A sonda passou a limitar ligação e consulta a cinco segundos. O teste de combinações passa também a exigir sucesso na ordem inversa para serviços consecutivos de 60 e 45 minutos. Consultar o [relatório final](BARBER_SPRINT_11_FINAL_REPORT.md) para os resultados efetivos.
