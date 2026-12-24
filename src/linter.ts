/**
 * Main linter entry points. lintFile reads from disk; the browser-safe core is
 * lint-content.ts.
 */

import { readFile } from 'node:fs/promises';
import type { CompiledConfig } from './core/config.js';
import { lintContent, type LintResult } from './core/lint-content.js';

export { lintContent, type LintResult };

/**
 * Lint a single file for design token violations.
 *
 * `config` defaults to the module-level config set with `setConfig()`.
 */
export async function lintFile(filePath: string, config?: CompiledConfig): Promise<LintResult[]> {
  const content = await readFile(filePath, 'utf-8');
  return lintContent(filePath, content, config);
}
