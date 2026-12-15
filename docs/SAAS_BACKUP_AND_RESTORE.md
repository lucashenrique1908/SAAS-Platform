# Ensaio de restauro

O workflow usa .github/restore-drill.sh após os E2E no serviço efémero PostgreSQL 17 do GitHub. Confirma ambiente e identidade, cria dois pagamentos sintéticos, calcula SHA-256 do arquivo e restaura o esquema após renomear a origem. Compara IDs, cêntimos e restrições. A execução no CI está pendente. Este ensaio não cobre o conjunto de dados da aplicação.

Para operação combinar backup gerido com exportação independente cifrada, manifesto de objetos privados versionados e inventário de configuração sem valores secretos. Restringir leitura e restauro a operadores autorizados. Registar versão, hora, checksum e resultado. Alertar em falha. Restaurar primeiro em ambiente separado, comparar contagens, vínculos e totais financeiros, testar leitura de objetos e só promover com aprovação. Retenção e objetivos de recuperação aguardam decisão.
