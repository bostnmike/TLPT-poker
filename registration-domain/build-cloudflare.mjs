// Build the same approved registration form without a GitHub publisher dependency.
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {build} from './build.mjs';

const output = process.argv[2];
if (!output) throw Error('Pass an empty output directory');
const revision = execFileSync('git', ['rev-parse', 'HEAD'], {encoding:'utf8'}).trim();
await build(resolve(output));
const notFound = (await readFile(new URL('../404.html', import.meta.url), 'utf8'))
  .replace('<head>', '<head>\n  <base href="https://tlpt.org/" />');
await writeFile(resolve(output, '404.html'), notFound);
await writeFile(resolve(output, 'source-revision.txt'), `${revision}\n`);
console.log(`Built static Cloudflare registration release from ${revision}`);
