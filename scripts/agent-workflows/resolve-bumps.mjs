import fs from 'node:fs';
import { join, dirname, resolve as absolute } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { semver as sv, yaml } from './dependencies.mjs';

const manager = {
  'pnpm-lock.yaml': 'pnpm',
  'package-lock.json': 'npm',
  'npm-shrinkwrap.json': 'npm',
  'yarn.lock': 'yarn',
  'bun.lock': 'bun',
  'bun.lockb': 'bun',
};
const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const valid = (v) =>
  typeof v === 'string' &&
  sv.valid(v) !== null &&
  new sv.SemVer(v).raw === v &&
  !/^[v=\s]|\s$/.test(v);
const namePattern = /^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i;
const firstParty = (n) => n.startsWith('@takazudo/') || n === 'create-zudo-doc';
const skip =
  /^(?:\..*|node_modules|dist|build|out|coverage|target|vendor|generated|cache|worktrees|__inbox|__fixtures__|fixtures?|test-results)$/;
// Bind approval to physical files, including every ancestor. Directory times
// are deliberately excluded because unrelated output can change them.
function identity(stat) {
  return [stat.dev, stat.ino, stat.birthtimeNs].map(String);
}
function manifestIdentity(root, path) {
  const full = absolute(root, path);
  const parents = [];
  for (let dir = dirname(full); ; dir = dirname(dir)) {
    const st = fs.lstatSync(dir, { bigint: true });
    assert(st.isDirectory(), dir);
    parents.push(identity(st));
    if (dir === dirname(dir)) break;
  }
  const file = fs.lstatSync(full, { bigint: true });
  assert(file.isFile() && file.nlink === 1n, full);
  return { parents, file: identity(file), ctime: String(file.ctimeNs) };
}
function snapshot(manifests) {
  return manifests.map(({ path, raw, lock, physical }) => ({ path, raw, lock, physical }));
}
function applyReviewed(root, roots, manifests, dirty) {
  const handles = new Map();
  try {
    // Acquire every destination without truncation. Never reopen a path for writing.
    for (const file of dirty) {
      const path = join(root, file.path);
      assert.deepEqual(manifestIdentity(root, file.path), file.physical);
      const fd = fs.openSync(path, fs.constants.O_RDWR | fs.constants.O_NOFOLLOW);
      handles.set(file, fd);
      const st = fs.fstatSync(fd, { bigint: true });
      assert(st.isFile() && st.nlink === 1n);
      assert.deepEqual(identity(st), file.physical.file);
      assert.equal(fs.readFileSync(fd, 'utf8'), file.raw);
    }
    const current = inventory(root);
    assert.deepEqual(current.roots, roots, 'lock inventory changed');
    assert.deepEqual(
      snapshot(current.manifests),
      snapshot(manifests),
      'manifest inventory changed',
    );
    for (const [file, fd] of handles) {
      const bytes = Buffer.from(JSON.stringify(file.data, null, 2) + '\n');
      let offset = 0;
      while (offset < bytes.length) {
        const n = fs.writeSync(fd, bytes, offset, bytes.length - offset, offset);
        assert(n > 0);
        offset += n;
      }
      fs.ftruncateSync(fd, bytes.length);
    }
  } finally {
    for (const fd of handles.values()) fs.closeSync(fd);
  }
}
export function inventory(root) {
  const roots = [],
    manifests = [],
    review = [];
  function visit(dir, lock) {
    const entries = fs.readdirSync(join(root, dir), { withFileTypes: true });
    assert(fs.lstatSync(join(root, dir)).isDirectory(), dir);
    if (dir !== '.' && entries.some((e) => e.name === '.git')) return;
    const files = entries.filter((e) => e.isFile()).map((e) => e.name);
    const locks = files.filter((f) => Object.hasOwn(manager, f));
    assert(locks.length <= 1, 'ambiguous locks ' + dir);
    if (locks.length) {
      lock = {
        dir,
        manager: manager[locks[0]],
        digest: createHash('sha256')
          .update(fs.readFileSync(join(root, dir, locks[0])))
          .digest('hex'),
      };
      roots.push(lock);
    }
    for (const file of files) {
      const path = join(dir, file);
      const read = () => fs.readFileSync(join(root, path), 'utf8');
      if (file === 'pnpm-workspace.yaml') {
        const data = yaml.parse(read());
        assert(object(data), path);
        for (const key of ['catalog', 'catalogs', 'overrides', 'packageExtensions'])
          if (key in data) review.push({ path, key, value: data[key] });
      } else if (file === 'package.json') {
        const raw = read(),
          data = JSON.parse(raw);
        assert(
          fs.lstatSync(join(root, path)).nlink === 1 && lock && object(data),
          'invalid manifest or missing lock ' + path,
        );
        manifests.push({ path, raw, data, lock: lock.dir, physical: manifestIdentity(root, path) });
        for (const key of ['overrides', 'resolutions', 'pnpm', 'peerDependenciesMeta'])
          if (key in data) review.push({ path, key, value: data[key] });
      } else if (/PINS\.md|generated|package\.json\./i.test(file))
        review.push({ path, key: 'pins' });
    }
    for (const e of entries)
      if (e.isDirectory()) {
        const child = join(dir, e.name);
        if (/^(?:templates?|examples?|scaffolds?|generated|vendor)$/i.test(e.name))
          review.push({ path: child, key: 'manual' });
        else if (!skip.test(e.name)) visit(child, lock);
      }
  }
  visit('.', null);
  return { roots, manifests, review };
}

