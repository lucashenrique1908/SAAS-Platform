# Auditoria de segurança — Sprint 15

## Auditoria dos cinco blocos

O CSV atualizado contém as 333 operações anteriores e nove novas. Para cada método e caminho há perfil, escopo, limite de autorização esperado, tipos de entrada declarados, proteção transversal, localização da implementação, evidência de teste e risco residual. O script extrai os parâmetros e decoradores. A coluna objectBoundary classifica o objeto que deve ser protegido, sem inferir a correção de consultas SQL a partir do nome do controlador.

O caso E2E «checks authentication and foreign membership for every registered controller operation» percorre os metadados reais no ModulesContainer. Usa os guards da aplicação com repositórios de associação controlados. Entre as 342 operações, 306 exigem sessão, 240 passam pelo guard organizacional, 32 têm os três guards administrativos, cinco usam o de inscrição MFA e 29 dependem da sessão e regras de serviço. As 36 públicas para o guard de sessão incluem callbacks com assinatura e credenciais alternativas. O teste não dispara operações destrutivas para cada rota. A evidência de sessão é separada da evidência de autorização por objeto.

- A alteração de organização agora exige owner ou admin na rota. A desativação exige owner. Mantêm-se as verificações transacionais do serviço. As operações de inscrição profissional limitam a conta ao utilizador da sessão, profissional ativo e organização atual.
- A orientação verifica o âmbito antes da chamada e novamente antes de devolver o resultado. O histórico é filtrado pelo utilizador e pelos contextos ainda autorizados. Vagas de recrutamento exigem owner ou admin. A preparação para entrevistas utiliza vagas publicadas e abertas.
- Recibos Twilio e Resend têm chaves separadas por fornecedor, sem telefone, conteúdo ou endereço na tabela de eventos. A consulta do proprietário deriva a organização do envio original. A assinatura Twilio depende do URL HTTPS público exato configurado no servidor. A prova de entrega é independente da aceitação inicial de envio.
- A monitorização só aceita resultados do CI com HMAC e janela de cinco minutos. O par execução/tentativa é único. A leitura exige administração local e MFA. Não é um canal de execução remota.

O teste de dois cenários dirigido passou em 146,18 s. Permanecem por provar as variantes negativas de cada associação interna no serviço, incluindo revogação no decurso de pedidos, recursos encadeados de portais, partilhas de ficheiros e mutações concorrentes de funções. A tabela não constitui certificação de ausência de IDOR.

## Registo anterior

## Revisão de autorizações e dependências

O [inventário de rotas](SAAS_SPRINT_15_AUTHORIZATIONS.csv) inclui 333 operações HTTP declaradas nos controladores NestJS. O script scripts/sprint-15-authorizations.cjs usa a árvore sintática TypeScript e regista método, caminho, operação, acesso, guards, perfis e permissões. O CI compara o CSV com o código com --check. Uma alteração de inventário exige revisão. A extração não executa os serviços, não avalia metadados dinâmicos nem demonstra isolamento por linha.

| Grupo                           | Total | Revisão                                                                                                                                                                                                                             |
| ------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Organização                     | 237   | A pesquisa da organização ativa precede a associação utilizador/organização. A verificação de perfis e permissões é complementada por guards de módulo e capacidade. Nos serviços rever cada filtro por identificador e organização |
| Administração                   | 31    | PlatformAdminGuard, LocalPlatformAdminGuard e PlatformMfaGuard em conjunto, incluindo métricas, incidentes, filas e alterações de métodos                                                                                           |
| Segundo fator                   | 5     | EnrollmentGuard permite inscrição ou verificação do próprio fator. Não constitui acesso às operações de administração                                                                                                               |
| Sessão sem guard específico     | 27    | Perfil, sessões, faturação própria, suporte, privacidade e organizações. Reativação e remoção permanente verificam o proprietário sob bloqueio transacional no serviço, incluindo suspensão administrativa                          |
| Públicas para o guard de sessão | 33    | Incluem autenticação, páginas públicas, saúde, webhooks assinados, OAuth com estado de uso único, reservas e portais por ligação. A API externa valida a credencial, escopo, expiração, revogação e projeto no serviço              |

