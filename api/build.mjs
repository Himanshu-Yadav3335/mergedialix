import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const apiDir = path.dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(path.join(apiDir, 'package.json'), 'utf8'));

// Runtime dependencies stay external: the host installs them into node_modules.
// @mergedialix/shared is NOT external. It ships as TypeScript source, so esbuild
// bundles it (and libphonenumber-js) into the output.
const external = Object.keys(pkg.dependencies ?? {}).filter(
  (name) => name !== '@mergedialix/shared',
);

rmSync(path.join(apiDir, 'dist'), { recursive: true, force: true });

await build({
  absWorkingDir: apiDir,
  entryPoints: {
    server: 'src/server.ts',
    'scripts/seed': 'src/scripts/seed.ts',
  },
  outdir: 'dist',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  external,
  logLevel: 'info',
});