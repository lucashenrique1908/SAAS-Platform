# Plano de evolução arquitetural

## Opções

| Opção                            | Backend e dados                                                                                                                                                      | Frontend e testes                                                                                                | Expansão, esforço e risco                                                                                                      |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| A · Módulos independentes        | Preserva tabelas, endpoints e serviços. Reutiliza infraestrutura e contratos puros. Novas verticais duplicariam regras e exigiriam conciliação de dados.             | Cada vertical compõe os próprios fluxos com o shell. Regressão baixa imediata, matrizes QA crescem por módulo.   | Esforço inicial baixo, manutenção alta quando coexistirem vários segmentos. Compatibilidade elevada.                           |
| B · Capacidades e tabelas comuns | Unifica registos comerciais, agenda e comunicação. Exige resolver identidade, proveniência, autorização, FKs e migração de histórico precocemente.                   | UI comum é mais rápida para novos módulos após normalização. Testes simultâneos do legado e dos contratos novos. | Esforço e risco altos, custo operacional de migração relevante. Compatibilidade depende de adaptadores e reconciliação.        |
| C · Híbrida incremental          | Mantém Core e verticais. Introduz casos de uso comerciais tipados, começa com adaptador financeiro e escolhe partilha física por agregado. Isola extensões clínicas. | Mantém URLs atuais, compõe UI reutilizável e acrescenta testes de contrato, de autorização e por vertical.       | Esforço médio por etapa, regressão concentrada nas fronteiras. Compatibilidade elevada enquanto os adaptadores forem mantidos. |

Recomenda-se C. A escolha de armazenamento é independente da escolha do contrato. Tabelas por vertical dão isolamento simples e duplicam contactos e reconciliação. Tabelas comuns reduzem duplicação e aumentam a importância do escopo em cada consulta. Núcleo comum com extensões tipadas comporta contactos comerciais e dados clínicos separados, com custo adicional de relações e acesso. Contratos reutilizados com tabelas separadas reduzem o risco inicial, com custo de composição de consultas e manutenção de adaptadores. Evitar um modelo de domínio indiscriminadamente em JSON.

```mermaid
flowchart LR
  UI[Next.js App Router e BFF] --> Core[Auth e organizações]
  UI --> Dev[Developer]
  UI --> Barber[Barber]
  Dev --> Core
  Barber --> Core
  Barber --> Agenda[Agenda, contactos e profissionais]
  Agenda --> Notify[Notificações e worker Barber]
  Barber --> Payments[Movimentos por marcação]
  Payments --> Agenda
  Core --> PG[(PostgreSQL)]
  Dev --> PG
  Agenda --> PG
  Payments --> PG
  Notify --> PG
```

```mermaid
flowchart LR
  UI[Shell e fluxos por segmento] --> Core[Identidade, tenant, permissões e módulos]
  UI --> Vert[Barber e futuras verticais]
  Vert --> Ops[Contratos tipados de capacidades comerciais]
  Ops --> Core
  Ops --> Finance[Caixa empresarial e relatórios]
  Finance --> Adapter[Adaptador histórico Barber]
  Ops --> Platform[Infraestrutura de eventos, calendário e entrega]
  Vert --> Clinical[Extensões clínicas isoladas]
  Core --> Ent[Direitos de utilização do SaaS]
```

## Sequência proposta

