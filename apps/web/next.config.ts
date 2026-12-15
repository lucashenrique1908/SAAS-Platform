/**
 * Responsabilidade: definir as configurações do Next.js.
 *
 * Funcionamento: ajusta opções do framework que influenciam o desenvolvimento e a compilação.
 *
 * Arquitetura: é lido pelo Next.js ao executar os comandos da aplicação frontend.
 */
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.LOCAL_LOW_MEMORY_BUILD === "1"
    ? {
        staticPageGenerationTimeout: 240,
        experimental: { cpus: 1, staticGenerationMaxConcurrency: 1 },
      }
    : {}),
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
