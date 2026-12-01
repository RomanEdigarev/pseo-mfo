import fs from 'node:fs';
import path from 'node:path';
import { isBlockedBrandText } from '../src/lib/firewall-guard.ts';

const IGNORE_DIRS = new Set(['node_modules', '.next', '.git', 'dist', 'coverage']);
const IGNORE_FILES = new Set(['AGENTS.md', 'src/lib/firewall-guard.ts']);

function walk(dir, collected = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, collected);
    } else if (/\.(ts|tsx|js|mjs|cjs|json|md|sql|css|ya?ml|html|svg)$/i.test(entry.name) || entry.name === '.env.example') {
      if (!IGNORE_FILES.has(path.relative(process.cwd(), full))) {
        collected.push(full);
      }
    }
  }
  return collected;
}

const violations = [];
for (const file of walk(process.cwd())) {
  const content = fs.readFileSync(file, 'utf8');
  if (isBlockedBrandText(content) || /sk-[a-zA-Z0-9]{20,}/.test(content)) {
    violations.push(`${path.relative(process.cwd(), file)} -> blocked brand or credential`);
  }
}

if (violations.length > 0) {
  console.error('Firewall check FAILED:\n' + violations.join('\n'));
  process.exit(1);
}

console.log('Firewall check PASSED.');