O novo E2E testa acesso cruzado, separação da exportação de dados, bloqueio de encerramento alheio, restrições administrativas e perda de privilégios na mesma sessão. Há casos específicos para pagamentos, profissionais, convites, portais, perfis, ficheiros e eventos de projetos. O retorno OAuth volta a verificar associação e módulo antes da gravação. A renovação usa uma atualização condicional para impedir que uma autorização revogada seja recriada. O teste de paginação atravessa uma fronteira de dígitos para o identificador bigint. A cobertura de cada operação por perfil, objeto e estado de revogação continua incompleta.

### Exposição da árvore instalada

A auditoria devolveu 11 pacotes com severidade moderada e zero ocorrências ao omitir desenvolvimento. São minimatch, @nestjs/cli, @ts-morph/common, ts-morph, shadcn, typescript-eslint e @typescript-eslint/{eslint-plugin,parser,type-utils,typescript-estree,utils}. O relatório inclui dependências transitivas da mesma causa. Não representa onze defeitos independentes.

- [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) afeta versões desde 7 até antes de 11.0.1. A amplificação de padrões pode consumir recursos ao processar globs.
- [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) abrange 7.4.0 a 11.0.7 inclusive. O escape pode produzir correspondências diferentes do literal pretendido.

Os caminhos instalados expõem as ferramentas de compilação, análise e geração de código. Não confiar em padrões fornecidos externamente, limitar recursos dos runners, não entregar segredos a jobs de contribuição externa e separar dependências de desenvolvimento dos artefactos publicados. Atualizar consumidores quando suportarem versões corrigidas e validar a árvore antes de remover o risco residual. Não foi aplicada substituição global, atualização major forçada ou alteração do lockfile nesta revisão.

## Histórico

SharedLimitsGuard complementa os contadores NestJS com INSERT ON CONFLICT em request_limits para escritas de autenticação, cobrança, suporte, agendamento público e upload. A identidade deriva da sessão ou do IP. A API v1 consome o limite por credencial na transação, portanto falhas com rollback não contam nesse segundo limite. REQUEST_LIMIT_AUTH, REQUEST_LIMIT_BILLING, REQUEST_LIMIT_SUPPORT, REQUEST_LIMIT_BOOKING, REQUEST_LIMIT_UPLOAD e REQUEST_LIMIT_INTEGRATION só podem reduzir os máximos técnicos. Verificar proxy, concorrência, isolamento e bloqueios com múltiplas instâncias. O guard partilhado não executa em NODE_ENV de teste, onde os fluxos de autenticação são repetidos. O teste unitário do contador não comprova concorrência real.

A consulta inicial ao npm devolveu 16 moderadas e uma crítica. Em produção, uma moderada e uma crítica. O caminho de produção para cross-spawn inclui argon2 e cross-env. ESLint e shadcn também o utilizam. Hono vem do SDK MCP de shadcn. O Vitest do frontend tinha mocker distinto do backend. Minimatch 10 aparece em Nest CLI, ts-morph e TypeScript ESLint. A versão 3 usada por ESLint fica fora do intervalo reportado. Evitar padrões glob não confiáveis e isolar CI enquanto os consumidores de minimatch 10 não suportarem uma versão corrigida. Uma substituição global também afetaria ESLint 3.x de minimatch.

A pesquisa local usou git log --all -G com nomes de ficheiro e rg -l no diretório de trabalho, excluindo .env*, dependências, Git e evidências. Sem resultados no histórico para os padrões usados. Ocorrências em .next de padrões Meta e Resend embutidas em identificadores maiores exigem triagem. Não houve inspeção de publicações remotas. Gitleaks já existe no CI. Se houver confirmação, revogar e rodar no fornecedor, atualizar os ambientes, investigar utilização e registar apenas categoria, commit e localização.

A aplicação tem guards globais, ValidationPipe com whitelist e rejeição de propriedades desconhecidas, e MFA administrativo. O novo suporte associa pedidos à sessão, limita a criação por IP e protege a fila com os três guards administrativos. Falta a revisão integral de rotas por operação, DTOs, limites distribuídos, sessões, headers e vetores de abuso. O teste de isolamento de pedidos exige o banco E2E.
