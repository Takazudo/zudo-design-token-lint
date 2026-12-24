import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { writeFileSync, mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  parseArgs,
  readPackageVersion,
  helpText,
  runMain,
  isMainModule,
  formatGithubAnnotation,
} from './cli.js';
import { setConfig } from './core/rules.js';
import { compileConfig, DEFAULT_CONFIG } from './core/config.js';
import { makeIO, useTempDir } from './test-utils.js';

afterEach(() => {
  setConfig(compileConfig(DEFAULT_CONFIG));
});

describe('parseArgs', () => {
  it('returns help when -h is passed', () => {
    expect(parseArgs(['-h'])).toEqual({ kind: 'help' });
  });

  it('returns help when --help is passed', () => {
    expect(parseArgs(['--help'])).toEqual({ kind: 'help' });
  });

  it('returns help when --help appears among other args', () => {
    expect(parseArgs(['src/**/*.tsx', '--help'])).toEqual({ kind: 'help' });
  });

  it('returns version when -V is passed', () => {
    expect(parseArgs(['-V'])).toEqual({ kind: 'version' });
  });

  it('returns version when --version is passed', () => {
    expect(parseArgs(['--version'])).toEqual({ kind: 'version' });
  });

  it('returns run with patterns when no flags are present', () => {
    expect(parseArgs(['src/**/*.tsx', 'lib/**/*.ts'])).toEqual({
      kind: 'run',
      patterns: ['src/**/*.tsx', 'lib/**/*.ts'],
      json: false,
    });
  });

  it('returns run with empty patterns when no args', () => {
    expect(parseArgs([])).toEqual({ kind: 'run', patterns: [], json: false });
  });

  it('prefers help over version when both are set', () => {
    expect(parseArgs(['--version', '--help'])).toEqual({ kind: 'help' });
  });

  it('rejects an unrecognized short option', () => {
    expect(parseArgs(['-x'])).toEqual({ kind: 'error', message: 'Unknown option: -x' });
  });

  it('rejects an unrecognized long option', () => {
    expect(parseArgs(['--bogus'])).toEqual({ kind: 'error', message: 'Unknown option: --bogus' });
  });

  it('rejects an unrecognized option even when mixed with valid glob patterns', () => {
    expect(parseArgs(['src/**/*.tsx', '--nope'])).toEqual({
      kind: 'error',
      message: 'Unknown option: --nope',
    });
  });

  it('leaves bare glob patterns unaffected (none start with "-")', () => {
    expect(parseArgs(['src/**/*.tsx', '!src/generated/**'])).toEqual({
      kind: 'run',
      patterns: ['src/**/*.tsx', '!src/generated/**'],
      json: false,
    });
  });

  it('returns run with json: true when --json is passed', () => {
    expect(parseArgs(['--json', 'src/**/*.tsx'])).toEqual({
      kind: 'run',
      patterns: ['src/**/*.tsx'],
      json: true,
    });
  });

  it('returns run with format: "github" when --format github is passed', () => {
    expect(parseArgs(['--format', 'github', 'src/**/*.tsx'])).toEqual({
      kind: 'run',
      patterns: ['src/**/*.tsx'],
      json: false,
      format: 'github',
    });
  });

  it('returns run with format: "human" when --format human is passed explicitly', () => {
    expect(parseArgs(['--format', 'human'])).toEqual({
      kind: 'run',
      patterns: [],
      json: false,
      format: 'human',
    });
  });

  it('leaves format undefined when --format is not passed', () => {
    const parsed = parseArgs(['src/**/*.tsx']);
    expect(parsed.kind).toBe('run');
    expect(parsed.kind === 'run' && parsed.format).toBeUndefined();
  });

  it("does not treat --format's value as a glob pattern", () => {
    expect(parseArgs(['--format', 'github'])).toEqual({
      kind: 'run',
      patterns: [],
      json: false,
      format: 'github',
    });
  });

  it('supports --json and --format together', () => {
    expect(parseArgs(['--json', '--format', 'github', 'src/**/*.tsx'])).toEqual({
      kind: 'run',
      patterns: ['src/**/*.tsx'],
      json: true,
      format: 'github',
    });
  });

  it('rejects --format with no value', () => {
    expect(parseArgs(['--format'])).toEqual({
      kind: 'error',
      message: '--format requires a value: human or github',
    });
  });

  it('rejects --format with an invalid value', () => {
    expect(parseArgs(['--format', 'xml'])).toEqual({
      kind: 'error',
      message: 'Invalid --format value "xml": use human or github',
    });
  });

  it('rejects --format followed by another flag as its value', () => {
    expect(parseArgs(['--format', '--json'])).toEqual({
      kind: 'error',
      message: '--format requires a value: human or github',
    });
  });

  it('accepts the --format=github equals form', () => {
    expect(parseArgs(['--format=github', 'src/**/*.tsx'])).toEqual({
      kind: 'run',
      patterns: ['src/**/*.tsx'],
      json: false,
      format: 'github',
    });
  });

  it('accepts the --format=human equals form', () => {
    expect(parseArgs(['--format=human'])).toEqual({
      kind: 'run',
      patterns: [],
      json: false,
      format: 'human',
    });
  });

  it('rejects --format= with an invalid equals-form value', () => {
    expect(parseArgs(['--format=xml'])).toEqual({
      kind: 'error',
      message: 'Invalid --format value "xml": use human or github',
    });
  });

  it('rejects --format= with no value after the equals sign', () => {
    expect(parseArgs(['--format='])).toEqual({
      kind: 'error',
      message: '--format requires a value: human or github',
    });
  });

  it('treats everything after a "--" terminator as literal patterns', () => {
    expect(parseArgs(['--', '--weird-flag-like-dir/**'])).toEqual({
      kind: 'run',
      patterns: ['--weird-flag-like-dir/**'],
      json: false,
    });
  });

  it('does not treat -h after "--" as the help flag', () => {
    expect(parseArgs(['--', '-h'])).toEqual({
      kind: 'run',
      patterns: ['-h'],
      json: false,
    });
  });

  it('parses flags before "--" and literal patterns after it together', () => {
    expect(parseArgs(['--json', '--', '-x', 'src/**/*.tsx'])).toEqual({
      kind: 'run',
      patterns: ['-x', 'src/**/*.tsx'],
      json: true,
    });
  });
});

