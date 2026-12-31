// No bundler or network connection is needed. The HTML also works on file://.
import { stripTypeScriptTypes } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const url = name => new URL('../' + name, import.meta.url);
const read = name => readFile(url(name), 'utf8');
const [source, page, style, ui, license] = await Promise.all([
  'src/cover-teaser.ts', 'demo/page.html', 'demo/style.css', 'demo/main.js', 'LICENSE'
].map(read));
const core = '/*!\n' + license.trim() + '\n*/\n' + stripTypeScriptTypes(source, {mode: 'strip'})
  .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n');
const code = core.replace(/^export /gm, '');
if (/<\/script/i.test(code + ui)) throw Error('Refusing to inline a script terminator.');
const html = page.replace('/* STYLE */', () => style)
  .replace('/* RENDERER */', () => code).replace('/* UI */', () => ui);
await mkdir(url('dist/'), {recursive:true});
await writeFile(url('dist/cover-teaser.mjs'), core);
await writeFile(url('CoverTeaser.html'), html);
console.log('Built CoverTeaser.html and dist/cover-teaser.mjs');
