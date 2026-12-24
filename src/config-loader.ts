/**
 * Reads a config file from disk. Kept apart from config.ts, which must stay
 * free of Node APIs because the doc site's Playground bundles it for the browser.
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  CONFIG_FILENAMES,
  ConfigError,
  DEFAULT_CONFIG,
  unknownKeyWarnings,
  validateConfigFields,
  type LintConfig,
} from './core/config.js';

/**
 * Load config from the given directory, falling back to defaults.
 *
 * A missing file (ENOENT) falls through to the next candidate filename, and
 * to DEFAULT_CONFIG if none are found — silently, as before. A file that
 * exists but cannot be read, isn't valid JSON, or has a wrongly-typed field
 * throws a ConfigError instead of being swallowed.
 */
export interface LoadConfigOptions {
  /**
   * Called once per non-fatal problem in the config file, such as an unknown
   * top-level key. Omit it to ignore warnings; the CLI prints them to stderr.
   */
  onWarning?: (message: string) => void;
}

export async function loadConfig(
  cwd: string,
  options: LoadConfigOptions = {},
): Promise<LintConfig> {
  for (const filename of CONFIG_FILENAMES) {
    const filepath = resolve(cwd, filename);

    let raw: string;
    try {
      raw = await readFile(filepath, 'utf-8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') {
        continue;
      }
      throw new ConfigError(
        `Failed to read ${filename}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch (err) {
      throw new ConfigError(
        `Failed to parse ${filename}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    validateConfigFields(parsed, filename);
    if (
      options.onWarning &&
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      for (const warning of unknownKeyWarnings(parsed, filename)) options.onWarning(warning);
    }
    const p = parsed as Partial<LintConfig>;

    // `prohibited`/`allowed` are passed through as-is (possibly undefined) —
    // resolving them against `extends`/`prohibitedAdd`/`allowedAdd` or the
    // DEFAULT_CONFIG fallback is compileConfig's job (see resolvePatternLists),
    // so the same resolution applies whether the config came from a file or
    // was constructed programmatically and passed straight to compileConfig.
    return {
      prohibited: p.prohibited,
      allowed: p.allowed,
      ignore: p.ignore ?? DEFAULT_CONFIG.ignore,
      patterns: p.patterns,
      suggestionSuffix: p.suggestionSuffix,
      semanticPrefixes: p.semanticPrefixes,
      classAttributes: p.classAttributes,
      classFunctions: p.classFunctions,
      extends: p.extends,
      prohibitedAdd: p.prohibitedAdd,
      allowedAdd: p.allowedAdd,
      suggestions: p.suggestions,
      css: p.css,
      requireIgnoreReason: p.requireIgnoreReason,
      reportUnusedIgnores: p.reportUnusedIgnores,
    };
  }

  return DEFAULT_CONFIG;
}
