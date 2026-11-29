export interface SeedSkill {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly body: string;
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
];
