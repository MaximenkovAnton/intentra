import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const adrPath = 'docs/adr/2026-12-20-workflow-verification.md';

const collapse = (text: string): string => text.replace(/`/g, '').replace(/\s+/g, ' ');

const readDoc = (relativePath: string): string =>
  collapse(readFileSync(join(repoRoot, relativePath), 'utf8'));

const documents = [
  'docs/architecture/overview.md',
  'docs/capabilities/index.md',
  'docs/runbook.md',
  'AGENTS.md',
] as const;

const requiredStatements: readonly {
  readonly name: string;
  readonly checks: readonly string[];
}[] = [
  {
    name: 'task ownership of DoD files',
    checks: [
      'each task owns its DoD files',
      'its task verify checks must lie inside its task paths and not in a dependency task\'s paths',
      'blocking finding',
    ],
  },
  {
    name: 'validator rejection of dependent docs or tests splits',
    checks: [
      'rejects a dependent docs, research or tests task',
      'acceptance criteria or DoD cover a dependency\'s changed behaviour',
      'independent task or a setup-only dependent task stays valid',
    ],
  },
  {
    name: 'intent verify mechanical whitelist and ownership routing',
    checks: [
      'mechanical whitelist',
      'documented project generator command',
      'resolving a merge conflict',
      'hand edit is a test edit and is rejected',
      'intent branch tip unchanged',
      'owning task',
      'returns the whole plan',
    ],
  },
  {
    name: 'origin/main sync before intent verify',
    checks: [
      'fetches origin/main',
      'merges it into the intent branch',
      'existing resolver',
      'no fallback to the local base',
    ],
  },
  {
    name: 'runner commit contract and no git commit in stage prompts',
    checks: [
      'runner commits the worktree',
      'structured commitMessage',
      'non-empty structured message wins',
      'trimmed summary',
      'task label is the fallback',
      'no git commit',
      'rejects writes to .git',
    ],
  },
  {
    name: 'shared-store offline worktree setup',
    checks: [
      'shared pnpm store outside the worktree',
      'pnpm install --offline --frozen-lockfile',
      'no manual symlink',
      'enters the commit',
      'missing-package error',
    ],
  },
  {
    name: 'gate cache key and affected-gate rule',
    checks: [
      'gate cache lives outside the worktree',
      'hash of files in the gate\'s declared input paths',
      'the command',
      'the working directory',
      'the exact environment passed to the gate',
      'failed gates always rerun',
      'tree change',
      'declared input paths contain a changed file',
      'gates with no declared input paths',
    ],
  },
  {
    name: 'parallel test packages with isolated ports and databases',
    checks: [
      'independent test packages in parallel',
      'isolated ports and databases',
      'start and end time',
      'at least two packages overlap',
      'share a port or database',
      'sequential result',
    ],
  },
  {
    name: 'default max_concurrent_jobs of 3 with an interactive reserve slot',
    checks: [
      'default max_concurrent_jobs is 3',
      'advertises',
      'two batch',
      'interactive reserve slot',
      'dependent task verify waits',
    ],
  },
];

describe('workflow verification documentation', () => {
  it('documents the workflow conventions and the new ADR', () => {
    expect(existsSync(join(repoRoot, adrPath)), `${adrPath} must exist`).toBe(true);
    const adr = readDoc(adrPath);

    const filename = /^docs\/adr\/(\d{4}-\d{2}-\d{2})-workflow-verification\.md$/.exec(adrPath);
    expect(filename).not.toBeNull();
    const date = filename?.[1] ?? '';
    expect(date).toBe('2026-12-20');
    expect(adr).toContain(`# ${date}: Workflow verification`);
    expect(adr).toContain('Accepted');

    for (const section of [
      '## Context',
      '## Decision',
      '## Consequences',
      '## Alternatives',
      '## Rollback',
    ]) {
      expect(adr, `the ADR must contain ${section}`).toContain(section);
    }

    for (const literal of [
      'Each task owns its DoD files',
      'changed behaviour',
      'one reviewer',
      'no hard reviewer cap',
      'mechanical whitelist',
      'documented project generator command',
      'resolving a merge conflict',
      'hand edit',
      'intent branch tip unchanged',
      'owning plan task',
      'returns the whole plan',
      'e2e gate is retried once',
      'timeout files',
      'fetches origin/main',
      'merges it into the intent branch',
      'existing resolver',
      'no fallback to the local base',
      'structured commitMessage',
      'non-empty structured message wins',
      'trimmed summary',
      'task label is the fallback',
      'no git commit',
      'rejects writes to .git',
      'shared pnpm store',
      'pnpm install --offline --frozen-lockfile',
      'no manual symlink',
      'missing-package error',
      'declared input paths',
      'declared input paths contain a changed file',
      'working directory',
      'exact environment',
      'failed gates always rerun',
      'no declared input paths',
      'independent test packages in parallel',
      'isolated ports and databases',
      'start and end time',
      'sequential result',
      'max_concurrent_jobs',
      'interactive reserve slot',
      'pnpm -w e2e:visual',
      'pnpm -w e2e:pwa',
    ]) {
      expect(
        adr.toLowerCase(),
        `the workflow ADR must record ${literal}`,
      ).toContain(literal.toLowerCase());
    }

    for (const document of documents) {
      const text = readDoc(document);
      for (const statement of requiredStatements) {
        for (const check of statement.checks) {
          expect(
            text.toLowerCase(),
            `${document} must document ${statement.name}: missing "${check}"`,
          ).toContain(check.toLowerCase());
        }
      }
    }
  });
});
