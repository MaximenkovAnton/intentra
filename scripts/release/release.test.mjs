import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash, createPublicKey, generateKeyPairSync, verify } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { parse } from 'yaml';
import { deriveChannel } from './channel.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const REPO = 'https://github.com/MaximenkovAnton/intentra';

const contractsPath = join(ROOT, 'packages/contracts/dist/index.js');
if (!existsSync(contractsPath)) {
  throw new Error(`${contractsPath} is missing; run pnpm --filter @intentra/contracts build`);
}
const { PROTOCOL_VERSION, TargetSchema, UpdateManifestSchema } = await import(
  pathToFileURL(contractsPath).href
);
const TARGETS = TargetSchema.options;

const workspaceVersion = () => {
  const section = readFileSync(join(ROOT, 'Cargo.toml'), 'utf8')
    .split(/^\[/m)
    .find((part) => part.startsWith('workspace.package]'));
  return /^version = "([^"]+)"/m.exec(section)[1];
};
const version = workspaceVersion();

const rawPublicKey = (path) => {
  const raw = Buffer.from(readFileSync(path, 'utf8').trim(), 'base64');
  assert.equal(raw.length, 32);
  return createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: 'der', type: 'spki' });
};

const fixtureSeed = readFileSync(join(ROOT, 'fixtures/release/test.seed'), 'utf8').trim();

const makeAssets = () => {
  const dir = mkdtempSync(join(tmpdir(), 'intentra-release-assets-'));
  for (const target of TARGETS) {
    const extension = target === 'x86_64-pc-windows-msvc' ? '.zip' : '.tar.gz';
    const fileName = `intentra-${version}-${target}${extension}`;
    writeFileSync(join(dir, fileName), Buffer.from(`archive:${target}:${version}`));
  }
  return dir;
};

const runManifest = (args, env = {}) =>
  spawnSync(process.execPath, [join(ROOT, 'scripts/release/manifest.mjs'), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });

test('deriveChannel reads the SemVer prerelease and ignores build metadata', () => {
  for (const [candidate, expected] of [
    ['0.2.0', 'stable'],
    ['0.2.0-beta.1', 'beta'],
    ['0.2.0+build-1', 'stable'],
    ['0.2.0-beta.1+build-1', 'beta'],
  ]) {
    assert.equal(deriveChannel(candidate), expected, candidate);
  }
});

test('package.sh rejects a tag that does not match the workspace version', () => {
  const result = spawnSync(
    'bash',
    [join(ROOT, 'scripts/release/package.sh'), 'x86_64-unknown-linux-gnu'],
    {
      cwd: ROOT,
      encoding: 'utf8',
      env: { ...process.env, GITHUB_REF_NAME: 'v9.9.9' },
    },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, new RegExp(`v9\\.9\\.9 does not match the workspace version v${version}`));
});