describe('readPackageVersion', () => {
  it('returns a non-empty semver-shaped string', () => {
    const v = readPackageVersion();
    expect(typeof v).toBe('string');
    expect(v.length).toBeGreaterThan(0);
    expect(v).toMatch(/^\d+\.\d+\.\d+/);
  });
});

describe('helpText', () => {
  it('mentions usage, both flags, the config file, and the env var', () => {
    const text = helpText();
    expect(text).toContain('Usage: design-token-lint');
    expect(text).toContain('-h, --help');
    expect(text).toContain('-V, --version');
    expect(text).toContain('.design-token-lint.json');
    expect(text).toContain('TOKEN_LINT_ALLOW_EMPTY');
  });

  it('mentions --json, --format, and the GITHUB_ACTIONS env var', () => {
    const text = helpText();
    expect(text).toContain('--json');
    expect(text).toContain('--format');
    expect(text).toContain('github');
    expect(text).toContain('GITHUB_ACTIONS');
  });
});

describe('isMainModule', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-ismain-', (dir) => {
    tmpDir = dir;
  });

  it('returns true when argv1 is a symlink pointing to the real module file', () => {
    const realFile = join(tmpDir, 'cli.js');
    const symlinkFile = join(tmpDir, 'cli-symlink.js');
    writeFileSync(realFile, '');
    symlinkSync(realFile, symlinkFile);
    // argv1 is the symlink; moduleUrl resolves to the real file
    expect(isMainModule(symlinkFile, pathToFileURL(realFile).href)).toBe(true);
  });

  it('returns true when argv1 and moduleUrl are the same real file (no symlink)', () => {
    const realFile = join(tmpDir, 'cli.js');
    writeFileSync(realFile, '');
    expect(isMainModule(realFile, pathToFileURL(realFile).href)).toBe(true);
  });

  it('returns false when argv1 points to an unrelated file', () => {
    const realFile = join(tmpDir, 'cli.js');
    const otherFile = join(tmpDir, 'other.js');
    writeFileSync(realFile, '');
    writeFileSync(otherFile, '');
    expect(isMainModule(otherFile, pathToFileURL(realFile).href)).toBe(false);
  });

  it('returns false when argv1 is undefined', () => {
    const realFile = join(tmpDir, 'cli.js');
    writeFileSync(realFile, '');
    expect(isMainModule(undefined, pathToFileURL(realFile).href)).toBe(false);
  });

  it('returns false when argv1 cannot be resolved (non-existent path) and does not throw', () => {
    const realFile = join(tmpDir, 'cli.js');
    writeFileSync(realFile, '');
    // argv1 path does not exist → realpathSync fails → falls back to raw string comparison
    const nonExistent = join(tmpDir, 'does-not-exist.js');
    expect(isMainModule(nonExistent, pathToFileURL(realFile).href)).toBe(false);
  });
});

