import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

export const divergenceStatusSchema = z.enum(['in_sync', 'ahead', 'behind', 'diverged', 'detached']);

export const preflightReportSchema = z.object({
  gitSha: z.object({
    full: z.string().regex(/^[0-9a-f]{40}$/i),
    short: z.string().length(7),
  }),
  branch: z.string().min(1),
  isDirty: z.boolean(),
  dirtyFiles: z.array(z.string()),
  divergenceFromMain: z.object({
    ahead: z.number().int().nonnegative(),
    behind: z.number().int().nonnegative(),
    baseSha: z.string().nullable(),
    status: divergenceStatusSchema,
  }),
  migrations: z.object({
    sqlFiles: z.array(z.string()),
    journalEntries: z.array(z.string()),
    journalInSync: z.boolean(),
    untrackedSql: z.array(z.string()),
    missingSnapshots: z.array(z.string()),
  }),
  expectedDockerTag: z.string().regex(/^opora-web:[0-9a-f]{7}$/i),
  dockerfileSafetyCheck: z.object({
    passed: z.boolean(),
    copiesEnvFiles: z.boolean(),
    docsIgnored: z.boolean(),
    details: z.array(z.string()),
  }),
  deployedSha: z.string().nullable(),
  deployedDiffWarning: z.string().nullable(),
  readyForRelease: z.boolean(),
  blockers: z.array(z.string()),
});

export type PreflightReport = z.infer<typeof preflightReportSchema>;

const journalSchema = z.object({
  entries: z.array(
    z.object({
      idx: z.number().int().nonnegative(),
      tag: z.string().min(1),
    }),
  ),
});

const healthResponseSchema = z.object({
  status: z.string(),
  releaseSha: z.string().min(1),
});

export function parseGitStatusPorcelain(output: string): { isDirty: boolean; dirtyFiles: string[] } {
  const dirtyFiles = output
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
  return { isDirty: dirtyFiles.length > 0, dirtyFiles };
}

export function parseRevListCounts(output: string): { behind: number; ahead: number } {
  const trimmed = output.trim();
  const match = /^(\d+)\s+(\d+)$/.exec(trimmed);
  if (!match) {
    throw new Error(`Unexpected git rev-list output: ${trimmed}`);
  }
  return {
    behind: Number(match[1]),
    ahead: Number(match[2]),
  };
}

export function classifyDivergence(ahead: number, behind: number, detached: boolean): PreflightReport['divergenceFromMain']['status'] {
  if (detached) return 'detached';
  if (ahead === 0 && behind === 0) return 'in_sync';
  if (ahead > 0 && behind === 0) return 'ahead';
  if (ahead === 0 && behind > 0) return 'behind';
  return 'diverged';
}

export function checkMigrationsSync(
  sqlFiles: readonly string[],
  journalRaw: string,
  snapshotFiles?: readonly string[],
): PreflightReport['migrations'] {
  const parsed = journalSchema.parse(JSON.parse(journalRaw));
  const journalEntries = parsed.entries.map((entry) => entry.tag);
  const journalSet = new Set(journalEntries);
  const sortedSql = [...sqlFiles].sort();
  const sqlStems = new Set(sortedSql.map((file) => file.replace(/\.sql$/i, '')));

  const untrackedSql = sortedSql.filter((file) => !journalSet.has(file.replace(/\.sql$/i, '')));
  const missingSql = journalEntries.filter((tag) => !sqlStems.has(tag));

  const snapshotSet = snapshotFiles ? new Set(snapshotFiles) : null;
  const missingSnapshots = snapshotSet
    ? parsed.entries
        .map((entry) => `${String(entry.idx).padStart(4, '0')}_snapshot.json`)
        .filter((expected) => !snapshotSet.has(expected))
    : [];

  return {
    sqlFiles: sortedSql,
    journalEntries,
    journalInSync: untrackedSql.length === 0 && missingSql.length === 0 && missingSnapshots.length === 0,
    untrackedSql,
    missingSnapshots,
  };
}

export function checkDockerfileSafety(dockerfileContent: string, dockerignoreContent: string): PreflightReport['dockerfileSafetyCheck'] {
  const copyLines = dockerfileContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^(?:COPY|ADD)\b/i.test(line));

  const copiesEnvFiles = copyLines.some((line) => /(?:^|\s)\.env(?:\*|\.[a-z0-9_-]+)?(?:\s|$)/i.test(line));
  const ignoreLines = dockerignoreContent.split(/\r?\n/).map((line) => line.trim());
  const docsIgnored = ignoreLines.some((line) => line === 'docs/' || line === 'docs');
  const envIgnored = ignoreLines.some((line) => line === '.env' || line === '.env.*');

  const details: string[] = [];
  if (copiesEnvFiles) details.push('Dockerfile references .env* in COPY/ADD');
  if (!docsIgnored) details.push('docs/ is not excluded in .dockerignore');
  if (!envIgnored) details.push('.env is not excluded in .dockerignore');

  return {
    passed: !copiesEnvFiles && docsIgnored && envIgnored,
    copiesEnvFiles,
    docsIgnored,
    details,
  };
}

export function evaluatePreflight(input: Omit<PreflightReport, 'readyForRelease' | 'blockers'>): PreflightReport {
  const blockers: string[] = [];
  if (input.isDirty) {
    blockers.push(`Working tree is dirty (${input.dirtyFiles.length} file(s))`);
  }
  if (!input.migrations.journalInSync) {
    const details = [...input.migrations.untrackedSql, ...input.migrations.missingSnapshots];
    blockers.push(`Migrations journal out of sync: ${details.join(', ') || 'missing SQL file'}`);
  }
  if (!input.dockerfileSafetyCheck.passed) {
    blockers.push(...input.dockerfileSafetyCheck.details);
  }
  if (input.divergenceFromMain.status === 'behind' || input.divergenceFromMain.status === 'diverged') {
    blockers.push(`Branch ${input.branch} is ${input.divergenceFromMain.status} relative to target branch`);
  }

  return preflightReportSchema.parse({
    ...input,
    readyForRelease: blockers.length === 0,
    blockers,
  });
}

