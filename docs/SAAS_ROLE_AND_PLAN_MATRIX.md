# Matriz de papéis e planos

| Papel       | Escopo                                                                                                |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| Super Admin | Administração global local, independente de membership, com auditoria e reautenticação de alterações. |
| Owner       | Gestão do workspace e das credenciais dos seus projetos externos.                                     |
| Admin       | Operações permitidas pelas regras existentes do workspace.                                            |
| Member      | Operações concedidas pela membership e pelo recurso.                                                  |
| Customer    | Dados próprios nos fluxos autorizados do cliente final.                                               |

| Plano   | Escopo                                                                       |
| ------- | ---------------------------------------------------------------------------- |
| Free    | Conta por padrão e limites de criação do Free.                               |
| Premium | Benefícios da conta. Um workspace herda os benefícios do Owner patrocinador. |
| Privado | Concessão manual por conta e regras do plano persistido.                     |

Papel diz quem pode executar a operação. O plano pode restringir capacidades ou quantidades adicionais. O módulo e o estado do workspace continuam a ser verificados pelos guards existentes. Uma credencial de integração vale apenas para o seu projeto e escopos.