describe('runMain — flag handling', () => {
  it('--help exits 0 and prints help text to stdout', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['--help'],
      env: {},
      cwd: process.cwd(),
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stdout.join('\n')).toContain('Usage: design-token-lint');
    expect(io.stderr).toEqual([]);
  });

  it('-h behaves the same as --help', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['-h'],
      env: {},
      cwd: process.cwd(),
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stdout.join('\n')).toContain('Usage: design-token-lint');
  });

  it('--version exits 0 and prints version from package.json to stdout', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['--version'],
      env: {},
      cwd: process.cwd(),
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stdout).toEqual([readPackageVersion()]);
    expect(io.stderr).toEqual([]);
  });

  it('-V behaves the same as --version', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['-V'],
      env: {},
      cwd: process.cwd(),
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stdout).toEqual([readPackageVersion()]);
  });
});

describe('runMain — unknown option handling', () => {
  it('exits 2 and names the option on an unrecognized short flag', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['-x'],
      env: {},
      cwd: process.cwd(),
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    const err = io.stderr.join('\n');
    expect(err).toContain('Unknown option: -x');
    expect(err).toContain('Run with --help for usage');
    expect(io.stdout).toEqual([]);
  });

  it('exits 2 and names the option on an unrecognized long flag', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['--bogus'],
      env: {},
      cwd: process.cwd(),
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    expect(io.stderr.join('\n')).toContain('Unknown option: --bogus');
  });
});

describe('runMain — --format errors', () => {
  it.each([
    [['--format=xml'], 'Invalid --format value "xml": use human or github'],
    [['--format', 'xml'], 'Invalid --format value "xml": use human or github'],
    [['--format'], '--format requires a value: human or github'],
  ])('%j exits 2 with "%s"', async (args, message) => {
    const io = makeIO();
    const code = await runMain({
      args,
      env: {},
      cwd: process.cwd(),
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    expect(io.stderr.join('\n')).toContain(message);
    expect(io.stdout).toEqual([]);
  });
});

describe('runMain — unknown config keys', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-unknown-key-', (dir) => {
    tmpDir = dir;
  });

  const run = async (args: string[]) => {
    const io = makeIO();
    const code = await runMain({
      args,
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    return { code, io };
  };

  it('warns on stderr and still exits 0 when there are no violations', async () => {
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({ prohibted: ['p-{n}'] }),
    );
    writeFileSync(join(tmpDir, 'a.tsx'), '<div className="hsp-md" />');
    const { code, io } = await run(['a.tsx']);
    expect(code).toBe(0);
    expect(io.stderr.join('\n')).toContain(
      'Unknown key "prohibted" in .design-token-lint.json is ignored (did you mean "prohibited"?)',
    );
  });

  it('keeps exit code 1 for violations and --json stdout pure JSON', async () => {
    writeFileSync(join(tmpDir, '.design-token-lint.json'), JSON.stringify({ colour: true }));
    writeFileSync(join(tmpDir, 'a.tsx'), '<div className="p-4" />');
    const { code, io } = await run(['--json', 'a.tsx']);
    expect(code).toBe(1);
    expect(JSON.parse(io.stdout.join('\n'))).toHaveLength(1);
    expect(io.stderr.join('\n')).toContain('Unknown key "colour" in .design-token-lint.json');
  });

  it('does not warn for known keys', async () => {
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({ $schema: 'x', extends: 'default', allowedAdd: ['p-4'], ignore: [] }),
    );
    writeFileSync(join(tmpDir, 'a.tsx'), '<div className="p-4" />');
    const { code, io } = await run(['a.tsx']);
    expect(code).toBe(0);
    expect(io.stderr.join('\n')).not.toContain('Unknown key');
  });
});

