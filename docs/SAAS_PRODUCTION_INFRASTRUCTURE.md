# Infraestrutura e reversão

Separar projetos e segredos por ambiente. Manter desenvolvimento em 5432, teste em 5433 e demo em 5434. Para staging e produção usar bases, papéis, origens HTTPS, logs, armazenamento e endpoints de webhook distintos. Injetar configurações privadas na API. Configurar API_BASE_URL no servidor Next e FRONTEND_BASE_URL no frontend e API. Usar o hostname Neon com certificado válido e endpoint de pool na aplicação. Para migrations usar conexão direta autorizada. O limite inicial técnico é cinco conexões por processo. Dimensionar pelo total de réplicas e reservar capacidade administrativa.

Preparar o mesmo SHA no GitHub para Vercel e Render. Executar npm ci na raiz, npm run build --workspace=apps/api e npm run start:prod --workspace=apps/api no backend. Compilar apps/web no frontend. Validar o caminho de dist, a porta injetada e variáveis de ambiente em staging. Exigir revisão, CI verde e aprovação manual de ambiente no GitHub. Não há deploy no workflow.

Antes da promoção, validar backup, aplicar apenas expansão compatível e confirmar GET /health, página de preços, login e consulta autenticada. Em falha parar promoção, repor artefactos do SHA anterior, repetir smoke tests e manter as tabelas novas. O down de suporte elimina dados e só deve ser ensaiado sem dados reais. Adiar remoções para depois da janela de reversão. Falta ensaio em ambiente isolado.
