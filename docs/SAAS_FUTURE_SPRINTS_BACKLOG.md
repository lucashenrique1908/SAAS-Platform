# Backlog de sprints futuras

## Fornecedores

Avaliar as opções, custos, substituição, operação e requisitos técnicos do inventário. [Preparação de fornecedores](SAAS_EXTERNAL_PROVIDERS_READINESS.md)

## Segurança e privacidade

- Inventariar dados pessoais, snapshots, logs, transferências e subprocessadores. Definir política de privacidade, consentimento, retenção e tratamento dos pedidos de exportação, anonimização e eliminação com avaliação de RGPD.
- Preparar auditoria, ameaças por fluxo, testes de isolamento, segurança de infraestrutura, gestão de secrets, rotação e resposta a incidentes.
- Definir cópias de segurança, cifragem, permissões e ensaios de recuperação de desastre.
- Definir domínio e permissões próprios para futuros dados clínicos Dentist, com acesso mínimo, trilhos de auditoria e retenção específica.

O código atual inclui proteção de origem/CSRF, autorização do workspace, token de gestão com hash e limites por rota. Antes da produção, falta fechar a verificação de identidade, a recuperação, o abuso distribuído, a validação de isolamento e as políticas operacionais de dados.

## Expansão vertical

Hairdresser e Personal Trainer podem reutilizar política de publicação, disponibilidade, identidade, contratos de adaptador, cálculos e componentes de seleção. Dentist pode usar o mesmo agendamento administrativo com um domínio clínico separado. O Developer continua independente da agenda. A expansão do Developer e a criação dos restantes módulos exigem escopo próprio.

## Integração global

- Montar matriz de regressão desde a Sprint 1 e executar fluxos cruzados entre Core e verticais.
- Medir carga, contenção, concorrência, recuperação, segurança e capacidade de operação.
- Validar ambientes, fornecedores reais autorizados, observabilidade, backups e restauração.
- Preparar critérios de lançamento e rollback de produção, com responsabilidade e métricas verificáveis.

## Missão definitiva da Sprint 11

Antes da produção, validar retenção do histórico de identidade, rotação de chaves HMAC, observabilidade de entrega, fornecedores reais e abuso entre réplicas. Manter as provas de contactos separadas da autenticação do workspace.

## Verificação de 4 de dezembro de 2026

Na próxima validação integrada, recolher evidência de recuperação do catálogo, concorrência PostgreSQL e paridade entre Financeiro e Relatórios com os mesmos filtros. Antes da produção, ensaiar entrega e falhas dos fornecedores reais, retenção e rotação da identidade pública, backups e recuperação, abuso distribuído e observabilidade.
