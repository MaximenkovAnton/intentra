// Shared execution policies: the rules that keep a job cheap on context and prove a result in the
// project, not on one machine. The orchestrator stage prompts and the seeded agent goals carry the
// same text, so a change here reaches every stage.

export const LONG_OUTPUT_POLICY =
  'Run a command that can print a long log — the full suite, e2e, a container or database start, an install — in a subagent that returns the exit code and the lines that prove or disprove the result; paste that excerpt, never the log.';

export const ONE_PROOF_POLICY =
  'Run each command once on this worktree: a gate an earlier stage recorded on the same tree is proof, so re-run only a stale or missing one and say why it was stale.';

export const TEST_ISOLATION_POLICY =
  'A test that needs a database, a port, a service or a clock creates its own isolated environment — a throwaway schema or container, a free port, a temporary directory, a fixed clock — and cleans it up; it reads no developer database or fixed port, and another run starts from the same clean state.';

// A package manager that cannot write its usual store inside the sandbox tends to create one
// inside the worktree; the runner commits the worktree, so that store would become part of the
// branch. Keep caches out of the worktree.
export const WORKTREE_CACHE_POLICY =
  'Keep package-manager and tool caches out of the worktree: point a store or cache directory at a temporary path outside the repository, and do not add a generated cache to the commit.';

export const DELIVERY_DOCUMENTS_POLICY =
  'A delivery carries the documents it owes in the same commit: a date-named ADR when a decision outlives the change, docs/architecture/ when the shape moves, docs/capabilities/ when observable behaviour changes, and AGENTS.md when a convention or a command changes.';

export const ARCHITECTURE_TEST_POLICY =
  'Every architecture rule the project names has a test that fails on the violating import, one assertion per rule. A change that adds a module, a port, an adapter or a dependency direction names that test and keeps it green; when the project has none, the plan creates it, and a new one is proved by its negative run: break the rule, quote the failure, restore it and quote the pass.';