| Etapa      | Objetivo, domínios e implementação                                                                                                                                                                                   | Compatibilidade, reversão e testes                                                                                                                                                                                                             | Esforço indicativo e risco                                                    |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Antes da 9 | Em CI e testes, tornar o alvo descartável verificável. Em Financeiro, fixar proveniência, idempotência, escopo, moeda, datas e reconciliação em contrato e testes.                                                   | Usar dados sintéticos e histórico representativo. Contratos aditivos e adaptador, sem converter tabelas. Testar owner/admin/member, duplicação, concorrência e invariantes.                                                                    | Pequeno a médio, risco de erro financeiro quando a semântica fica indefinida. |
| Sprint 9   | Domínio financeiro empresarial com receitas avulsas, despesas tipadas e projeção dos movimentos Barber. Dashboard de receitas, reembolsos, despesas e resultado de caixa por período e moeda.                        | Rotas e histórico atuais permanecem. Ativar leitura por opção de disponibilização. Desativar a projeção se houver divergência, preservando escritas e fontes originais. Testar reimportação, cancelamento e somas.                             | Médio a alto, risco de dupla contagem.                                        |
| Sprint 10  | Consultas por datas e timezone com escopo de tenant, data de competência do indicador, dimensão de serviço e atualização observável. Mantém indicadores próprios de cada segmento.                                   | Testar semanas/meses, DST, nome histórico, reembolso, exclusões, paginação e papel. Desativar a projeção ou reconstruí-la a partir das fontes.                                                                                                 | Médio, risco de interpretação inconsistente e latência.                       |
| Sprint 11  | Comando público separado da apresentação. Resolver tenant/serviço/horário permitido, selecionar política de confirmação, validar nome e telefone, limitar abuso e reaproveitar verificação transacional de conflito. | Introduzir autoria de origem de forma aditiva e testada. Segregar campos públicos, cancelar publicação por tenant como rollback sem apagar reservas. Cobrir duplicação, spam, confirmação concorrente, DST, criação de cliente e cancelamento. | Alto, risco de abuso, concorrência e exposição.                               |
| Após 11    | Introduzir segunda vertical comercial e decidir que repositórios partilhar. Rever localização, armazenamento, retenção e observabilidade com dados medidos.                                                          | Mover dados apenas após inventário e reconciliação. Testar a segunda vertical e paridade Barber.                                                                                                                                               | Alto se houver consolidação física.                                           |

Caso alguma etapa futura exija migração de dados, começar por esquema aditivo com FKs de tenant e chaves de origem estáveis. Ensaiar restauro e backfill idempotente em cópia sintética representativa, comparar contagens e somas por tenant e moeda, manter IDs e snapshots, fazer leitura em paralelo e conservar a fonte como referência até aprovação. Se a nova versão aceitar escritas exclusivas, preparar reconciliação reversa e ensaiar recuperação antes de ativar. A reversão operacional deve manter os dados produzidos durante a transição.

## Simulação de expansão

| Segmento         | Direto e configurável                                                                                                                      | Adaptações e extensões                                                                                                                                                            | Complexidade e risco                                                                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Hairdresser      | Core, sessão, organização e shell. Durações, catálogo, horários e branding podem manter o modelo de política após exposição da capacidade. | Adaptar clientes, profissionais, agenda, pagamentos, notificações e relatórios por contratos. Testar coloração e etapas/recursos se o produto exigir.                             | Média. Evitar duplicação de clientes em empresas mistas e conflitos do mesmo profissional. |
| Dentist          | Core, organização e identidade. Configurações de horário e duração continuam úteis quando expostas ao módulo.                              | Agenda pode exigir cadeira, sala e tratamento. Separar prontuário e historial clínico do contacto comercial. Usar permissões especializadas e notificações com informação mínima. | Alta. A divulgação entre módulos e a auditoria clínica condicionam o desenho.              |
| Personal Trainer | Core, workspace e componentes comuns. Sessão individual é próxima de marcação atual após adaptação.                                        | Sessões em grupo exigem reserva por capacidade, pacotes exigem consumo e estorno, recorrência exige série e exceções. Plano de treino é extensão própria.                         | Média a alta. Concorrência, cancelamentos e validade de créditos são dependências.         |

Sprints 9, 10 e 11 podem manter a ordem prevista após os controlos de entrada da Sprint 9. A 11 depende ainda da autoria pública, da política de contacto e da validação de abuso e concorrência. O âmbito de refatoração deve seguir o primeiro consumidor de cada capacidade.