function runGit(args: readonly string[], cwd: string): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' });
}

function resolveTargetRef(targetBranch: string, cwd: string): string | null {
  for (const candidate of [targetBranch, `origin/${targetBranch}`]) {
    try {
      runGit(['rev-parse', '--verify', '--quiet', candidate], cwd);
      return candidate;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export function parseCliArgs(argv: readonly string[]): {
  json: boolean;
  targetBranch: string;
  deployedUrl: string | null;
} {
  let json = false;
  let targetBranch = 'main';
  let deployedUrl: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg === '--target-branch') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--target-branch requires a branch name');
      targetBranch = value;
      i += 1;
    } else if (arg === '--deployed-url') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--deployed-url requires a URL');
      deployedUrl = value;
      i += 1;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { json, targetBranch, deployedUrl };
}

async function fetchDeployedSha(deployedUrl: string): Promise<{ sha: string | null; error: string | null }> {
  try {
    const parsedUrl = new URL(deployedUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return { sha: null, error: 'Unsupported URL protocol for --deployed-url' };
    }
    const response = await fetch(parsedUrl.toString(), {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { sha: null, error: `Health endpoint returned HTTP ${response.status}` };
    }
    const body = healthResponseSchema.safeParse(await response.json());
    if (!body.success) {
      return { sha: null, error: 'Health endpoint returned invalid payload' };
    }
    return { sha: body.data.releaseSha, error: null };
  } catch (error) {
    return { sha: null, error: error instanceof Error ? error.message : 'Failed to fetch deployed health URL' };
  }
}

export async function buildPreflightReport(options: {
  cwd?: string;
  targetBranch?: string;
  deployedUrl?: string | null;
} = {}): Promise<PreflightReport> {
  const cwd = options.cwd ?? process.cwd();
  const targetBranch = options.targetBranch ?? 'main';

  const fullSha = runGit(['rev-parse', 'HEAD'], cwd).trim();
  const shortSha = fullSha.slice(0, 7);
  const branch = runGit(['rev-parse', '--abbrev-ref', 'HEAD'], cwd).trim();
  const detached = branch === 'HEAD';

  const { isDirty, dirtyFiles } = parseGitStatusPorcelain(runGit(['status', '--porcelain'], cwd));

  const targetRef = resolveTargetRef(targetBranch, cwd);
  let ahead = 0;
  let behind = 0;
  let baseSha: string | null = null;
  if (targetRef) {
    const counts = parseRevListCounts(runGit(['rev-list', '--left-right', '--count', `${targetRef}...HEAD`], cwd));
    ahead = counts.ahead;
    behind = counts.behind;
    baseSha = runGit(['merge-base', targetRef, 'HEAD'], cwd).trim();
  }

  const drizzleDir = path.join(cwd, 'drizzle');
  const sqlFiles = existsSync(drizzleDir)
    ? readdirSync(drizzleDir).filter((file) => file.endsWith('.sql'))
    : [];
  const metaDir = path.join(drizzleDir, 'meta');
  const journalPath = path.join(metaDir, '_journal.json');
  const journalRaw = existsSync(journalPath) ? readFileSync(journalPath, 'utf8') : '{"entries":[]}';
  const snapshotFiles = existsSync(metaDir)
    ? readdirSync(metaDir).filter((file) => /^\d{4}_snapshot\.json$/.test(file))
    : [];
  const migrations = checkMigrationsSync(sqlFiles, journalRaw, snapshotFiles);

  const dockerfileContent = existsSync(path.join(cwd, 'Dockerfile'))
    ? readFileSync(path.join(cwd, 'Dockerfile'), 'utf8')
    : '';
  const dockerignoreContent = existsSync(path.join(cwd, '.dockerignore'))
    ? readFileSync(path.join(cwd, '.dockerignore'), 'utf8')
    : '';
  const dockerfileSafetyCheck = checkDockerfileSafety(dockerfileContent, dockerignoreContent);

  let deployedSha: string | null = null;
  let deployedDiffWarning: string | null = null;
  if (options.deployedUrl) {
    const deployed = await fetchDeployedSha(options.deployedUrl);
    deployedSha = deployed.sha;
    if (deployed.error) {
      deployedDiffWarning = `Health check error: ${deployed.error}`;
    } else if (deployedSha !== shortSha) {
      deployedDiffWarning = `Deployed SHA (${deployedSha}) differs from local HEAD (${shortSha})`;
    }
  }

  return evaluatePreflight({
    gitSha: { full: fullSha, short: shortSha },
    branch,
    isDirty,
    dirtyFiles,
    divergenceFromMain: {
      ahead,
      behind,
      baseSha,
      status: classifyDivergence(ahead, behind, detached),
    },
    migrations,
    expectedDockerTag: `opora-web:${shortSha}`,
    dockerfileSafetyCheck,
    deployedSha,
    deployedDiffWarning,
  });
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const report = await buildPreflightReport({
    targetBranch: args.targetBranch,
    deployedUrl: args.deployedUrl,
  });

  if (args.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    return;
  }

  process.stdout.write(`Branch: ${report.branch} (${report.gitSha.short})\n`);
  process.stdout.write(`Expected Docker tag: ${report.expectedDockerTag}\n`);
  process.stdout.write(`Ready for release: ${report.readyForRelease}\n`);
  if (report.blockers.length > 0) {
    process.stdout.write(`Blockers:\n- ${report.blockers.join('\n- ')}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
