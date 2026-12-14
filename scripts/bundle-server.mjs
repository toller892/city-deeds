// Produce a self-contained Node runtime so the production build needs no npm network access.
import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';

const result = await build({
  entryPoints: ['server/http.js'],
  outfile: 'server/monsoon.cjs',
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  legalComments: 'inline',
  metafile: true,
  write: false,
});
for (const { imports } of Object.values(result.metafile.outputs)) {
  for (const { path, external } of imports) {
    if (external && !isBuiltin(path)) throw Error('Unexpected runtime dependency: ' + path);
  }
}
const packages = new Set();
for (const source of Object.keys(result.metafile.inputs)) {
  const dir = source.match(/^(?:node_modules\/(?:@[^/]+\/)?[^/]+\/)+/);
  if (dir) packages.add(dir[0]);
}
const notices = [readFileSync('LICENSE', 'utf8')];
for (const dir of [...packages].sort()) {
  const license = readdirSync(dir).find(name => /^licen[sc]e(\.txt|\.md)?$/i.test(name));
  if (!license) throw Error('Missing license in ' + dir);
  const { name, version } = JSON.parse(readFileSync(dir + 'package.json', 'utf8'));
  notices.push(name + ' ' + version + '\n' + readFileSync(dir + license, 'utf8'));
}
const output = result.outputFiles[0];
writeFileSync(output.path, output.contents);
writeFileSync('server/NOTICE.txt', notices.map(text => text.trimEnd()).join('\n\n') + '\n');