test('manifest.mjs writes a manifest the shared schema accepts and signs it', () => {
  const assets = makeAssets();
  const result = runManifest(
    [
      '--version',
      version,
      '--assets',
      assets,
      '--out',
      join(assets, 'out'),
      '--published-at',
      '2026-11-27T18:00:00Z',
      '--public-key',
      join(ROOT, 'fixtures/release/test.pub'),
      '--notes-out',
      join(assets, 'notes.md'),
    ],
    { RELEASE_SIGNING_KEY: fixtureSeed },
  );
  assert.equal(result.status, 0, result.stderr);

  const bytes = readFileSync(join(assets, 'out/update-manifest.json'));
  const manifest = UpdateManifestSchema.parse(JSON.parse(bytes.toString('utf8')));
  assert.equal(manifest.schemaVersion, 1);
  assert.equal(manifest.version, version);
  assert.equal(manifest.channel, 'stable');
  assert.equal(manifest.protocolVersion, PROTOCOL_VERSION);
  assert.equal(manifest.publishedAt, '2026-11-27T18:00:00Z');
  // The notes are the changelog section of the current workspace version, so assert the shape of
  // the extraction rather than the wording of one release.
  assert.ok(manifest.notes.length > 0);
  assert.match(manifest.notes, /^### /);
  assert.doesNotMatch(manifest.notes, /^## \[/m);
  assert.doesNotMatch(manifest.notes, /^\[[^\]]+\]:/m);

  assert.deepEqual(
    manifest.assets.map((asset) => asset.target),
    TARGETS,
  );
  for (const asset of manifest.assets) {
    const extension = asset.target === 'x86_64-pc-windows-msvc' ? '.zip' : '.tar.gz';
    assert.equal(asset.fileName, `intentra-${version}-${asset.target}${extension}`);
    const path = join(assets, asset.fileName);
    assert.equal(
      asset.url,
      `${REPO}/releases/download/v${version}/${asset.fileName}`,
    );
    assert.equal(asset.sha256, createHash('sha256').update(readFileSync(path)).digest('hex'));
    assert.equal(asset.sizeBytes, statSync(path).size);
  }

  const signature = readFileSync(join(assets, 'out/update-manifest.json.sig'), 'utf8').trim();
  assert.equal(
    verify(null, bytes, rawPublicKey(join(ROOT, 'fixtures/release/test.pub')), Buffer.from(signature, 'base64')),
    true,
  );
  assert.equal(readFileSync(join(assets, 'notes.md'), 'utf8').trim(), manifest.notes);
});

test('manifest.mjs refuses a signature the runner public key cannot verify', () => {
  const assets = makeAssets();
  const other = generateKeyPairSync('ed25519');
  const otherPublicKey = other.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  writeFileSync(join(assets, 'other.pub'), `${otherPublicKey.toString('base64')}\n`);
  const result = runManifest(
    ['--version', version, '--assets', assets, '--out', join(assets, 'out'), '--public-key', join(assets, 'other.pub')],
    { RELEASE_SIGNING_KEY: fixtureSeed },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not verify against/);
});

test('committed release.pub is a real 32-byte key', () => {
  const encoded = readFileSync(join(ROOT, 'crates/runner-core/keys/release.pub'), 'utf8').trim();
  const raw = Buffer.from(encoded, 'base64');
  assert.equal(encoded.length, 44);
  assert.equal(raw.length, 32);
  assert.equal(raw.toString('base64'), encoded);
  assert.ok(!raw.every((byte) => byte === 0));
});

test('manifest.mjs refuses a placeholder release public key', () => {
  const assets = makeAssets();
  const placeholder = join(assets, 'placeholder.pub');
  writeFileSync(placeholder, `${Buffer.alloc(32).toString('base64')}\n`);
  const result = runManifest(
    ['--version', version, '--assets', assets, '--out', join(assets, 'out'), '--public-key', placeholder],
    { RELEASE_SIGNING_KEY: fixtureSeed },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /still the all-zero placeholder/);
});

test('manifest.mjs refuses a version that differs from Cargo.toml', () => {
  const assets = makeAssets();
  const result = runManifest(
    ['--version', '9.9.9', '--assets', assets, '--out', join(assets, 'out')],
    { RELEASE_SIGNING_KEY: fixtureSeed },
  );
  assert.equal(result.status, 1);
  assert.match(result.stderr, /does not match the workspace version/);
});


const hostTarget = () => {
  const key = `${process.platform}:${process.arch}`;
  const targets = {
    'linux:x64': 'x86_64-unknown-linux-gnu',
    'linux:arm64': 'aarch64-unknown-linux-gnu',
    'darwin:x64': 'x86_64-apple-darwin',
    'darwin:arm64': 'aarch64-apple-darwin',
  };
  return targets[key];
};

const tarEntries = (archive) => {
  const result = spawnSync('tar', ['-tzf', archive], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim().split('\n').sort();
};

const writeExecutable = (path, body) => {
  writeFileSync(path, body);
  chmodSync(path, 0o755);
};

test('assets.sh writes man pages, three completions and their release archives', () => {
  const dir = mkdtempSync(join(tmpdir(), 'intentra-assets-'));
  const binary = join(dir, 'intentra');
  writeExecutable(
    binary,
    `#!/usr/bin/env bash
set -euo pipefail
case "\${1:-}" in
  man) mkdir -p man; printf '.TH INTENTRA 1\\n' > man/intentra.1; printf '.TH INTENTRA-AUTH 1\\n' > man/intentra-auth.1 ;;
  completions) printf '# %s completion\\n' "\${2:-}" ;;
  *) exit 1 ;;
esac
`,
  );
  const out = join(dir, 'out');
  const result = spawnSync(
    'bash',
    [join(ROOT, 'scripts/release/assets.sh'), binary, out, '9.9.9'],
    { cwd: ROOT, encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr);
  assert.equal(readFileSync(join(out, 'man/intentra.1'), 'utf8'), '.TH INTENTRA 1\n');
  assert.equal(readFileSync(join(out, 'man/intentra-auth.1'), 'utf8'), '.TH INTENTRA-AUTH 1\n');
  for (const shell of ['bash', 'zsh', 'fish']) {
    assert.equal(
      readFileSync(join(out, `completions/intentra.${shell}`), 'utf8'),
      `# ${shell} completion\n`,
    );
  }
  for (const [name, entries] of [
    ['intentra-man-9.9.9.tar.gz', ['man/intentra-auth.1', 'man/intentra.1']],
    [
      'intentra-completions-9.9.9.tar.gz',
      ['completions/intentra.bash', 'completions/intentra.fish', 'completions/intentra.zsh'],
    ],
  ]) {
    const archive = join(out, name);
    const listing = tarEntries(archive);
    for (const entry of entries) {
      assert.ok(listing.includes(entry), `${name} holds ${entry}: ${listing}`);
    }
    const checksum = readFileSync(`${archive}.sha256`, 'utf8').trim();
    assert.match(checksum, /^[0-9a-f]{64}  \S+$/);
    assert.equal(checksum.split(/\s+/)[1], name);
  }
});

test(
  'package.sh ships both binaries and the generated assets in the host archive',
  { skip: process.platform === 'win32' },
  () => {
    const target = hostTarget();
    assert.ok(target, `unsupported test host ${process.platform}:${process.arch}`);
    const dir = mkdtempSync(join(tmpdir(), 'intentra-package-'));
    const scripts = join(dir, 'scripts/release');
    mkdirSync(scripts, { recursive: true });
    for (const script of ['package.sh', 'assets.sh']) {
      copyFileSync(join(ROOT, 'scripts/release', script), join(scripts, script));
      chmodSync(join(scripts, script), 0o755);
    }
    copyFileSync(join(ROOT, 'Cargo.toml'), join(dir, 'Cargo.toml'));
    copyFileSync(join(ROOT, 'LICENSE'), join(dir, 'LICENSE'));

    const fakeBinary = (name, reported) => `#!/usr/bin/env bash
set -euo pipefail
if [[ "\${1:-}" == "--version" ]]; then
  echo "${name} ${reported}"
  exit 0
fi
case "\${1:-}" in
  man) mkdir -p man; printf '.TH INTENTRA 1\\n' > man/intentra.1; printf '.TH INTENTRA-AUTH 1\\n' > man/intentra-auth.1 ;;
  completions) printf '# %s completion\\n' "\${2:-}" ;;
  *) exit 1 ;;
esac
`;
    const fakeBin = join(dir, 'fake-bin');
    mkdirSync(fakeBin);
    for (const name of ['intentra', 'intentra-runner']) {
      writeExecutable(join(fakeBin, name), fakeBinary(name, version));
    }

    const shim = join(dir, 'fake-cargo.sh');
    writeExecutable(
      shim,
      `#!/usr/bin/env bash
set -euo pipefail
target=""
while (($#)); do
  case "$1" in
    --target) target="$2"; shift 2 ;;
    *) shift ;;
  esac
done
out="${dir}/target/$target/release"
mkdir -p "$out"
cp "${fakeBin}/intentra" "$out/intentra"
cp "${fakeBin}/intentra-runner" "$out/intentra-runner"
`,
    );

    const env = { ...process.env, CARGO_COMMAND: shim };
    delete env.RELEASE_ASSETS_DIR;
    delete env.GITHUB_REF_NAME;
    const result = spawnSync('bash', [join(scripts, 'package.sh'), target], {
      cwd: dir,
      encoding: 'utf8',
      env,
    });
    assert.equal(result.status, 0, result.stderr);

    const archive = join(dir, `dist/release/intentra-${version}-${target}.tar.gz`);
    assert.ok(existsSync(archive), `missing ${archive}; stderr: ${result.stderr}`);
    assert.ok(existsSync(`${archive}.sha256`));
    assert.match(result.stdout, new RegExp(`release: binaries intentra intentra-runner`));
    assert.deepEqual(tarEntries(archive), [
      'LICENSE',
      'completions/',
      'completions/intentra.bash',
      'completions/intentra.fish',
      'completions/intentra.zsh',
      'intentra',
      'intentra-runner',
      'man/',
      'man/intentra-auth.1',
      'man/intentra.1',
    ]);

    for (const binary of ['intentra', 'intentra-runner']) {
      const other = binary === 'intentra' ? 'intentra-runner' : 'intentra';
      writeExecutable(join(fakeBin, other), fakeBinary(other, version));
      writeExecutable(join(fakeBin, binary), fakeBinary(binary, '9.9.9'));
      const rejected = spawnSync('bash', [join(scripts, 'package.sh'), target], {
        cwd: dir,
        encoding: 'utf8',
        env,
      });
      assert.equal(rejected.status, 1, rejected.stdout);
      assert.match(
        rejected.stderr,
        new RegExp(
          `${binary} reports '${binary} 9\\.9\\.9', expected '${binary} ${version.replaceAll('.', '\\.')}'`,
        ),
      );
    }
  },
);

test('release.yml parses and builds every target on its runner', () => {
  const workflow = parse(readFileSync(join(ROOT, '.github/workflows/release.yml'), 'utf8'));
  assert.deepEqual(workflow.on.push.tags, ['v*']);
  assert.equal(workflow.jobs.gate.name, 'Gates');
  assert.equal(workflow.jobs.assets.needs, 'gate');
  assert.equal(workflow.jobs.build.needs[0], 'gate');
  assert.equal(workflow.jobs.build.needs[1], 'assets');
  assert.equal(workflow.jobs.publish.needs, 'build');
  const matrix = workflow.jobs.build.strategy.matrix.include;
  assert.deepEqual(
    matrix.map((entry) => entry.target).sort(),
    [...TARGETS].sort(),
  );
  assert.deepEqual(
    matrix.filter((entry) => entry.os === 'ubuntu-latest').map((entry) => entry.target).sort(),
    ['aarch64-unknown-linux-gnu', 'x86_64-unknown-linux-gnu'],
  );
  for (const entry of matrix) {
    assert.equal(
      entry.cargo,
      entry.os === 'ubuntu-latest' ? 'cargo zigbuild' : 'cargo build',
      `${entry.target} on ${entry.os}`,
    );
  }
  const generate = workflow.jobs.assets.steps.find(
    (step) => step.name === 'Generate the man pages and completions',
  );
  assert.match(generate.run, /scripts\/release\/assets\.sh/);
  assert.match(generate.run, /dist\/release-assets/);
  const upload = workflow.jobs.assets.steps.find(
    (step) => step.name === 'Upload the man pages and completions',
  );
  assert.equal(upload.with.name, 'intentra-assets');
  assert.equal(upload.with.path, 'dist/release-assets/*');

  const download = workflow.jobs.build.steps.find(
    (step) => step.name === 'Download the man pages and completions',
  );
  assert.equal(download.with.name, 'intentra-assets');
  assert.equal(download.with.path, '${{ github.workspace }}/dist/release-assets');
  const packageStep = workflow.jobs.build.steps.find((step) => step.name === 'Package');
  assert.equal(packageStep.env.CARGO_COMMAND, '${{ matrix.cargo }}');
  assert.equal(packageStep.env.RELEASE_ASSETS_DIR, '${{ github.workspace }}/dist/release-assets');
  assert.equal(packageStep.env.CENTER_URL, '${{ vars.CENTER_URL }}');
  assert.equal(
    workflow.jobs.build.steps.find((step) => step.name === 'Upload the archive and its checksum').with
      .name,
    'intentra-${{ matrix.target }}',
  );

  const archives = workflow.jobs.publish.steps.find((step) => step.name === 'Download the archives');
  assert.equal(archives.with.path, 'dist/release');
  assert.equal(archives.with['merge-multiple'], true);
  assert.equal(archives.with.name, undefined);
  const create = workflow.jobs.publish.steps.find((step) => step.name === 'Create the GitHub release');
  assert.match(create.run, /dist\/release\/intentra-\*\.tar\.gz\*/);
  assert.match(create.run, /dist\/release\/intentra-\*\.zip\*/);
  assert.match(create.run, /update-manifest\.json/);
});
