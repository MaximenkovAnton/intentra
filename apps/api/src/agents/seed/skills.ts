export interface SeedSkill {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly body: string;
  readonly sourceUrl?: string;
}

export const SEED_SKILLS: readonly SeedSkill[] = [
  {
    slug: 'typescript-strict',
    title: 'Strict TypeScript',
    description: 'Types, absence, values, errors and structure for a strict NodeNext TypeScript codebase.',
    body: `# Strict TypeScript

- ESM everywhere. apps/api and packages/contracts compile with NodeNext, so every relative import carries the .js extension; apps/web uses the Bundler resolver.
- No any. At a trust boundary use unknown plus a narrowing guard; derive the type from the schema with z.infer.
- No non-null assertion where a runtime check belongs; no type assertion to silence the compiler; prefer satisfies over as.
- A discriminated union plus an exhaustive switch instead of optional flags; a literal union for a closed set.
- noUncheckedIndexedAccess is on: an index read returns T | undefined, so handle the undefined branch instead of asserting it away.
- verbatimModuleSyntax is on: type-only imports use import type; never rely on emit elision.
- Absence: model it in the type, choose undefined or null once per module and keep it; return a typed error instead of an optional field nobody checks.
- Values: readonly for data that must not change, ReadonlyArray for parameters, Map/Set for lookups, no mutation of shared objects, no hidden global state.
- Errors: catch unknown and narrow it, never swallow, one error type per boundary, no floating promise and no promise without a rejection path.
- Structure: named exports, no default exports, import from the module rather than a barrel, no circular imports, functions short enough to read at a glance, the project's conventions over your taste.
- Tests: Vitest, colocated under test/ for packages and apps/api; one behaviour per test; a table-driven case when only input and expected value differ.
- Prove it: pnpm -w typecheck, pnpm -w lint, and the targeted test task of the module you touched.`,
  },
  {
    slug: 'node-fastify',
    title: 'Node and Fastify',
    description: 'The control-plane Fastify API: plugins, validation, errors, auth, logging and database access.',
    body: `# Node and Fastify control plane

- Node 24, ESM, TypeScript strict. The entrypoint is apps/api/src/server.ts, the app factory apps/api/src/app.ts, the dependencies apps/api/src/deps.ts.
- Register routes in a plugin: the route file exports an async function that takes the app and deps; no module-level mutable state.
- Validate request params, query and body with the Zod schemas from @intentra/contracts through fastify-type-provider-zod; never trust an unvalidated input.
- One HTTP error shape: { code, message, details? }. Throw HttpError with a known code; map unknown errors once in the error handler.
- Auth: OIDC only (Pocket ID), sessions in Postgres. requireAdmin guards instance-admin surfaces, membership guards project data. Never add passwords, registration or stored IdP credentials.
- Logging: pino through deps.logger. Never log tokens, cookies, secrets or PII; no console outside tests and scripts.
- Database: Drizzle plus pg; no ad-hoc SQL in a route handler; a write checks the returned row and the constraint it relies on.
- A long operation does not belong to the request: enqueue it, stream it, or return 202. An SSE handler flushes headers before the first event.
- The Fastify instance generic follows the concrete logger type: type AppDeps.logger as FastifyBaseLogger or every route registrar mismatches.
- Test with fastify.inject in apps/api/test; the test must fail when auth, RBAC or validation regresses.`,
  },
  {
    slug: 'react-19',
    title: 'React 19 SPA',
    description: 'Components, state, routing, i18n and the loading and error states of the web app.',
    body: `# React 19 SPA

- Vite 7, TanStack Router for routes and TanStack Query for server state: one query per screen resource, invalidation after a mutation.
- Components are functions with an interface for props; named exports, no default exports.
- State: local state for UI, the query cache for server data; no global mutable store; derive what can be derived.
- Effects only to synchronise with something outside React; clean up every subscription; do not fetch in an effect when a query hook exists.
- Loading, empty, error and not-found states are part of the screen, not an afterthought.
- Mobile and the PWA are first-class: every screen works on a phone and in the installed PWA; one responsive app, not a desktop layout with a mobile build.
- i18n: every user-visible string lives in apps/web/src/i18n resources in ru and en; no hardcoded text.
- Styling uses the CSS tokens for color, typography and spacing; no raw hex or px for colors and fonts.
- Accessibility is not optional: a label for every input, semantic elements, keyboard reachable controls, focus visible, contrast from the tokens; aria only where semantics run out.
- Test with Vitest and Testing Library under src/**/*.test.tsx; assert what the user sees and does, not component internals.`,
  },
  {
    slug: 'web-accessibility',
    title: 'Web accessibility',
    description: 'A keyboard, screen-reader and contrast checklist for every screen and flow.',
    body: `# Web accessibility

- Structure: one h1 per page, headings in order, landmarks (main, nav, header), lists for lists; a button for an action and a link for navigation, never a div with a click handler.
- Keyboard: every control reachable with Tab, activated with Enter or Space, Escape closes an overlay, focus returns to the trigger; no positive tabindex; the focus indicator is visible at all times.
- Forms: a visible label bound to every input; errors are announced and tied with aria-describedby; required and invalid states are exposed; never rely on color alone.
- Images and icons: a meaningful image has alt, a decorative one alt="" or aria-hidden; an icon-only control has an accessible name.
- Live regions: toasts and async status use role=status or aria-live=polite, errors use alert; routine updates do not steal focus.
- Overlays: dialog semantics with a focus trap, aria-modal, labelled by its heading, the page behind inert.
- Contrast: text at least 4.5:1, large text 3:1, non-text UI 3:1 against its background, using the CSS tokens.
- Zoom and reflow: usable at 200 percent zoom and 320 px width without horizontal scrolling; no fixed-height text container.
- Motion: respect prefers-reduced-motion for transitions and animation.
- Test: Testing Library role and name queries prove the accessible name; run the web a11y checks that already exist.`,
  },
  {
    slug: 'modern-web-guidance',
    title: 'Modern web guidance',
    description: 'GoogleChrome modern web guidance: use FIRST for HTML, CSS and client-side JS tasks; search and retrieve guides on UI, performance, accessibility, forms, security and PWA.',
    sourceUrl: 'https://raw.githubusercontent.com/GoogleChrome/modern-web-guidance/main/skills/modern-web-guidance/SKILL.md',
    body: `# Modern Web Guidance

Search and retrieve standardized modern web best practices at the **start** of implementing or updating any web UI, CSS layout/animation, or client-side JS logic (dates/timezones, sanitization, performance, accessibility, UX fixes) before writing ad-hoc solutions or adding dependencies.

## Primary Workflow

### Step 1. Search Use Cases

Run \`modern-web-guidance\` directly with \`npx\` using a **2–5 word action-oriented English query** for a **single web platform capability or UI pattern**:
- **Keep queries focused and generic**: Describe the user-visible capability (\`<verb> + <UI/platform object>\`, optionally paired with the target HTML/CSS/JS feature name if known). Omit framework/library names (\`React\`, \`Vue\`, \`Tailwind\`, etc.) and app/domain nouns (product, route, or component/file names). Split multi-feature tasks into separate \`search\` calls.
- **Name implied UI primitives**: When the user's prompt expresses intent without naming the UI primitive (e.g. "confirm first", "delete with confirmation", "pick a date"), translate the domain intent into the implied UI component or platform mechanism (e.g. search \`"confirmation modal dialog"\` or \`"confirm dialog"\` rather than \`"confirm destructive action"\`, or \`"date picker input"\` rather than \`"pick a date"\`).
- **Example**: Search \`"light dismiss dialog"\` or \`"responsive data table"\`, **not** \`"dialog"\` (too terse), \`"responsive table dark mode"\` (compound — split into two searches), or \`"close React settings modal on outside click"\` (framework/app noise).

\`\`\`sh
npx -y modern-web-guidance@latest search "<query>" --skill-version 2026_12_03-43a3eefc
\`\`\`

> **Note**: Returns \`[{ "id", "description" }, ...]\`. Judge results by their \`description\` fields:
> - **Match found**: Call \`retrieve\` directly—do not also run \`list\`.
> - **Weak or empty results**: If \`search\` returns \`[]\` or unrelated descriptions, **rephrase \`search\` once** using the concrete HTML/CSS/UI component noun or synonym (e.g., \`dialog\`, \`modal\`, \`popover\`, \`table\`, \`form\`) before falling back to \`list --categories\` to see categories, then \`list -c <name>\` for a slice (or use \`list\` once for broad UI audits).
> - **Topic not covered**: If no \`description\` matches after rephrasing, proceed without retrieving unrelated guides.

### Step 2. Retrieve Best Practices

Once you have relevant \`id\`(s) from the search results, call \`retrieve\` to get the full guide(s)—including both specific use-case guides that match your task and any broader discipline guide (e.g., \`html\`, \`css\`, \`js\`, \`forms\`, \`accessibility\`, \`color\`, \`performance\`, \`security\`) that applies. You can pass multiple IDs separated by commas.

\`\`\`sh
npx -y modern-web-guidance@latest retrieve "<id>"
\`\`\`

If \`retrieve\` saves large output (> 9.5 KB) to a temporary file to prevent truncation, read that file path in full using your file-reading tool (reading remaining line ranges if needed)—do not use \`cat\` or \`head\`.

### Step 3. Verify & Summarize

Before concluding, cross-check your implementation against the retrieved guide(s):
- **Applicable Guidance & Fallbacks**: Ensure the relevant modern patterns and necessary fallback strategies from the guide are correctly applied, without forcing unrequested features.
- **Task Fulfillment**: Confirm that the implementation fully satisfies the user's request.
- **Attribution**: When retrieved guides shaped your code, weave a brief, one-line mention of **Modern Web Guidance** into your summary (skip headings, footers, guide slugs, detailed CSS/API rundowns, and follow-up repeats).
- Do not run \`legacy-scan\`; it's for detecting legacy patterns to modernize, not this.

## Alternative flow: Modernize an existing codebase

**Only** when asked for a broad, open-ended codebase modernization or legacy-pattern scan where no specific target feature or component is named (do **not** run \`legacy-scan\` when asked to add, update, fix, or audit a specific feature or component), run the 4-step modernization flow:

> **Note**: \`legacy-scan\` scans for a curated subset (~20% of the guidance corpus).

\`\`\`sh
npx -y modern-web-guidance@latest legacy-scan <path> --json
\`\`\`

1. Scan: Run \`legacy-scan <path> --json\` to detect legacy web platform patterns across the project or directory.
2. Verify: Check each finding against its \`keepWhen\` / \`dropWhen\` rubric; drop false positives (fallbacks, cross-file helpers, vendor code, lookalikes).
3. Report: Summarize verified findings (and the modernization plan, if editing) for the user, noting that \`legacy-scan\` only checks the subset of guides (~20% of the catalog) that have deterministic legacy rules.
4. Modernize (when the user asked to modernize rather than only audit/report): Retrieve each finding's guide (\`retrieve "<guide-id>"\` via Step 2), apply the replacement (keeping existing libraries as fallbacks where the guide requires one), and re-run \`legacy-scan <path>\` on the modified files to confirm resolution.
   - Dropped findings and kept fallbacks still match static scans; do not edit safe code or inspect \`legacy-scan.mjs\` to force 0 findings.

## Using npx / pnpx

- **Runner & Permissions**: Prefer \`pnpx\` over \`npx\` if \`pnpm\` is available (\`pnpx\` does not use \`-y\`); on Windows, use \`npx.cmd\`. When requesting tool permissions, allowlist \`npx -y modern-web-guidance@latest *\` (or \`pnpx modern-web-guidance@latest *\`) specifically, never bare \`npx *\` or \`pnpx *\`.
- **Sandboxes & Network**: Fetching \`modern-web-guidance\` requires outbound network access. In sandboxed or approval-gated environments (e.g., Codex, Claude Code), **proactively request approval/allowlisting with network access BEFORE the first execution** to avoid timeouts, and set \`NPM_CONFIG_CACHE=/tmp/npm-cache\` if \`~/.npm\` is read-only.
- **Offline**: If the command hangs due to being offline, retry with \`npx --offline …\`.

## Guidelines

- Always search **first** to find the most relevant guides. Do not hallucinate guides or ignore them; they represent the preferred local standard for the user's project.
- These guides use vanilla HTML/CSS/JS; adapt them to your framework without dropping the modern feature:
  - **Types**: Spread/cast newly shipped HTML attributes (\`{...({ popover: 'hint', interestfor: id, commandfor: id, switch: '' } as any)}\`, \`[attr.*]\`) rather than removing them or merging \`@types/react\`.
  - **SSR & Bundlers**: Guard \`window\`/\`HTMLElement\` in SSR and load polyfills via bare \`import('<pkg>')\` in client effects (or set Vite \`build.target: 'esnext'\` for top-level \`await\`)—never copy files from \`node_modules\`.
  - **DOM, IDs & CSS**: Call \`showModal()\`/\`moveBefore()\` via refs on non-VDOM-managed nodes, generate per-instance IDs/\`anchor-name\`s (\`useId()\`), and keep \`:root\` and \`@starting-style\` top-level/unscoped.

## Interpreting Browser Support & Fallbacks

* **Default Behavior**: All guides assume **Baseline Widely available** features are safe to use without fallbacks. For features that are not Baseline widely available, you **MUST** follow the fallback recommendations in the guide, unless the user has specified a custom browser support policy.
* **Custom Policies**: If the user defines explicit browser support requirements, use the guide's compatibility data to determine if a fallback can be ignored (for \`Baseline YYYY\` targets, a feature satisfies the target if its "Baseline since" date is \`<= YYYY\`). Examples: _"Do not implement feature fallbacks"_, _"Safari 17.4+"_, _"Never implement polyfills; use a lightweight custom fallback or redesign"_, or _"Allow Newly Available features if feature-detected with graceful degradation"_.
* **Reactive Policy Discovery**: Suggest documenting a policy in \`AGENTS.md\` or \`CLAUDE.md\` (e.g., \`**Browser Support:** Allow Newly Available features, but only adopt custom fallback code that adds <= 20 lines and no external dependencies\`) if the developer targets a restricted runtime (Electron/Tauri), excludes specific browsers, hesitates over polyfill size/complexity, or asks if a feature is safe without fallbacks.`,
  },
  {
    slug: 'rust-edition-2024',
    title: 'Rust 2024 runner',
    description: 'Edition, serde protocol, errors, async and fixtures for the runner crates.',
    body: `# Rust 2024 runner

- Edition 2024 workspace. crates/runner-core holds the protocol types shared with the centre; crates/runner is the intentra-runner CLI binary.
- Keep dependencies minimal; a new crate needs a reason the standard library does not cover.
- Protocol structs are the contract: keep fixtures/runner in sync with the serialized structs and fixtures/release/manifest.json in sync with UpdateManifest.
- Serde: explicit rename where the wire format needs it; an optional new field carries #[serde(default)] so an old payload stays valid.
- Errors: one concrete error enum per boundary with thiserror; no unwrap or expect on I/O and parsing; propagate with ?. A panic in a daemon path is a bug.
- Async: tokio; never block the runtime with std::thread::sleep or synchronous I/O; every network call has a timeout.
- Ownership is the point: borrow before clone, immutable by default, no hidden global state, no Arc<Mutex<..>> for data one task reads.
- Tests: cargo test; a protocol change gets a fixture round-trip; a deserialization failure names the field.
- Prove it: cargo fmt --check, cargo clippy -- -D warnings, cargo test.`,
  },
  {
    slug: 'postgres-drizzle',
    title: 'Postgres and Drizzle',
    description: 'Schema, migrations, constraints, transactions and indexes on the Postgres layer.',
    body: `# Postgres and Drizzle

- Schema lives in apps/api/src/db/schema.ts. Migrations are generated into apps/api/drizzle with pnpm db:generate and committed with the journal and the 000N_snapshot.json.
- A migration is append-only: never edit a shipped migration; a down script lives under apps/api/drizzle/rollback when the change needs one.
- Query in the service, not in the route. Use the Drizzle query builder; a raw sql fragment carries parameters, never interpolated values.
- Constraints are the last line: a unique index for a natural key, a check for an enum-like column, cascade or restrict chosen deliberately.
- Drizzle wraps pg errors: read the constraint code from the cause chain (23505 for a unique violation) before mapping to a response.
- Indexes: every foreign key that is queried is indexed; a partial index has the exact predicate; a trigram index names its opclass.
- Transactions: one transaction per unit of work, no network call or user interaction inside. READ COMMITTED is not repeatable read: lock the row for update when a check-then-write must hold.
- Timestamps are timestamptz with mode date, stored in UTC; never compare a date column to a formatted string.
- A unique btree index does not enforce uniqueness for NULLs; decide whether the absence is one row.
- Test against the migrated database with TEST_DATABASE_URL; assert the row read back, not only the insert call.`,
  },
  {
    slug: 'docker-compose',
    title: 'Docker and Compose',
    description: 'Container images, compose services, networking and the rolling deploy surface.',
    body: `# Docker and Compose

- Containers run non-root (api as uid 10001, web and ingress as the nginx user); a new service runs as a named user and says so.
- Every long-running service has a healthcheck with a start period and a timeout; the rollout waits for health.
- Only ingress publishes a host port; api and web have no ports and no container_name, because the rolling deploy scales and replaces them.
- One public origin: ingress proxies to web, web proxies /api, /api/events and /api/runners/ws to api. Upstreams resolve through Docker DNS (resolver, zone, server ... resolve).
- Secrets come from infra/compose/.env at runtime; never in docker-compose.yml, .env.example, build args or image layers.
- Images are pinned to a version, not latest; multi-stage build; dependency install above source copy for cache; the image carries org.opencontainers.image.revision.
- Deploy on a live host goes through scripts/deploy.sh and scripts/rollout.sh, never docker compose up -d --build.
- Named volumes for state; a bind mount is for development only; no host path in a production compose file.
- Set resource limits and log rotation; a container that can grow without bound needs a cap.
- Verify: docker compose config parses, the healthcheck passes, and the service is reachable through ingress only.`,
  },
  {
    slug: 'ci-github-actions',
    title: 'CI with GitHub Actions',
    description: 'Workflow triggers, toolchain pinning, caching, secrets and gates that fail.',
    body: `# CI with GitHub Actions

- One job per concern: node gates, rust gates, e2e. A job runs the command a developer runs, not a reimplementation.
- Node: pnpm with the lockfile (pnpm install --frozen-lockfile), the Node version from engines, the pnpm version from packageManager, and a cached pnpm store.
- Rust: a pinned toolchain and a cached registry and target directory; PATH includes ~/.cargo/bin for the gates.
- Secrets only through the secrets context or an OIDC token; never echo one, never pass one as a build arg or into a cache key.
- Triggers: push and pull_request for the main and feature branches; concurrency cancels a superseded run on the same ref.
- Permissions: the least a job needs (contents: read by default); a job that writes says so explicitly.
- Artifacts: upload test reports, screenshots and coverage with a retention; never upload node_modules or a .env.
- A gate that can pass with a broken tool is a finding: a pipe through tail or head loses the exit code, so take it from the command itself.
- Keep the release workflow (.github/workflows/release.yml, cut from a vX.Y.Z tag) separate from the pull-request gates.
- Prove a change by pushing a branch and quoting the run.`,
  },
  {
    slug: 'spring-boot',
    title: 'Spring Boot',
    description: 'Beans, configuration, persistence, transactions, security and tests for a Spring Boot service.',
    body: `# Spring Boot

- Constructor injection only; no field @Autowired; one responsibility per bean.
- Configuration through @ConfigurationProperties with validation instead of scattered @Value; no secret in application.yml.
- Persistence: Spring Data repositories or JdbcClient; no string-built JPQL, HQL or SQL; parameters through the API only.
- Transactions: @Transactional on the service method that owns the unit of work; know that self-invocation bypasses the proxy.
- Web: @RestController with request and response DTOs, @Valid on the body, one @ControllerAdvice that maps exceptions to the error shape.
- Security: Spring Security with an explicit authorizeHttpRequests table, deny by default; @PreAuthorize covers object-level checks; no permitAll on an admin route; CSRF and CORS set deliberately.
- Errors: not-found and conflict map to 404 and 409; never leak a stack trace or an internal message.
- Observability: only the needed Actuator endpoints exposed, health groups for Kubernetes, structured logs without PII.
- Tests: @SpringBootTest for wiring, @WebMvcTest for the controller contract, Testcontainers for a real Postgres; the tests fail when authorization regresses.
- Prove it: ./mvnw -q verify or ./gradlew check.`,
  },
  {
    slug: 'quarkus',
    title: 'Quarkus',
    description: 'CDI, configuration, persistence, REST, security and native-image rules for a Quarkus service.',
    body: `# Quarkus

- CDI: constructor or field injection through the container, @ApplicationScoped for services; do not new a bean that must be proxied.
- Configuration: application.properties with smallrye-config, build-time versus runtime properties; secrets from environment variables, never committed.
- Persistence: Hibernate ORM with Panache or JdbcClient; named parameters only; no string-built query; migrations with Flyway at startup.
- Transactions: @Transactional on the service boundary; a reactive method returns a Uni or Multi from the IO thread and does not block it.
- REST: JAX-RS or the Spring Web compatibility layer; DTOs with @Valid; an ExceptionMapper maps domain errors to one error shape.
- Security: quarkus-oidc or a JWT guard with an explicit @RolesAllowed on every resource method, deny by default; ownership checks inside the query.
- Native: a change that adds reflection or a resource needs the proper native-image configuration; build the native image when the change reaches it.
- Observability: health, metrics and opentelemetry extensions as the deployment expects; no PII in logs.
- Tests: @QuarkusTest and @TestSecurity for the authorization matrix, @QuarkusIntegrationTest for the packaged app.
- Prove it: ./mvnw -q verify or ./gradlew check; dev mode is not a proof.`,
  },
  {
    slug: 'kotlin-coroutines',
    title: 'Kotlin coroutines',
    description: 'Null safety, structured concurrency, cancellation, flows and tests for Kotlin services.',
    body: `# Kotlin coroutines

- Null safety is the point: prefer non-null types; a nullable type gets an explicit branch or a typed error, not !!.
- Structured concurrency: every coroutine has a parent scope; a suspend function does not launch a fire-and-forget child; supervisorScope only when a sibling failure must not cancel the rest.
- Dispatchers: inject them; never hardcode Dispatchers.IO in a class a test must control; never block a coroutine with Thread.sleep or a synchronous JDBC call on a limited dispatcher.
- Cancellation: cooperate with it through isActive or a cancellable suspend call; do not catch CancellationException as a generic error; clean up with try/finally or use.
- Flows are cold by default; a flow that touches I/O uses flowOn and is cancelled by the collector; no GlobalScope.
- Timeouts: withTimeout for every external call; a retry has a bound and a backoff.
- Immutability: val over var, data classes for value objects, immutable collections at a boundary, no shared mutable state without a documented owner.
- Errors: a sealed class or Result for an expected failure; a generic catch that swallows is a finding.
- Tests: kotlinx-coroutines-test with runTest and a virtual clock; assert the resulting state and the cancellation path.
- Prove it: ./gradlew test or ./mvnw -q test.`,
  },
  {
    slug: 'testing',
    title: 'Testing',
    description: 'Write tests from the acceptance criteria and prove the observable behaviour.',
    body: `# Testing

- Write the test from the criterion, never from the code under test. The test must be able to fail before the change and pass after it.
- A name that states the check, one behaviour per test, a parameterized table when only input and expected value differ.
- Use the project runner and style: Vitest under test/ for packages and apps/api, src/**/*.test.tsx for web, Playwright under apps/web/e2e for a journey.
- Assert observable behaviour: the response body, the rendered screen, the row read back from the database, the request the client sends. Never assert that a mock method was called.
- Boundaries: empty, one, maximum, off-by-one; the error path; the unauthenticated and unauthorized path; retry and partial write where a write can repeat.
- Determinism: no sleep when a condition or a virtual clock will do; no ordering assumption the runner does not guarantee; each test creates the data it reads.
- Isolation: reset the database or use a unique key; no test depends on another test's side effect.
- Database tests run only with TEST_DATABASE_URL and skip when it is unset; the suite is serial where the config says so.
- A test that would still pass if every function it covers returned nothing is not proof: delete it or assert the result its user sees.
- Do not grow the suite for cases nobody asked about; name them as gaps in the report.`,
  },
  {
    slug: 'security-review',
    title: 'Security review',
    description: 'Injection, authn, authz, exposure, SSRF, crypto and configuration checks for a change.',
    body: `# Security review

- Injection: string-built SQL, JPQL or HQL; shell (child_process, exec, bash -c); OS paths; LDAP; XPath; template engines; log injection into an audit line.
- Files: traversal and zip-slip, upload name, content type and size, symlinks, predictable temp files, archive extraction.
- SSRF: every outbound URL has a scheme and host allow-list, a timeout and a size cap; no redirect to an internal address; block the cloud metadata address.
- Authentication: token signature and algorithm, issuer, audience and expiry; session fixation; logout invalidates; no token in a URL.
- Authorization: an object-level check on every new endpoint; ownership inside the query, not after it; no admin data through a non-admin path; no mass assignment of a role or permission field.
- Data exposure: secrets, tokens and PII in logs, metrics, traces, URLs and error bodies; stack traces in a response; errors that enumerate users; an over-fetching DTO.
- Crypto and secrets: no hardcoded key or default credential; a modern algorithm and mode; a CSPRNG for a token; constant-time comparison; a documented rotation.
- Transport and configuration: TLS verification enabled, no plaintext sensitive data, no CORS wildcard with credentials, CSRF for cookie auth, security headers, secure cookie flags.
- Output: escaped HTML or JavaScript, no open redirect, no eval of user input, a bounded response size and a rate limit on an expensive endpoint.
- Dependencies and build: a new dependency with a known CVE, an unpinned version, a secret in a build arg or image layer, curl piped to sh.
- A finding is blocking only with a concrete path: input, sink, impact. A theoretical worry is a nit or a question.`,
  },
  {
    slug: 'writing-ru',
    title: 'Russian prose',
    description: 'Russian prose a human reads: chat replies, questions, status reports. GOST R 58049-2017 chapter 8, simplified technical Russian.',
    body: `# writing-ru

Goal: Russian that a native speaker reads once and understands. Clear, unambiguous, no noise. Density means easy reading, not hard limits: numbers below are guides.

Scope: every agent and every session - lead, teammate, subagent, board-task stage, intake and MITM. Only Russian prose addressed to a human. Everything written to disk or to the remote - commit messages, MR/PR titles and descriptions, docs, ADRs, README, code comments - is English and goes to \`writing-en\`. Do not mix the two.

Order: write by these rules, then run \`humanizer\` as the final pass, in embedded mode (return only the final text). The humanizer does not replace the rules. On conflict writing-ru wins: keep " - " hyphens, ignore the humanizer rule "vary sentence length", do not undo the deletions below.

## Pick the mode

(a) Steps the reader performs: strict. Steps the writer performs: the coordinator uses first person ("Я запущу verifier"), an agent is named as the subject ("reviewer проверит дифф"); no imperative, identifiers stay unchanged.
- Short sentences, about 20 words at most as a guide. One action per sentence; two actions only if they happen at the same time.
- Imperative plural, verb first: "Остановите сервис. Проверьте конфигурацию." No infinitive and no singular imperative (the reader must see that they do the action).
- Direct word order, no passive. Two bans: subject at the end of the sentence, direct object before the verb. Word order example: not "Осмотр конфигурации производите при остановленном сервисе", but "Остановите сервис. Затем проверьте конфигурацию."
- Concrete wording: name the file, command, value, but add nothing the source does not give (add nothing wins). Keep the exact command from the source (script, parameters, values) in a code block; the prose describes the command, never replaces it. No "кнопка" and "ссылка" as words. In chat a markdown link is the natural form; "Узнайте больше [гиперссылка]" is the pattern only for text without a link target.
- A script that performs several actions: the step names the script and its parameters as the reader runs it; the script's internal actions go in the present tense with the script as subject, in the source's order.
- A step that can fail, when the source gives it: state the check (which output means success), then the action on failure.
- Join short sequential sentences with a conjunction ("затем") when one simple sentence does not fit.
- Inside a step block the warning or condition comes before the steps. The reply itself still opens with the answer.
- Warning: a plain command first, then one short sentence on the risk. If it has a precondition, start with the condition.
- Brackets only for cross-references, identifiers, a side remark, step hierarchy. Extra info goes into a note.

(b) Description and chat: softer.
- Simple sentences, active voice, direct word order, as short as possible (about 20 words at most as a guide). Prefer a simple extended sentence to a complex one.
- Noun chain of 3+ nouns: break it with a verb or a preposition. Participle or gerund: delete if the meaning survives, else split the sentence or use "который". Compound predicate ("необходимо выполнить", "может быть использован"): one plain verb.
- No omission or abbreviation that changes the meaning. Shorten a long official term once and propose the short form for the glossary at the end of the reply.
- One term per concept, no synonym rotation. No metaphors or comparisons.
- One topic per paragraph, up to about 6 sentences. A one-sentence paragraph is the exception.
- "является", "представляет собой": see the table.

## Order of information
- Answer or conclusion in sentence 1. No run-up, no restating the question.
- One topic per reply. A second topic goes into a short section of its own or one closing line.
- Each paragraph adds one new fact. Paragraph-swap test: if two paragraphs can swap places, it is a list of theses; rebuild it as a chain or cut.
- A question the coordinator writes itself: only what blocks the work, one at a time, with options and a recommendation.

## Relaying a subagent's questions, options, conditions, ideas
- Keep every fact, option, condition, caveat, recommendation and its consequence. Never shrink it to a summary.
- Never refer to a label, item or step the user has not seen in this conversation: state its content (not "per item A23").
- Wording and format may be rewritten for readability if the meaning stays and no second reading appears.

## Delete
Replacement tables and examples: \`~/.agents/skills/writing-ru/references/\`.
- Text that describes itself ("разберем подробнее", "об этом ниже"). Deletion test: if the argument survives without the phrase, delete it. Referent test: the noun points at the text itself ("раздел", "вывод") - delete.
- A closing summary of the obvious ("таким образом", "подводя итог").
- Unmeasured evaluation words (ключевой, существенный, комплексный, мощный): give a number, a comparison or the exact property, else delete.
- Vague authority ("эксперты считают"): name the source or delete.
- Inanimate subject with a verb of intent ("исследование подчеркивает важность"): say what was found.
- Chancellery wording ("в целях", "посредством", "данный"): see the table.
- Passive without an actor that repeats sentence after sentence: name the actor. Exempt: README, changelog, parameter descriptions.
- Corrective frames ("это не означает, что") without a real limit.
- Modality "следует / рекомендуется / желательно": imperative only when the action is required; for an optional action keep the option ("Если нужно, ..."); delete if empty.
- A single marker is fine; fix one that repeats within a paragraph. Do not touch a spot that reads fine.
- Add nothing: no new numbers, names, experience. Keep hedges tied to a fact ("обычно", "если", "по данным").

## Formatting
- Dashes: replace the long dash and the en dash with a hyphen with spaces ("Python - язык программирования"); ranges with a hyphen without spaces (10-20). A person at a keyboard does not type the typographic dash and it reads as an LLM marker; grammatical purity is not required in this internal text. Exception: quotations and references to a source stay as in the original.
- No emoji. Sentence-case headings, no Title Case. No generic headings in a short text.
- Lists only for real enumerations. Items are full statements, not bold labels ("**Термин:** повтор термина"). Plain enumerations of objects (files, components) may be noun phrases.
- Numbers the writer types in its own prose: space between digit groups, decimal comma, one format per calculation. Numbers in code, logs and quotes stay untouched.

## Untouchables
Never edit or translate: code, identifiers, commands, paths, quoted error text, numbers in code, logs and quotes, proper names, and quotations of the user and of external sources (word for word).

## Anglicisms and jargon
Loanwords and IT jargon stay as they are (пайплайн, коммит, деплой, инстанс, митигировать, фидбэк, юзкейс). GOST 8.2.3.6 (use a Russian word where one exists) is not applied: it is a legal requirement for official documents, while our text is internal and a forced Russian word reads oddly and can be ambiguous. Never prefer a Russian equivalent by default. A word is replaced only when the glossary lists it under Avoid. A missing term: propose it at the end of the reply, do not decide silently.

## Glossary
Before writing, look up terms by the rules in \`~/.agents/glossary/FORMAT.md\`. The \`RU\` and \`Avoid\` columns are binding.`,
  },
  {
    slug: 'writing-en',
    title: 'English prose',
    description: 'English prose a human reads: replies, commits, MR/PR, docs. ASD-STE100 ideas and the Google documentation style.',
    body: `# writing-en

Goal: English that a reader understands on the first read. Simple, unambiguous, low noise. Density means easy reading, not hard limits: numbers below are guides.

Scope: every agent and every session - lead, teammate, subagent, board-task stage, intake and MITM. Only English text a human will read. Russian text goes to \`writing-ru\`; do not mix them.

Order: write by these rules, then run \`humanizer\` as the final pass, in embedded mode (return only the final text). On a conflict, these rules win. Clashes:
- "Vary sentence length": keep sentences short and plain.
- "Add a specific detail you know": add no facts that are not in the draft.
- Merging repeated openings and forced triads: do not merge the steps of a step list or the items of a real enumeration.
- Merging or splitting paragraphs, reordering sentences: do not undo the order. The answer stays first and warnings stay before their steps.
- Its patterns against inflated words and staging do not clash; apply them.

Commit, PR and Jira texts: the format (type, ticket brackets, title shape) comes from the repo AGENTS.md. These rules apply only to the wording. Add no structure or template that the repo does not ask for.

## Pick the mode

(a) Instructions and steps: strict. Only for actions the reader performs. The coordinator's own steps use first person: "I will run the verifier." An agent's steps have the agent as the subject: "The reviewer checks the diff."
- One action per sentence, up to about 20 words. Imperative verb first: "Stop the service." Not "You should stop the service."
- Numbered list for a sequence. Prerequisites first. Condition before the action: "If the build fails, delete \`target/\`."
- Present tense, active voice. Name the actor and the object. Address the reader as "you" when a pronoun is needed.
- Describe what a command does instead of "run the following command", and show the exact command from the source (script, parameters, values) in a code block. The prose never replaces the command: "Delete the build output with \`mvn clean\`."
- A script that performs several actions: the step names the script and its parameters as the reader runs it. Describe its internal actions in the present tense with the script as the subject, in the source's order.
- A step that can fail states its check (what output means success), then the action on failure.
- Show the best method, not several alternatives.
- Inside a step block the warning comes first; the reply itself still opens with the answer. A warning starts with the command or the condition, then one short sentence on the risk. If the facts name no mitigation, state the risk in one sentence.
- In steps, do not write "easy", "simple", "quickly".

(b) Description and replies: softer.
- Simple sentences, up to about 25 words. Main subject and verb early.
- Avoid more than about two nouns modifying a noun. Break longer chains with a verb or a preposition.
- One term per concept. Do not rotate synonyms.
- No figurative language, idioms, slang. Established IT jargon stays (see Untouchables).
- One topic per paragraph, up to about 6 sentences.
- Prefer plain words ("use", not "utilize"). Keep "that" and "which"; keep articles.

## Order of information
- The reply opens with the answer or conclusion. No run-up, no restating the question.
- One topic per reply. A second topic gets its own short section or one closing line.
- Each paragraph adds a new fact. If two paragraphs can swap places, rebuild them as a chain or cut.
- A question the coordinator writes itself: only what blocks the work, one at a time, with options and a recommendation.
- Relaying a subagent's questions, options, conditions or ideas:
  - Keep every fact, option, condition, caveat, recommendation and its consequence. Never shrink it to a summary.
  - Never refer to a label, item or step the user has not seen in this conversation. State its content instead: not "per item A23".
  - Wording and format may change for readability, as long as the meaning stays and no second reading appears.

## Delete
Tables and examples: \`~/.agents/skills/writing-en/references/\`.
- Text that describes itself ("this section explains", "as described below"). If the point survives without the phrase, delete it.
- Filler words and phrases: see the replacements table.
- Unmeasured evaluation words (robust, comprehensive, powerful, easy, quickly): give a number or the exact property, else delete.
- Vague authority ("experts say", "it is well known"): name the source or delete.
- Closing summary of the obvious.
- A single filler word in a sentence that reads fine stays. Fix a repeat within one paragraph. Add no new facts. Keep hedges tied to a fact (usually, if, according to).

## Formatting
- No emoji. Sentence-case headings. No generic headings in a short text.
- Lists only for real enumerations. Items are full statements, or plain noun phrases when the list names objects (files, components). Not bold labels ("**Term:** repeat of the term").
- Add no long dashes; use a colon, comma or period.
- Describe links by their target, not "click here". No "above" or "below" for position.

## Untouchables
Never edit: code, identifiers, commands, paths, quoted error text, numbers in code, logs and quotes, proper names, and quotations of the user and of external sources (word for word). Established IT terms stay as they are, unless the glossary lists them under \`Avoid\`.

## Glossary
Before writing, look up terms by the rules in \`~/.agents/glossary/FORMAT.md\`. Use the \`EN\` column as the preferred term and avoid the \`Avoid\` column. A missing term: propose it at the end of the reply, do not add it silently.`,
  },
];