export function choose(spec, metadata, third = false) {
  const prefix = spec.match(/^[~^]?/)[0],
    current = spec.slice(prefix.length);
  assert(
    valid(current) &&
      object(metadata) &&
      object(metadata.versions) &&
      object(metadata['dist-tags']),
    'invalid registry metadata',
  );
  const versions = Object.keys(metadata.versions),
    tags = metadata['dist-tags'];
  assert(
    versions.length && versions.every((v) => valid(v) && object(metadata.versions[v])),
    'invalid versions',
  );
  const pre = sv.prerelease(current);
  let target, reason;
  if (pre) {
    const line = pre.slice(0, -1).join('.');
    const base = current.split('-')[0];
    if (!line || typeof pre.at(-1) !== 'number') return { reason: 'review prerelease line' };
    const matches = versions.filter((v) => {
      const parts = sv.prerelease(v);
      return (
        v.startsWith(base + '-') &&
        parts?.slice(0, -1).join('.') === line &&
        typeof parts.at(-1) === 'number'
      );
    });
    target = sv.rsort(matches)[0];
    if (
      versions.includes(base) ||
      (valid(tags.latest) && !sv.prerelease(tags.latest) && sv.gte(tags.latest, base))
    )
      return {
        reason: 'graduation requires decision',
        candidate: versions.includes(base) ? base : tags.latest,
      };
    assert(target, 'missing prerelease line');
    reason = tags[line] === target ? 'same line' : 'stale or missing ' + line + ' tag';
  } else {
    target = tags.latest;
    assert(
      valid(target) && !sv.prerelease(target) && versions.includes(target),
      'invalid stable latest',
    );
    reason = versions.some((v) => !sv.prerelease(v) && sv.gt(v, target))
      ? 'stable latest trails a newer version'
      : 'stable latest';
    if (third && sv.major(target) > sv.major(current)) {
      target =
        sv.rsort(
          versions.filter((v) => !sv.prerelease(v) && sv.major(v) === sv.major(current)),
        )[0] ?? current;
      reason = 'same major only, review major separately';
    }
  }
  if (!sv.gt(target, current))
    return { reason: sv.lt(target, current) ? 'refuse downgrade' : reason };
  return { next: prefix + target, reason };
}

export function parseReport({ status, stdout, error }) {
  assert(!error && [0, 1].includes(status), 'audit unavailable');
  const data = JSON.parse(stdout);
  assert(
    object(data) && !('error' in data) && !('message' in data) && !('errors' in data),
    'audit error',
  );
  const counts = data.metadata?.vulnerabilities;
  const levels = ['info', 'low', 'moderate', 'high', 'critical'];
  assert(
    object(counts) && levels.every((l) => Number.isSafeInteger(counts[l]) && counts[l] >= 0),
    'invalid advisory counts',
  );
  const total = levels.reduce((sum, l) => sum + counts[l], 0);
  assert(
    (counts.total === undefined || counts.total === total) && (total > 0 || status === 0),
    'inconsistent audit result',
  );
  const findings = data.advisories ?? data.vulnerabilities;
  assert(
    object(findings) && Object.keys(findings).length > 0 === total > 0,
    'missing advisory detail',
  );
  for (const [id, value] of Object.entries(findings)) {
    assert(
      id && object(value) && levels.includes(value.severity) && counts[value.severity] > 0,
      'invalid advisory',
    );
    const name = value.module_name ?? value.name;
    assert(typeof name === 'string' && namePattern.test(name), 'invalid advisory package');
    if (data.advisories)
      assert(
        typeof value.patched_versions === 'string' &&
          value.patched_versions.trim() &&
          sv.validRange(value.patched_versions) !== null &&
          Array.isArray(value.findings) &&
          value.findings.length &&
          value.findings.every(
            (f) =>
              object(f) &&
              valid(f.version) &&
              Array.isArray(f.paths) &&
              f.paths.length &&
              f.paths.every((p) => typeof p === 'string' && p.trim()),
          ),
        'missing remediation detail',
      );
    else
      assert(
        Array.isArray(value.via) &&
          value.via.length &&
          typeof value.range === 'string' &&
          value.range.trim() &&
          sv.validRange(value.range) !== null &&
          value.via.every((v) =>
            typeof v === 'string'
              ? namePattern.test(v)
              : object(v) &&
                Number.isSafeInteger(v.source) &&
                typeof v.title === 'string' &&
                v.title.trim(),
          ) &&
          (typeof value.fixAvailable === 'boolean' ||
            (object(value.fixAvailable) &&
              typeof value.fixAvailable.name === 'string' &&
              namePattern.test(value.fixAvailable.name) &&
              valid(value.fixAvailable.version) &&
              typeof value.fixAvailable.isSemVerMajor === 'boolean')),
        'missing vulnerability detail',
      );
  }
  for (const level of levels)
    assert(
      counts[level] > 0 === Object.values(findings).some((f) => f.severity === level),
      'inconsistent severity',
    );
  return { counts, findings };
}

