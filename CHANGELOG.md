# Changelog

All notable changes to Intentra are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Review convergence: a review pass now waits for every lens before it decides, so the first
  `changes` no longer cancels the remaining reviewers; a changes pass carries all its findings and
  reopens build only for the tasks those findings cover, instead of re-running the whole plan per
  finding. A blocked review now carries its findings and, when resumed, reopens the build with
  them instead of re-running the same reviewers on unchanged bytes, and a review approve is no
  longer dropped while a sibling lens still has a blocking finding open.
- The seeded review lenses name only finding classes the protocol accepts (`code-defect` was
  listed in their instructions but rejected by the schema, which closed the runner socket).

## [0.3.0] - 2026-11-29

### Added

- AI agent team: the instance administrator edits a global catalogue of agents and skills in the
  «Команда агентов» screen; the orchestrator selects an agent by stage and, for build tasks, by
  stack (or by review lens), puts a matching agent section first in the job prompt and sends the
  agent's skill catalogue in the payload, so the runner MCP tools `skills_list`/`skill_load` can
  load only the skills the task needs.
- Built-in catalogue: 23 agents (the agile pipeline team plus the Intentra stage agents
  `product-front-office`, `spec-writer`, `planner`, `verifier`, `rust-dev` and the
  `general-purpose` fallback) and 13 skills, seeded once into an empty database.

### Changed

- Dev agents, including the `general-purpose` fallback, verify a change with the linters and only
  the unit/integration tests it touches; the full unit/integration suite, e2e and architecture
  tests run once at the `verify` stage.
- The workspace version is now `0.3.0`; `intentra-runner --version` and the `hello` message report it.

### Security

- The instance administrator (`users.is_admin`, members of the OIDC group `intentra-admins`) no
  longer bypasses project membership: project, intent, memory, runner, notification and SSE
  surfaces require a `project_members` row. Instance-wide administration, including the
  `/api/admin/agents*` and `/api/admin/skills*` catalogue, is guarded by `requireAdmin`; release
  publication stays behind the publish token. The decision, its consequences and the rollback are
  in [ADR-0009](docs/adr/0009-intentra-administrator-and-agent-team.md).

## [0.2.0] - 2026-11-27

### Added

- Signed runner releases: one tag builds the `intentra-runner` binary for five targets, publishes
  the archives with their SHA-256 checksums and an Ed25519-signed `update-manifest.json` on GitHub
  Releases.
- Self-update: the runner checks the centre for a newer release, verifies the manifest signature and
  the archive checksum, replaces the binary only when no job is active, and rolls back when the new
  binary fails to start.

### Changed

- The workspace version is now `0.2.0`; `intentra-runner --version` and the `hello` message report it.

[Unreleased]: https://github.com/MaximenkovAnton/intentra/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/MaximenkovAnton/intentra/compare/v0.1.0...v0.2.0
