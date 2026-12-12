// Bundles each Scaleway function (functions/<name>/handler.ts + lib/server and
// its dependencies) into a single ES module, functions/dist/<name>/handler.js:
// the public order API (api) and the back-office API (admin).
// Terraform zips and deploys them (archive_file in infra/terraform/).
// Run with: npm run build:functions

import { build } from 'esbuild'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const FUNCTIONS = ['api', 'admin']

rmSync(path.resolve('functions/dist'), { recursive: true, force: true })
mkdirSync(path.resolve('functions/dist'), { recursive: true })
// Stands in for the runtime's own package.json, so the bundles load here the way
// Scaleway loads them. It sits outside the function folders, so it is not deployed.
writeFileSync(path.resolve('functions/dist/package.json'), '{"type":"module"}\n')

for (const name of FUNCTIONS) {
  const outfile = path.resolve('functions/dist', name, 'handler.js')
  await build({
    entryPoints: [`functions/${name}/handler.ts`],
    outfile,
    bundle: true,
    platform: 'node',
    target: 'node24',
    // Scaleway's Node runtime loads handler.js as an ES module.
    format: 'esm',
    // Bundled CommonJS dependencies still call require().
    banner: {
      js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
    },
    // pg's optional native binding is never used.
    external: ['pg-native'],
    logLevel: 'info',
  })

  // A broken bundle fails here rather than once deployed.
  const { handle } = await import(pathToFileURL(outfile).href)
  if (typeof handle !== 'function') throw new Error(`functions/dist/${name}/handler.js does not export handle`)
  console.log(`Wrote functions/dist/${name}/handler.js`)
}
