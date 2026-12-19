// Local `pnpm preview` configuration for zfb 10's packaged Cloudflare preview
// (`zfb-adapter-cloudflare package --mode preview` + `zfb preview`).
//
// zfb 10 serves the adapter's generated dist/_worker.js through Workerd and
// requires this file; it no longer hands off to `wrangler dev`. Production and
// PR-preview deploys still run Wrangler against wrangler.toml — keep the
// compatibility settings and asset handling here in step with that file.
import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './dist/_worker.js' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'zudo-design-token-lint-local-preview',
    entrypoint,
    compatibilityDate: '2024-12-01',
    compatibilityFlags: ['nodejs_compat'],
    assets: { notFoundHandling: '404-page', runWorkerFirst: false },
    env: {
      ASSETS: bindings.assets(),
    },
  },
});
