import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// The doc site's Playground bundles src/core/ for the browser, so nothing in
// it may import a Node built-in or a module from outside src/core/.
const CORE_DIR = join(import.meta.dirname, 'core');
const coreFiles = readdirSync(CORE_DIR).filter((f) => f.endsWith('.ts'));

describe('src/core is browser-safe', () => {
  it('has modules to check', () => {
    expect(coreFiles.length).toBeGreaterThan(0);
  });

  it.each(coreFiles)('%s imports only sibling core modules', (file) => {
    const source = readFileSync(join(CORE_DIR, file), 'utf8');
    const specifiers = [...source.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map((m) => m[1]);
    for (const specifier of specifiers) {
      expect(specifier, `${file} imports "${specifier}"`).toMatch(/^\.\/[\w-]+\.js$/);
    }
  });
});
