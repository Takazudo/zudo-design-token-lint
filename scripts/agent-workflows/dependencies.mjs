// Reuse the exact libraries already installed by this workspace's frozen lock.
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
function fromDoc(packageName, library) {
  const dir = realpathSync(new URL('../../doc/node_modules/' + packageName, import.meta.url));
  return createRequire(dir + '/package.json')(library);
}
export const yaml = fromDoc('@takazudo/zudo-doc', 'yaml');
export const semver = fromDoc('html-validate', 'semver');
