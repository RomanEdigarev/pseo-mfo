import { loadEnvConfig } from '@next/env';

// CLI entrypoints use the same .env loading rules as Next.js.
loadEnvConfig(process.cwd());
