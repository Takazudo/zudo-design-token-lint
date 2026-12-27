import { createRequire } from 'node:module';
import fs from 'node:fs';
import { join, relative, dirname, sep } from 'node:path';
import assert from 'node:assert/strict';

export const names = [
  'l-release',
  'l-release-audit',
  'l-release-recover',
  'l-zudo-bump',
  'l-deps-bump',
];
const aliases = ['l-make-release', 'make-release'];
const pathFor = (client, name) => `.${client}/skills/${name}/SKILL.md`;
const stat = (p) => fs.lstatSync(p, { throwIfNoEntry: false });
function ensure(path, write = false) {
  let p = '.';
  for (const d of dirname(path).split('/')) {
    p = join(p, d);
    if (write && !stat(p)) fs.mkdirSync(p);
    assert(stat(p)?.isDirectory(), p);
  }
  if (!write || stat(path)) assert(stat(path)?.isFile() && stat(path).nlink === 1, path);
}
function read(p) {
  ensure(p);
  return fs.readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
}
function registration(p, name) {
  const s = read(p);
  const m =
    /^---\nname: ([a-z0-9-]+)\ndescription: ([A-Za-z0-9 ,.()/-]+)\n---\n\n# ([a-z0-9-]+)\n\n(\S[\s\S]*)$/.exec(
      s,
    );
  assert(
    m && m[1] === name && m[1] === m[3] && m[4].trim().length > 100 && !m[4].includes('/SKILL.md'),
    p,
  );
  return m[2];
}
export function check(write = false) {
  const bodies = new Set();
  for (const d of ['.', 'doc', 'doc/src/content']) {
    assert.equal(read(d + '/CLAUDE.md'), '@AGENTS.md\n');
    const body = read(d + '/AGENTS.md').trim();
    assert(
      body.length > 300 && !/CLAUDE\.md|^\s*@.*AGENTS\.md/im.test(body) && !bodies.has(body),
      d,
    );
    bodies.add(body);
  }
  const entries = new Map();
  for (const name of [...names, ...aliases]) {
    const target = aliases.includes(name) ? 'l-release' : name;
    const source = pathFor('agents', target);
    const desc = registration(source, target);
    for (const client of ['agents', 'claude', 'grok']) {
      const p = pathFor(client, name);
      entries.set(p, source);
      if (p === source) continue;
      const pointer = relative(dirname(p), source).split(sep).join('/');
      const expected = `---
name: ${name}
description: ${desc}
${client === 'claude' && target !== 'l-release-audit' ? 'disable-model-invocation: true\n' : ''}---

# ${name}

Read and follow \`${pointer}\` (repository root \`${source}\`).
Stop if missing. Forward all arguments unchanged, including flags, order and quoting${client === 'claude' ? ' via \`$ARGUMENTS\`' : ''}.
`;
      ensure(p, write);
      if (write) fs.writeFileSync(p, expected);
      assert.equal(read(p), expected, p);
    }
  }
  scanScopes('.', entries);
  return entries;
}
if (import.meta.main)
  console.log(check(process.argv.includes('--write')).size, 'skill entries checked');

// Parse extra registrations with the installed workspace parser only when
// present. The clean canonical checkout needs no packages for generation.
function checkExtra(path) {
  const match = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(read(path));
  assert(match, path);
  const dir = fs.realpathSync(
    new URL('../../doc/node_modules/@takazudo/zudo-doc', import.meta.url),
  );
  const yaml = createRequire(dir + '/package.json')('yaml');
  const header = yaml.parse(match[1], { uniqueKeys: true, merge: true });
  assert(typeof header?.name === 'string' && header.name.trim(), path);
  assert(![...names, ...aliases].includes(header.name.trim().toLowerCase()), path);
}
function scanSkills(dir, entries) {
  assert(stat(dir)?.isDirectory(), dir);
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    assert(!item.isSymbolicLink(), path);
    if (item.isDirectory()) {
      const entry = join(path, 'SKILL.md');
      if (!entries.has(entry))
        assert(![...names, ...aliases].includes(item.name.toLowerCase()), path);
      scanSkills(path, entries);
    } else if (item.name.toLowerCase() === 'skill.md' && !entries.has(path)) checkExtra(path);
  }
}
function scanScopes(dir, entries) {
  if (dir !== '.' && stat(join(dir, '.git'))) return;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, item.name);
    if (/^\.(agents|claude|codex|grok)$/i.test(item.name)) {
      assert(item.isDirectory(), path);
      const skills = join(path, 'skills');
      if (stat(skills)) scanSkills(skills, entries);
    } else if (
      item.isDirectory() &&
      !/^(?:\.git|node_modules|fixtures?|__fixtures__|templates?|examples?|vendor|dist|build|coverage|worktrees|\.zfb.*|\.wrangler|\.cloudflare|\.zudo-doc|docs-v\d.*)$/.test(
        item.name,
      )
    ) {
      scanScopes(path, entries);
    }
  }
}