describe('runMain — config error handling', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-config-err-', (dir) => {
    tmpDir = dir;
  });

  it('exits 2 and names the file when the config JSON is malformed', async () => {
    writeFileSync(join(tmpDir, '.design-token-lint.json'), '{ not valid json');
    const io = makeIO();
    const code = await runMain({
      args: [],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    const err = io.stderr.join('\n');
    expect(err).toContain('Failed to parse .design-token-lint.json');
    expect(io.stdout).toEqual([]);
  });

  it('exits 2 and names the field when a config field has the wrong type', async () => {
    writeFileSync(join(tmpDir, '.design-token-lint.json'), JSON.stringify({ prohibited: 'p-{n}' }));
    const io = makeIO();
    const code = await runMain({
      args: [],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    expect(io.stderr.join('\n')).toContain('"prohibited" must be an array of strings');
  });

  it('exits 2 with a clear message when a prohibited pattern is malformed', async () => {
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({ prohibited: ['{n}'], allowed: [], ignore: [] }),
    );
    const io = makeIO();
    const code = await runMain({
      args: [],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    expect(io.stderr.join('\n')).toContain('placeholder');
  });
});

describe('runMain — empty match handling', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-test-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    // Create an empty src/ directory so the pattern is valid but matches nothing.
    mkdirSync(join(tmpDir, 'src'));
  });

  it('exits 2 when no files match (default)', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['nonexistent/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    const err = io.stderr.join('\n');
    expect(err).toContain('No files matched any of the configured patterns');
    expect(err).toContain('nonexistent/**/*.tsx');
    expect(err).toContain('TOKEN_LINT_ALLOW_EMPTY');
  });

  it('exits 0 when no files match and TOKEN_LINT_ALLOW_EMPTY=1', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['nonexistent/**/*.tsx'],
      env: { TOKEN_LINT_ALLOW_EMPTY: '1' },
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    const err = io.stderr.join('\n');
    // Warning should still be printed for visibility.
    expect(err).toContain('No files matched any of the configured patterns');
  });

  it('treats empty TOKEN_LINT_ALLOW_EMPTY as unset (still exits 2)', async () => {
    const io = makeIO();
    const code = await runMain({
      args: ['nonexistent/**/*.tsx'],
      env: { TOKEN_LINT_ALLOW_EMPTY: '' },
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
  });

  it.each(['0', 'false', 'no', 'off', '  '])(
    'treats TOKEN_LINT_ALLOW_EMPTY=%j as falsy (still exits 2)',
    async (value) => {
      const io = makeIO();
      const code = await runMain({
        args: ['nonexistent/**/*.tsx'],
        env: { TOKEN_LINT_ALLOW_EMPTY: value },
        cwd: tmpDir,
        stdout: io.write.stdout,
        stderr: io.write.stderr,
      });
      expect(code).toBe(2);
    },
  );

  it.each(['1', 'true', 'TRUE', 'yes', 'on', ' true '])(
    'treats TOKEN_LINT_ALLOW_EMPTY=%j as truthy (exits 0)',
    async (value) => {
      const io = makeIO();
      const code = await runMain({
        args: ['nonexistent/**/*.tsx'],
        env: { TOKEN_LINT_ALLOW_EMPTY: value },
        cwd: tmpDir,
        stdout: io.write.stdout,
        stderr: io.write.stderr,
      });
      expect(code).toBe(0);
    },
  );
});

describe('runMain — pattern precedence (args > config.patterns > defaults)', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-precedence-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    // A violation reachable only via DEFAULT_PATTERNS (src/**/*.{tsx,jsx,astro}).
    mkdirSync(join(tmpDir, 'src'), { recursive: true });
    writeFileSync(join(tmpDir, 'src', 'from-default.tsx'), `<div className="p-4">`);
    // A violation reachable only via the config file's "patterns" field.
    mkdirSync(join(tmpDir, 'from-config'), { recursive: true });
    writeFileSync(join(tmpDir, 'from-config', 'only.tsx'), `<div className="m-8">`);
    // A violation reachable only via CLI args.
    mkdirSync(join(tmpDir, 'from-args'), { recursive: true });
    writeFileSync(join(tmpDir, 'from-args', 'only.tsx'), `<div className="gap-6">`);
  });

  it('CLI args win over config.patterns', async () => {
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({ patterns: ['from-config/**/*.tsx'] }),
    );
    const io = makeIO();
    const code = await runMain({
      args: ['--json', 'from-args/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    const results = JSON.parse(io.stdout[0]);
    const classNames = results.map((r: { className: string }) => r.className);
    expect(classNames).toEqual(['gap-6']);
  });

  it('config.patterns wins over defaults when no CLI args are given', async () => {
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({ patterns: ['from-config/**/*.tsx'] }),
    );
    const io = makeIO();
    const code = await runMain({
      args: ['--json'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    const results = JSON.parse(io.stdout[0]);
    const classNames = results.map((r: { className: string }) => r.className);
    expect(classNames).toEqual(['m-8']);
  });

  it('falls back to DEFAULT_PATTERNS when neither CLI args nor config.patterns are given', async () => {
    // No config file at all — loadConfig falls through to DEFAULT_CONFIG,
    // whose `patterns` field is undefined, so runMain uses DEFAULT_PATTERNS.
    const io = makeIO();
    const code = await runMain({
      args: ['--json'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    const results = JSON.parse(io.stdout[0]);
    const classNames = results.map((r: { className: string }) => r.className);
    expect(classNames).toEqual(['p-4']);
  });
});

describe('runMain — happy path still works', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-test-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'));
  });

  it('returns 0 when files match and have no violations', async () => {
    writeFileSync(join(tmpDir, 'src', 'clean.tsx'), `<div className="flex">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
  });

  it('returns 1 when violations are found', async () => {
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
  });
});

describe('runMain — --json output', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-json-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'));
  });

  it('prints a JSON array of flat LintResult objects on stdout and keeps exit code 1', async () => {
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['--json', 'src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stdout).toHaveLength(1);
    const parsed = JSON.parse(io.stdout[0]);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThan(0);
    for (const result of parsed) {
      expect(Object.keys(result).sort()).toEqual(
        ['className', 'filePath', 'line', 'reason'].sort(),
      );
    }
    expect(parsed[0].filePath).toContain('dirty.tsx');
    expect(parsed[0].className).toBe('p-4');
    // Human-readable output still goes to stderr, unaffected.
    expect(io.stderr.join('\n')).toContain('dirty.tsx');
    expect(io.stderr.join('\n')).toContain('Found 1 violation(s)');
  });

  it('prints an empty JSON array on stdout and exits 0 when there are no violations', async () => {
    writeFileSync(join(tmpDir, 'src', 'clean.tsx'), `<div className="flex">`);
    const io = makeIO();
    const code = await runMain({
      args: ['--json', 'src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stdout).toEqual(['[]']);
  });
});

describe('runMain — --format github output', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-github-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'));
  });

  it('prints one ::error workflow command per violation on stdout', async () => {
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['--format', 'github', 'src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stdout).toHaveLength(1);
    expect(io.stdout[0]).toMatch(/^::error file=.*dirty\.tsx,line=\d+::p-4 — .+$/);
  });

  it('auto-selects github format when GITHUB_ACTIONS env var is truthy', async () => {
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: { GITHUB_ACTIONS: 'true' },
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stdout).toHaveLength(1);
    expect(io.stdout[0]).toMatch(/^::error /);
  });

  it('an explicit --format human wins over GITHUB_ACTIONS=true', async () => {
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['--format', 'human', 'src/**/*.tsx'],
      env: { GITHUB_ACTIONS: 'true' },
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stdout).toEqual([]);
    expect(io.stderr.join('\n')).toContain('dirty.tsx');
  });

  it('does not auto-select github format when GITHUB_ACTIONS is falsy', async () => {
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: { GITHUB_ACTIONS: 'false' },
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stdout).toEqual([]);
  });
});

describe('formatGithubAnnotation — workflow command escaping', () => {
  it('formats a plain violation as an ::error command', () => {
    expect(
      formatGithubAnnotation({
        filePath: 'src/app.tsx',
        line: 3,
        className: 'p-4',
        reason: 'Numeric spacing',
      }),
    ).toBe('::error file=src/app.tsx,line=3::p-4 — Numeric spacing');
  });

  it('escapes commas and colons in the file property so they are not parsed as delimiters', () => {
    const annotation = formatGithubAnnotation({
      filePath: 'src/foo,bar:baz.tsx',
      line: 1,
      className: 'p-4',
      reason: 'Numeric spacing',
    });
    expect(annotation).toContain('file=src/foo%2Cbar%3Abaz.tsx,line=1');
  });

  it('escapes %, CR, and LF in the message data', () => {
    const annotation = formatGithubAnnotation({
      filePath: 'src/app.tsx',
      line: 1,
      className: 'w-[50%]',
      reason: 'multi\nline\r reason',
    });
    expect(annotation).toBe('::error file=src/app.tsx,line=1::w-[50%25] — multi%0Aline%0D reason');
  });
});

describe('runMain — human mode is unchanged by the new flags', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-human-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'));
  });

  it('produces identical stderr output and empty stdout without --json/--format', async () => {
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stdout).toEqual([]);
    const err = io.stderr.join('\n');
    expect(err).toContain('dirty.tsx');
    expect(err).toContain('p-4');
    expect(err).toContain('Found 1 violation(s) in 1 file(s).');
  });
});

describe('runMain — directory matches do not crash (nodir glob)', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-nodir-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'), { recursive: true });
  });

  it('lints files only when a directory literally named "*.tsx" is also matched', async () => {
    // A directory whose name ends in .tsx is matched by the default pattern
    // src/**/*.{tsx,jsx,astro} just like a real file would be. Pre-fix, glob
    // returned it too and readFile blew up with EISDIR.
    mkdirSync(join(tmpDir, 'src', 'dirname.tsx'), { recursive: true });
    writeFileSync(join(tmpDir, 'src', 'real.tsx'), `<div className="flex">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stderr.join('\n')).toContain('No design token violations found');
  });

  it('lints files only for a broad "src/**" pattern that also matches directories', async () => {
    mkdirSync(join(tmpDir, 'src', 'subdir'), { recursive: true });
    writeFileSync(join(tmpDir, 'src', 'subdir', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stderr.join('\n')).toContain('Found 1 violation(s)');
  });
});

describe('runMain — unreadable file reports cleanly instead of crashing', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-unreadable-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'), { recursive: true });
  });

  it('exits 2 with a one-line message naming the file, not a raw stack dump', async () => {
    // A broken symlink is matched by glob (nodir only excludes directories)
    // but fails to read with ENOENT — this models both "unreadable file"
    // and the "deleted/replaced between glob and read" race the fix guards
    // against, without depending on root/non-root permission semantics.
    symlinkSync(
      join(tmpDir, 'src', 'does-not-exist-target.tsx'),
      join(tmpDir, 'src', 'broken.tsx'),
    );
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    const err = io.stderr.join('\n');
    expect(err).toContain('Failed to read');
    expect(err).toContain('broken.tsx');
    // Clean single-line report, not a raw Node stack trace.
    expect(err).not.toContain('    at ');
    expect(io.stdout).toEqual([]);
  });
});

