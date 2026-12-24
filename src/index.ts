export {
  checkClass,
  checkClassWithConfig,
  setConfig,
  getConfig,
  type Violation,
} from './core/rules.js';
export {
  extractClasses,
  type ExtractedClass,
  type ExtractorOptions,
  DEFAULT_CLASS_ATTRIBUTES,
  DEFAULT_CLASS_FUNCTIONS,
} from './core/extractor.js';
export { lintFile, lintContent, type LintResult } from './linter.js';
// Additive — issue #129: extractor ignore-comment metadata (internal groundwork
// for wave-5 ignore-hygiene reporting; does not change extractClasses()).
export {
  extractClassesWithMeta,
  type IgnoreKind,
  type IgnoreRecord,
  type ExtractWithMetaResult,
} from './core/extractor.js';
export { loadConfig, type LoadConfigOptions } from './config-loader.js';
export {
  compileConfig,
  compilePattern,
  DEFAULT_CONFIG,
  CONFIG_PRESETS,
  DEFAULT_PRESET_NAME,
  type LintConfig,
  type CompiledConfig,
  type CompiledRule,
  type ConfigPreset,
  type CssConfig,
} from './core/config.js';

// --- issue #131: CSS/SCSS declaration scanning (opt-in) ---
export {
  extractCssDeclarations,
  extractCssDeclarationsWithMeta,
  type CssDeclaration,
  type CssExtractorOptions,
  type CssIgnoreKind,
  type CssIgnoreRecord,
  type CssExtractWithMetaResult,
} from './core/css-extractor.js';
export { checkDeclaration, type CssViolation, type CompiledCssConfig } from './core/css-rules.js';
// --- end issue #131 additions ---

// --- issue #128: structured prohibited entries (reason/category) ---
export {
  type ProhibitedEntry,
  type ProhibitedConfigEntry,
  type CompilePatternOptions,
} from './core/config.js';
// --- end issue #128 additions ---
