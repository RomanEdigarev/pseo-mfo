import { describe, expect, it } from 'vitest';
import {
  checkDockerfileSafety,
  checkMigrationsSync,
  classifyDivergence,
  evaluatePreflight,
  parseCliArgs,
  parseGitStatusPorcelain,
  parseRevListCounts,
} from './preflight';

describe('release preflight helpers', () => {
  it('parses git status --porcelain output', () => {
    expect(parseGitStatusPorcelain('')).toEqual({ isDirty: false, dirtyFiles: [] });
    expect(parseGitStatusPorcelain(' M src/app/page.tsx\n?? tmp/test.txt\n')).toEqual({
      isDirty: true,
      dirtyFiles: [' M src/app/page.tsx', '?? tmp/test.txt'],
    });
  });

  it('parses git rev-list --left-right --count output and classifies divergence', () => {
    expect(parseRevListCounts('0\t3\n')).toEqual({ behind: 0, ahead: 3 });
    expect(parseRevListCounts('2 1')).toEqual({ behind: 2, ahead: 1 });
    expect(() => parseRevListCounts('invalid')).toThrow();

    expect(classifyDivergence(0, 0, false)).toBe('in_sync');
    expect(classifyDivergence(2, 0, false)).toBe('ahead');
    expect(classifyDivergence(0, 1, false)).toBe('behind');
    expect(classifyDivergence(2, 1, false)).toBe('diverged');
    expect(classifyDivergence(0, 0, true)).toBe('detached');
  });

  it('detects out-of-sync drizzle migrations and sets readyForRelease to false', () => {
    const journal = JSON.stringify({
      entries: [
        { idx: 0, tag: '0000_initial_schema' },
        { idx: 1, tag: '0001_mfo_scoring_terms' },
      ],
    });

    const inSync = checkMigrationsSync(
      ['0000_initial_schema.sql', '0001_mfo_scoring_terms.sql'],
      journal,
      ['0000_snapshot.json', '0001_snapshot.json'],
    );
    expect(inSync.journalInSync).toBe(true);
    expect(inSync.untrackedSql).toEqual([]);
    expect(inSync.missingSnapshots).toEqual([]);

    const missingSnapshot = checkMigrationsSync(
      ['0000_initial_schema.sql', '0001_mfo_scoring_terms.sql'],
      journal,
      ['0000_snapshot.json'],
    );
    expect(missingSnapshot.journalInSync).toBe(false);
    expect(missingSnapshot.missingSnapshots).toEqual(['0001_snapshot.json']);

    const outOfSync = checkMigrationsSync(
      ['0000_initial_schema.sql', '0001_mfo_scoring_terms.sql', '0002_untracked.sql'],
      journal,
    );
    expect(outOfSync.journalInSync).toBe(false);
    expect(outOfSync.untrackedSql).toEqual(['0002_untracked.sql']);

    const report = evaluatePreflight({
      gitSha: { full: 'a'.repeat(40), short: 'aaaaaaa' },
      branch: 'main',
      isDirty: false,
      dirtyFiles: [],
      divergenceFromMain: { ahead: 0, behind: 0, baseSha: 'a'.repeat(40), status: 'in_sync' },
      migrations: outOfSync,
      expectedDockerTag: 'opora-web:aaaaaaa',
      dockerfileSafetyCheck: { passed: true, copiesEnvFiles: false, docsIgnored: true, details: [] },
      deployedSha: null,
      deployedDiffWarning: null,
    });

    expect(report.readyForRelease).toBe(false);
    expect(report.blockers.some((b) => b.includes('0002_untracked.sql'))).toBe(true);
  });

  it('verifies Dockerfile and .dockerignore safety and prevents secret leakage in JSON', () => {
    const safe = checkDockerfileSafety('COPY package.json ./\nCOPY . .\n', 'node_modules\n.env\n.env.*\ndocs/\n');
    expect(safe.passed).toBe(true);

    const unsafe = checkDockerfileSafety('COPY .env.production .env\n', 'node_modules\n');
    expect(unsafe.passed).toBe(false);
    expect(unsafe.copiesEnvFiles).toBe(true);
    expect(unsafe.docsIgnored).toBe(false);

    const report = evaluatePreflight({
      gitSha: { full: 'b'.repeat(40), short: 'bbbbbbb' },
      branch: 'main',
      isDirty: false,
      dirtyFiles: [],
      divergenceFromMain: { ahead: 0, behind: 0, baseSha: 'b'.repeat(40), status: 'in_sync' },
      migrations: {
        sqlFiles: ['0000_initial_schema.sql'],
        journalEntries: ['0000_initial_schema'],
        journalInSync: true,
        untrackedSql: [],
        missingSnapshots: [],
      },
      expectedDockerTag: 'opora-web:bbbbbbb',
      dockerfileSafetyCheck: safe,
      deployedSha: null,
      deployedDiffWarning: null,
    });

    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('DATABASE_URL');
    expect(serialized).not.toContain('POSTBACK_SECRET');
    expect(serialized).not.toContain('INDEXNOW_KEY');
  });

  it('parses CLI flags cleanly', () => {
    expect(parseCliArgs(['--json', '--target-branch', 'main', '--deployed-url', 'https://opora-dolg.ru/api/health'])).toEqual({
      json: true,
      targetBranch: 'main',
      deployedUrl: 'https://opora-dolg.ru/api/health',
    });
    expect(() => parseCliArgs(['--unknown'])).toThrow();
  });
});
