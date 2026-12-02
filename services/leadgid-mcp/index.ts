import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { Pool } from 'pg';
import { getLeadgidMcpEnv } from '../../src/lib/env';
import { LeadgidClient } from './client';
import { createLeadgidMcp } from './server';

async function main() {
  const { token, markingPlatformId, databaseUrl, pilotOffers } = getLeadgidMcpEnv();
  const database = databaseUrl ? new Pool({
    connectionString: databaseUrl,
    options: '-c default_transaction_read_only=on -c statement_timeout=6000',
    connectionTimeoutMillis: 5000,
    max: 2,
    allowExitOnIdle: true,
  }) : undefined;
  database?.on('error', () => console.error('Leadgid MCP: отключилось соединение с PostgreSQL.'));
  const server = createLeadgidMcp({ api: new LeadgidClient(token), database, pilotOffers, markingPlatformId });
  server.server.onclose = () => {
    void database?.end().catch(() => console.error('Leadgid MCP: ошибка при закрытии PostgreSQL.'));
  };
  await server.connect(new StdioServerTransport());
}

void main().catch((error: unknown) => {
  const configError = error instanceof Error && error.message.startsWith('Invalid MCP environment:');
  console.error(configError ? error.message : 'Leadgid MCP: не удалось запустить сервер.');
  process.exitCode = 1;
});