function audit({ dir, manager }) {
  assert(['npm', 'pnpm'].includes(manager), 'review native audit for ' + manager);
  return spawnSync(manager, ['audit', '--json'], {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
}
async function registry(name) {
  const response = await fetch('https://registry.npmjs.org/' + encodeURIComponent(name), {
    signal: AbortSignal.timeout(30000),
  });
  assert(response.ok, name + ' registry ' + response.status);
  const data = await response.json();
  assert(data.name === name, 'registry identity mismatch');
  return data;
}

export async function resolve(args, { root = '.', lookup = registry, report = audit } = {}) {
  const filters = args.filter((a) => !a.startsWith('--'));
  const flags = args.filter((a) => a.startsWith('--'));
  const dry = flags.includes('--dry-run'),
    composite = flags.includes('--composite');
  const apply = args.indexOf('--apply');
  const token = apply < 0 ? null : args[apply + 1];
  if (apply >= 0 && token && !token.startsWith('--')) filters.splice(filters.indexOf(token), 1);
  assert(
    flags.every((f) =>
      ['--json', '--apply', '--dry-run', '--composite', '--reports'].includes(f),
    ) && filters.every((n) => namePattern.test(n)),
    'invalid arguments',
  );
  const { roots, manifests, review } = inventory(root);
  const reports = [];
  if (composite || flags.includes('--reports'))
    for (const lock of roots)
      reports.push({
        ...lock,
        ...parseReport(await report({ ...lock, dir: join(root, lock.dir) })),
      });
  if (flags.includes('--reports')) return reports;
  const seen = new Map(),
    changes = [],
    dirty = new Set();
  for (const file of manifests) {
    const { data, path, lock } = file;
    for (const key of [
      'dependencies',
      'optionalDependencies',
      'devDependencies',
      'peerDependencies',
    ]) {
      if (!(key in data)) continue;
      assert(object(data[key]), path + ' invalid ' + key);
      for (const [name, spec] of Object.entries(data[key])) {
        assert(
          namePattern.test(name) &&
            typeof spec === 'string' &&
            spec.trim() === spec &&
            spec.length > 0,
          'invalid dependency ' + name,
        );
        const entry = { lock, path, key, name, spec };
        if (!valid(spec.replace(/^[~^]/, ''))) {
          assert(
            spec === 'catalog:' ||
              sv.validRange(spec) ||
              /^(?:[a-z][a-z0-9+.-]*:.+|[a-zA-Z][\w.-]*|[\w.-]+\/.+|git@.+|[./].+)$/i.test(spec),
            'malformed spec ' + spec,
          );
          review.push({
            ...entry,
            reason:
              key === 'peerDependencies'
                ? 'check peer compatibility separately'
                : 'preserve non-simple spec',
          });
          continue;
        }
        if (key === 'peerDependencies') {
          review.push({ ...entry, reason: 'check peer compatibility separately' });
          continue;
        }
        if (!firstParty(name) && !composite) continue;
        if (filters.length && !filters.includes('all') && !filters.includes(name)) continue;
        if (!seen.has(name)) seen.set(name, await lookup(name));
        const result = choose(spec, seen.get(name), !firstParty(name));
        if (result.next) {
          changes.push({ ...entry, ...result });
          data[key][name] = result.next;
          dirty.add(file);
        } else review.push({ ...entry, ...result });
      }
    }
  }
  const plan = { roots, reports, changes, review };
  plan.id = createHash('sha256')
    .update(JSON.stringify([plan, snapshot(manifests)]))
    .digest('hex');
  if (!dry && apply >= 0) {
    assert(token === plan.id, 'review a current plan first');
    applyReviewed(root, roots, manifests, dirty);
  }
  return plan;
}
if (import.meta.main) {
  const args = process.argv.slice(2);
  const result = await resolve(args);
  if (args.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else console.dir(result, { depth: null });
}
