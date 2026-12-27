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
  for (const client of ['agents', 'claude', 'grok', 'codex']) {
    const dir = `.${client}/skills`;
    if (!stat('.' + client)) continue;
    assert(stat('.' + client).isDirectory());
    if (!stat(dir)) continue;
    assert(stat(dir).isDirectory());
    for (const d of fs.readdirSync(dir)) {
      const path = pathFor(client, d);
      if (entries.has(path)) continue;
      assert(stat(join(dir, d)).isDirectory(), path);
      assert(![...names, ...aliases].includes(d.toLowerCase()), path);
      if (stat(path)) {
        const header = read(path).split(/^---\s*$/m)[1] ?? '';
        // Extra registrations must have a single literal name. Reject YAML
        // aliases, escaped or quoted keys and duplicate declarations.
        const lines = header.trim().split('\n');
        assert(
          lines.every((line) => /^[a-z][a-z0-9-]*:/.test(line) || /^ +/.test(line)),
          path,
        );
        const declared = lines.filter((line) => line.startsWith('name:'));
        assert(declared.length === 1 && /^name: [a-z0-9-]+$/.test(declared[0]), path);
        assert(![...names, ...aliases].includes(declared[0].slice(6)), path);
      }
    }
  }
  return entries;
}
if (import.meta.main)
  console.log(check(process.argv.includes('--write')).size, 'skill entries checked');