describe('runMain — patterns: [] in config', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-empty-patterns-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'), { recursive: true });
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
  });

  it('exits 2 naming the empty "patterns" config field instead of the generic no-match message', async () => {
    writeFileSync(join(tmpDir, '.design-token-lint.json'), JSON.stringify({ patterns: [] }));
    const io = makeIO();
    const code = await runMain({
      args: [],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(2);
    const err = io.stderr.join('\n');
    expect(err).toContain('"patterns"');
    expect(err).not.toContain('No files matched any of the configured patterns');
  });

  it('CLI args still win over an empty config.patterns (no error)', async () => {
    writeFileSync(join(tmpDir, '.design-token-lint.json'), JSON.stringify({ patterns: [] }));
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stderr.join('\n')).toContain('Found 1 violation(s)');
  });
});

describe('runMain — __inbox/ is no longer ignored by default', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-inbox-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src', '__inbox'), { recursive: true });
  });

  it('lints a violating file under a directory named __inbox/ (old default-ignore is gone)', async () => {
    writeFileSync(join(tmpDir, 'src', '__inbox', 'scratch.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    const err = io.stderr.join('\n');
    expect(err).toContain('__inbox');
    expect(err).toContain('Found 1 violation(s)');
  });
});

describe('runMain — CSS scanning wiring (issue #131)', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-css-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'), { recursive: true });
    // A Tailwind violation reachable via DEFAULT_PATTERNS.
    writeFileSync(join(tmpDir, 'src', 'comp.tsx'), `<div className="p-4">`);
    // A CSS violation reachable only via css.patterns.
    writeFileSync(
      join(tmpDir, 'src', 'styles.css'),
      `.modal {\n  z-index: 9999;\n  background: #ffe4e4;\n}`,
    );
  });

  it('scans css.patterns alongside the Tailwind patterns', async () => {
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({ css: { zIndex: true, colorLiterals: true, patterns: ['src/**/*.css'] } }),
    );
    const io = makeIO();
    const code = await runMain({
      args: ['--json'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    const results = JSON.parse(io.stdout[0]) as { className: string; filePath: string }[];
    const classNames = results.map((r) => r.className).sort();
    // Tailwind p-4 (from the default .tsx pattern) plus the two CSS violations.
    expect(classNames).toEqual(['background: #ffe4e4', 'p-4', 'z-index: 9999']);
  });

  it('does not scan the .css file when the css section is absent (regression pin)', async () => {
    // No config at all — the .css file is not covered by DEFAULT_PATTERNS and
    // no css section exists, so only the Tailwind violation is reported.
    const io = makeIO();
    const code = await runMain({
      args: ['--json'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    const results = JSON.parse(io.stdout[0]) as { className: string }[];
    expect(results.map((r) => r.className)).toEqual(['p-4']);
  });

  it('lets css.patterns be the only thing scanned when patterns is []', async () => {
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({ patterns: [], css: { zIndex: true, patterns: ['src/**/*.css'] } }),
    );
    const io = makeIO();
    const code = await runMain({
      args: ['--json'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    const results = JSON.parse(io.stdout[0]) as { className: string }[];
    // Only the css z-index violation (colorLiterals off, tailwind patterns empty).
    expect(results.map((r) => r.className)).toEqual(['z-index: 9999']);
  });

  it('applies object-form zIndex allowances from JSON config', async () => {
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({
        patterns: [],
        css: { zIndex: { allowed: [0] }, patterns: ['src/**/*.css'] },
      }),
    );
    writeFileSync(
      join(tmpDir, 'src', 'styles.css'),
      `.a {
  z-index: 0;
  z-index: 1;
  z-index: calc(70 + 1);
}`,
    );
    const io = makeIO();
    const code = await runMain({
      args: ['--json'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    const results = JSON.parse(io.stdout[0]) as { className: string }[];
    expect(results.map((r) => r.className)).toEqual(['z-index: 1', 'z-index: calc(70 + 1)']);
  });
});

describe('runMain — ignore-glob coverage (issue #133)', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-ignore-glob-', (dir) => {
    tmpDir = dir;
  });

  it('a config "ignore" glob excludes a violating file under the matched directory', async () => {
    mkdirSync(join(tmpDir, 'src', 'skip'), { recursive: true });
    writeFileSync(join(tmpDir, 'src', 'skip', 'dirty.tsx'), `<div className="p-4">`);
    // A non-ignored, clean control file so the run scans something and
    // reports "no violations" rather than "no files matched" (exit 2).
    writeFileSync(join(tmpDir, 'src', 'clean.tsx'), `<div className="flex">`);
    writeFileSync(
      join(tmpDir, '.design-token-lint.json'),
      JSON.stringify({ ignore: ['**/skip/**'] }),
    );
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stderr.join('\n')).toContain('No design token violations found');
  });

  it('DEFAULT_CONFIG.ignore skips a *.test.tsx file even though it matches the scan pattern', async () => {
    mkdirSync(join(tmpDir, 'src'), { recursive: true });
    writeFileSync(join(tmpDir, 'src', 'comp.test.tsx'), `<div className="p-4">`);
    writeFileSync(join(tmpDir, 'src', 'clean.tsx'), `<div className="flex">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stderr.join('\n')).toContain('No design token violations found');
  });

  it('DEFAULT_IGNORE_PATTERNS skips a violating file under a nested node_modules/ directory', async () => {
    mkdirSync(join(tmpDir, 'src', 'node_modules', 'pkg'), { recursive: true });
    writeFileSync(join(tmpDir, 'src', 'node_modules', 'pkg', 'dirty.tsx'), `<div className="p-4">`);
    writeFileSync(join(tmpDir, 'src', 'clean.tsx'), `<div className="flex">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stderr.join('\n')).toContain('No design token violations found');
  });

  it('DEFAULT_IGNORE_PATTERNS skips a violating file under a nested dist/ directory', async () => {
    mkdirSync(join(tmpDir, 'src', 'dist'), { recursive: true });
    writeFileSync(join(tmpDir, 'src', 'dist', 'dirty.tsx'), `<div className="p-4">`);
    writeFileSync(join(tmpDir, 'src', 'clean.tsx'), `<div className="flex">`);
    const io = makeIO();
    const code = await runMain({
      args: ['src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stderr.join('\n')).toContain('No design token violations found');
  });
});

describe('runMain — --json and --format combos (issue #133)', () => {
  let tmpDir: string;
  useTempDir('design-token-lint-json-format-', (dir) => {
    tmpDir = dir;
  });

  beforeEach(() => {
    mkdirSync(join(tmpDir, 'src'));
  });

  it('--json wins over --format github on stdout when both are passed', async () => {
    writeFileSync(join(tmpDir, 'src', 'dirty.tsx'), `<div className="p-4">`);
    const io = makeIO();
    const code = await runMain({
      args: ['--json', '--format', 'github', 'src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(1);
    expect(io.stdout).toHaveLength(1);
    const parsed = JSON.parse(io.stdout[0]);
    expect(Array.isArray(parsed)).toBe(true);
    expect(parsed.length).toBeGreaterThan(0);
    // The output is the JSON array, not a github ::error annotation line.
    expect(io.stdout[0]).not.toMatch(/^::error/);
  });

  it('--format github with zero violations exits 0 with empty stdout', async () => {
    writeFileSync(join(tmpDir, 'src', 'clean.tsx'), `<div className="flex">`);
    const io = makeIO();
    const code = await runMain({
      args: ['--format', 'github', 'src/**/*.tsx'],
      env: {},
      cwd: tmpDir,
      stdout: io.write.stdout,
      stderr: io.write.stderr,
    });
    expect(code).toBe(0);
    expect(io.stdout).toEqual([]);
  });
});
