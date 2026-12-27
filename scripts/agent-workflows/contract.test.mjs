import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve as absolute } from 'node:path';
import { spawnSync } from 'node:child_process';
import { check, names } from './check.mjs';
import { resolve, parseReport, choose, inventory } from './resolve-bumps.mjs';
import { gates, freezeRound, deliver, bindMerge, claimDecision } from './round.mjs';
import { yaml } from './dependencies.mjs';
const read = (p) => fs.readFileSync(p, 'utf8');
const write = (p, v) => {
  fs.mkdirSync(dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v));
};
function fixture(t) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'agent-contract-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('ordinary files, all aliases and arguments, clean generation without HOME', (t) => {
  const root = fixture(t);
  const entries = check();
  assert.equal(entries.size, 21);
  assert.equal(new Set(entries.values()).size, 5);
  for (const [p, source] of entries) {
    write(join(root, p), read(p));
    if (p !== source) {
      const pointer = read(p).match(/Read and follow `([^`]+)`/)[1];
      assert.equal(absolute(dirname(p), pointer), absolute(source));
      assert.match(read(p), /Forward all arguments unchanged/);
      if (p.startsWith('.claude')) assert.match(read(p), /\$ARGUMENTS/);
    }
  }
  for (const d of ['', 'doc', 'doc/src/content'])
    for (const name of ['AGENTS.md', 'CLAUDE.md']) {
      const p = join(d, name);
      write(join(root, p), read(p));
    }
  const run = (...args) =>
    spawnSync(process.execPath, [absolute('scripts/agent-workflows/check.mjs'), ...args], {
      cwd: root,
      env: { HOME: root },
    }).status;
  for (let i = 0; i < 2; i++) {
    assert.equal(run('--write'), 0);
    for (const p of entries.keys()) assert.equal(read(join(root, p)), read(p));
  }
  const source = '.agents/skills/l-release/SKILL.md';
  for (const [file, broken] of [
    ['CLAUDE.md', '@CLAUDE.md'],
    ['doc/AGENTS.md', read('AGENTS.md')],
    ['doc/src/content/CLAUDE.md', ''],
    ['.grok/skills/l-release/SKILL.md', 'stale'],
    [source, read(source).replace('name: l-release', 'name: other')],
    [source, read(source).replace('description:', '"name": other\ndescription:')],
  ]) {
    write(join(root, file), broken);
    assert.notEqual(run(), 0);
    write(join(root, file), read(file));
  }
  for (const p of [source, 'doc/AGENTS.md', '.claude/skills/l-release']) {
    const path = join(root, p);
    fs.renameSync(path, path + '.saved');
    assert.notEqual(run(), 0);
    fs.symlinkSync(path + '.saved', path);
    assert.notEqual(run('--write'), 0);
    fs.unlinkSync(path);
    fs.renameSync(path + '.saved', path);
  }
  const extra = join(root, '.codex/skills/other/SKILL.md');
  write(extra, '---\nname: other\n"name": l-release\n---\n');
  assert.notEqual(run(), 0);
  fs.unlinkSync(extra);
  const nested = join(root, 'doc/.codex/skills/other/SKILL.md');
  for (const header of [
    'name: l-release',
    '"name": "l-release"',
    '{ # comment\n  name: l-release,\n  description: example\n}',
    '  name: l-release # hidden\n  description: text',
    'name: >-\n  l-release',
  ]) {
    write(nested, '---\n' + header + '\n---\n');
    assert.notEqual(run(), 0, header);
  }
  write(nested, '---\n{ # unrelated\n name: other, description: "example"\n}\n---\n');
  assert.equal(run(), 0);
  for (const at of [
    nested,
    dirname(nested),
    join(root, 'doc/.codex/skills'),
    join(root, 'doc/.codex'),
  ]) {
    fs.renameSync(at, at + '.saved');
    fs.symlinkSync(at + '.saved', at);
    assert.notEqual(run(), 0);
    fs.unlinkSync(at);
    fs.renameSync(at + '.saved', at);
  }
  write(join(root, 'fixtures/.agents/skills/l-release/SKILL.md'), 'fixture');
  assert.equal(run(), 0);
});
test('public boundaries', () => {
  const config = read('doc/zfb.config.ts');
  assert.match(config, /include: \['instructions.md'\]/);
  assert.doesNotMatch(config, /preset: 'claude-code'|scanRoot:|\.agents\/skills/);
  assert.doesNotMatch(read('doc/public-guide/instructions.md'), /AGENTS.md|SKILL.md|\.claude/);
  assert.deepEqual(JSON.parse(read('package.json')).files, ['dist', 'README.md', 'LICENSE']);
  for (const n of names) assert(read('AGENTS.md').includes(n));
});
const metadata = (latest = '1.2.0', extra = []) => ({
  'dist-tags': { latest, next: '1.3.0-next.9' },
  versions: Object.fromEntries([latest, ...extra].map((v) => [v, {}])),
});
test('stable, numeric prerelease, graduation and invalid responses', () => {
  for (const prefix of ['', '^', '~'])
    assert.equal(choose(prefix + '1.0.0', metadata()).next, prefix + '1.2.0');
  assert(!choose('2.0.0', metadata()).next);
  const spec = '1.3.0-next.9';
  const m = metadata('1.2.0', [spec, '1.3.0-next.10', '1.3.0-beta.12', '2.0.0-next.14']);
  assert.equal(choose(spec, m).next, '1.3.0-next.10');
  assert.match(choose(spec, m).reason, /stale/);
  m.versions['1.3.0'] = {};
  assert.match(choose(spec, m).reason, /decision/);
  for (const bad of ['1.02.3', '1.3.0-next.1', null, {}])
    assert.throws(() => choose('1.0.0', metadata(bad)));
});
function audit(count) {
  const findings = count
    ? {
        123: {
          module_name: 'other',
          severity: 'high',
          patched_versions: '>=1.1.0',
          findings: [{ version: '1.0.0', paths: ['other'] }],
        },
      }
    : {};
  return {
    status: count,
    stdout: JSON.stringify({
      metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: count, critical: 0 } },
      advisories: findings,
    }),
  };
}
test('native advisory details, error and before/after', () => {
  assert.equal(parseReport(audit(1)).counts.high, 1);
  assert.equal(parseReport(audit(0)).counts.high, 0);
  for (const stdout of [
    '{}',
    '{"error":"unavailable"}',
    audit(1).stdout.replace('"high":1', '"high":-1'),
    audit(1).stdout.replace('"high":1', '"high":"1"'),
  ])
    assert.throws(() => parseReport({ status: 1, stdout }));
});
test('composite dry run and failure leave every file intact, reviewed apply only', async (t) => {
  const root = fixture(t),
    put = (p, x) => write(join(root, p), x);
  put('pnpm-lock.yaml', 'lock');
  put('pnpm-workspace.yaml', 'catalog: {other: 1.0.0}');
  put('package.json', {
    dependencies: {
      '@takazudo/a': '^1.0.0',
      other: '~1.0.0',
      alias: 'npm:x@1',
      local: 'workspace:*',
      catalog: 'catalog:',
    },
    peerDependencies: { peer: '^1' },
  });
  put('doc/package.json', { devDependencies: { '@takazudo/a': '1.0.0' } });
  put('nested/package-lock.json', '{}');
  put('nested/package.json', {});
  for (const path of ['templates', 'fixtures', 'node_modules', 'dist', 'repo'])
    put(path + '/package.json', 'bad');
  put('repo/.git', 'gitdir: test');
  put('ZUDO_DEPS_PINS.md', 'pins');
  fs.symlinkSync(join(root, 'templates'), join(root, 'link'));
  const snapshot = () =>
    fs
      .readdirSync(root, { recursive: true, withFileTypes: true })
      .map((f) => [f.name, f.isFile() ? read(join(f.parentPath, f.name)) : '']);
  const before = snapshot();
  const calls = [],
    audits = [];
  const opts = {
    root,
    lookup: (n) => {
      calls.push(n);
      return metadata();
    },
    report: (l) => {
      audits.push(l.manager);
      return audit(1);
    },
  };
  const plan = await resolve(['--composite', '--dry-run', '--json', '--apply'], opts);
  assert.deepEqual(calls, ['@takazudo/a', 'other']);
  assert.deepEqual(audits, ['pnpm', 'npm']);
  assert.equal(plan.changes.length, 3);
  assert.equal(plan.review.filter((r) => r.reason).length, 4);
  assert(plan.review.some((r) => r.key === 'catalog'));
  assert.equal((await resolve(['@takazudo/a'], opts)).changes.length, 2);
  await assert.rejects(
    resolve(['--composite', '--apply', 'bad'], {
      ...opts,
      lookup: (n) => (n === 'other' ? null : metadata()),
    }),
  );
  await assert.rejects(
    resolve(['--composite'], { ...opts, report: () => ({ status: 1, stdout: '{}' }) }),
  );
  assert.deepEqual(snapshot(), before);
  await resolve(['--composite', '--apply', plan.id], opts);
  assert.equal(inventory(root).manifests[0].data.dependencies.other, '~1.2.0');
  put('doc/package.json', { dependencies: { '@takazudo/a': null } });
  await assert.rejects(resolve([], opts));
});
test('actual branch filters and all release checks, age policy', () => {
  const workflow = (name) => yaml.parse(read('.github/workflows/' + name + '.yml'));
  const ci = workflow('ci'),
    preview = workflow('doc-preview');
  assert.deepEqual(ci.on, {
    push: { branches: ['main'] },
    pull_request: { branches: ['main', 'develop'] },
  });
  assert.deepEqual(preview.on, { pull_request: { branches: ['main', 'develop', 'base/**'] } });
  assert.deepEqual(workflow('doc-deploy').on, { push: { branches: ['main'] } });
  assert.deepEqual(Object.keys(workflow('release').on), ['workflow_dispatch']);
  assert.deepEqual(workflow('publish').on.push, { tags: ['v*.*.*'] });
  assert(!workflow('registry-smoke').on.push);
  const jobs = ci.jobs['test-and-build'].strategy.matrix['node-version'].map(
    (v) => 'test-and-build (' + v + ')',
  );
  for (const job of [...Object.values(ci.jobs), ...Object.values(preview.jobs)]) {
    assert(!job.if);
    if (job.name) jobs.push(job.name);
    for (const step of job.steps)
      if (step.if) assert.equal(step.if, "matrix.node-version == '24.x'");
  }
  assert.deepEqual(jobs, gates);
  const policy = yaml.parse(read('pnpm-workspace.yaml'));
  assert.equal(policy.minimumReleaseAge, 1440);
  assert.deepEqual(policy.minimumReleaseAgeExclude, ['@takazudo/*', 'create-zudo-doc@19.3.1']);
  const accepts = (name, hours) =>
    hours * 60 >= policy.minimumReleaseAge ||
    policy.minimumReleaseAgeExclude.some((p) => p.endsWith('*') && name.startsWith(p.slice(0, -1)));
  assert(accepts('@takazudo/new', 1) && accepts('normal', 25));
  for (const n of ['@other/new', 'create-new', 'create-zudo-doc']) assert(!accepts(n, 1));
});
const claimId = 'f'.repeat(40),
  head = 'a'.repeat(40),
  base = 'b'.repeat(40),
  develop = 'c'.repeat(40),
  accepted = 'd'.repeat(40);
const targets = ['one', 'two'].map((n) => ({
  name: '@takazudo/' + n,
  version: '1.0.0',
  channel: 'latest',
}));
function evidence(headSha = head) {
  const round = freezeRound({ head: headSha, base, develop, targets, claimId });
  const proof = { head: headSha, base };
  const pr = {
    ...proof,
    baseRef: 'main',
    kind: 'release',
    authorization: structuredClone(round),
    review: { ...proof, approved: true },
    develop,
    required: [],
    checks: Object.fromEntries(gates.map((n) => [n, { ...proof, result: 'success' }])),
  };
  return {
    round,
    facts: {
      pr,
      accepted,
      candidate: accepted,
      parents: [base, headSha],
      push: { sha: accepted, branch: 'main', result: 'success' },
    },
  };
}
function writer(t) {
  const file = join(fixture(t), 'claim');
  const states = new Map(
    targets.map(({ name }) => [name, { state: 'absent', neverSubmitted: true }]),
  );
  const calls = [];
  const submit = (target, provenance) => {
    calls.push(target.name);
    states.set(target.name, {
      state: 'published',
      version: target.version,
      provenance,
      finalized: true,
    });
  };
  return {
    states,
    activeClaim: () => claimId,
    calls,
    submit,
    metadata: (target) => {
      calls.push('metadata');
      states.get(target.name).finalized = true;
    },
    create: () => {
      try {
        fs.writeFileSync(file, 'active', { flag: 'wx' });
        return file;
      } catch (e) {
        if (e.code === 'EEXIST') return null;
        throw e;
      }
    },
    unlock: (path) => fs.unlinkSync(path),
    read: (target) => states.get(target.name),
  };
}
test('feature and sync never publish, frozen approvals, targets, candidate and checks', async (t) => {
  const io = writer(t);
  for (const kind of ['feature', 'sync']) {
    const { round, facts } = evidence();
    const binding = bindMerge(round, facts);
    Object.assign(facts.pr, { kind, baseRef: 'develop' });
    assert.equal(await deliver(binding, facts, io), 'no publication');
  }
  for (const mutate of [
    (f) => (f.pr.checks[gates[0]].result = 'skipped'),
    (f) => delete f.pr.checks[gates[4]],
    (f) => (f.pr.head = accepted),
    (f) => (f.pr.base = accepted),
    (f) => (f.pr.review.approved = false),
    (f) => f.pr.authorization.targets.pop(),
    (f) => (f.pr.develop = accepted),
    (f) => (f.candidate = head),
    (f) => {
      f.accepted = f.candidate = f.push.sha = develop;
    },
    (f) => (f.push.result = 'skipped'),
    (f) => f.pr.required.push('extra'),
    (f) => (f.pr.authorization.targets[0].version = '2.0.0'),
  ]) {
    const { round, facts } = evidence();
    const binding = bindMerge(round, facts);
    mutate(facts);
    await assert.rejects(deliver(binding, facts, io));
  }
  assert.deepEqual(io.calls, []);
  const { round, facts } = evidence('e'.repeat(40));
  const binding = bindMerge(round, facts);
  assert.deepEqual(await Promise.all([deliver(binding, facts, io), deliver(binding, facts, io)]), [
    'verified',
    'join',
  ]);
  assert.deepEqual(
    io.calls,
    targets.map((v) => v.name),
  );
});
test('interrupted second target, unknown state and metadata-only recovery', async (t) => {
  const io = writer(t),
    { round, facts } = evidence();
  const binding = bindMerge(round, facts);
  const [first, second] = targets;
  const submit = io.submit;
  io.submit = (target, sha) => {
    if (target.name === second.name) throw Error('interrupted');
    submit(target, sha);
  };
  await assert.rejects(deliver(binding, facts, io), /interrupted/);
  io.submit = submit;
  for (const state of [
    { state: 'unknown' },
    { state: 'absent' },
    { state: 'published', provenance: head },
  ]) {
    io.states.set(second.name, state);
    await assert.rejects(deliver(binding, facts, io));
  }
  assert.deepEqual(io.calls, [first.name]);
  io.states.set(second.name, { state: 'absent', neverSubmitted: true });
  await deliver(binding, facts, io);
  io.states.get(first.name).finalized = false;
  await deliver(binding, facts, io);
  assert.deepEqual(io.calls, [first.name, second.name, 'metadata']);
});
test('apply checks every manifest and ancestor before writing anything', async (t) => {
  for (const swap of ['link', 'identity', 'directory', 'added', 'path']) {
    const root = fixture(t),
      doc = join(root, 'doc'),
      path = join(doc, 'package.json');
    const raw = JSON.stringify({ dependencies: { '@takazudo/a': '1.0.0' } });
    write(join(root, 'pnpm-lock.yaml'), 'lock');
    write(join(root, 'package.json'), raw);
    write(path, raw);
    const plan = await resolve([], { root, lookup: () => metadata() });
    const lookup = () => {
      if (swap === 'added') write(join(root, 'extra/package.json'), {});
      if (swap === 'identity') {
        fs.renameSync(path, path + '.old');
        write(path, raw);
      }
      if (swap === 'directory') {
        fs.renameSync(doc, doc + '.old');
        fs.mkdirSync(doc);
        fs.renameSync(doc + '.old/package.json', path);
      }
      if (swap === 'path') fs.renameSync(doc, join(root, 'other'));
      if (swap === 'link') {
        fs.renameSync(doc, join(root, 'fixtures'));
        fs.symlinkSync('fixtures', doc);
      }
      return metadata();
    };
    await assert.rejects(resolve(['--apply', plan.id], { root, lookup }), swap);
    assert.equal(read(join(root, 'package.json')), raw);
    assert.equal(read(swap === 'path' ? join(root, 'other/package.json') : path), raw);
  }
});

test('durable claim survives writer interruption and requires verified cancellation or completion', async (t) => {
  const remote = join(fixture(t), 'active');
  const owner = 'release-owner';
  const claim = { id: claimId, base, develop, owner, repo: 'Takazudo/zudo-design-token-lint' };
  fs.writeFileSync(remote, JSON.stringify(claim), { flag: 'wx' });
  assert.throws(() => fs.writeFileSync(remote, 'another writer', { flag: 'wx' }), {
    code: 'EEXIST',
  });
  const facts = {
    remote: JSON.parse(read(remote)),
    actor: owner,
    verifiedOwner: owner,
    activeWriter: false,
    pendingRuns: false,
    openPR: false,
    merged: false,
    tagAbsent: true,
    registryAbsent: true,
    neverSubmitted: true,
    main: base,
    authorizationId: claimId,
    action: 'resume',
  };
  assert.equal(claimDecision(claim, facts), 'resume');
  facts.action = 'cancel';
  assert.equal(claimDecision(claim, facts), 'cancel');
  for (const bad of [
    { actor: 'stranger' },
    { verifiedOwner: null },
    { authorizationId: head },
    { remote: { ...claim, id: head } },
    { activeWriter: true },
    { pendingRuns: true },
    { openPR: true },
    { neverSubmitted: undefined },
    { registryAbsent: false },
    { tagAbsent: false },
    { merged: true, accepted },
  ])
    assert.throws(() => claimDecision(claim, { ...facts, ...bad }));
  const after = {
    ...facts,
    merged: true,
    accepted,
    docs: { sha: accepted, deploy: 'success', smoke: true },
    targetsReconciled: true,
    syncVerified: true,
  };
  assert.equal(claimDecision(claim, after), 'complete');
  for (const bad of [
    { docs: { ...after.docs, sha: head } },
    { docs: { ...after.docs, smoke: false } },
    { targetsReconciled: false },
    { syncVerified: false },
  ])
    assert.throws(() => claimDecision(claim, { ...after, ...bad }));
  const { round, facts: proof } = evidence();
  const io = writer(t);
  io.activeClaim = () => head;
  await assert.rejects(deliver(bindMerge(round, proof), proof, io));
  assert.deepEqual(io.calls, []);
  assert.deepEqual(JSON.parse(read(remote)), claim);
});
