import { cpSync, existsSync } from 'node:fs';

cpSync('public', '.next/standalone/public', { recursive: true });
cpSync('.next/static', '.next/standalone/.next/static', { recursive: true });
if (existsSync('data')) {
  cpSync('data', '.next/standalone/data', { recursive: true });
}
console.log('Standalone assets prepared. Run npm start to preview.');
