// How the page's code hangs together (docs/code-layout.md): main.ts installs every feature once and
// nothing imports it back; each kind of thing you can click is defined in one place; and the code the
// page and the server share loads no three.js, no DOM and nothing of either side's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const src = path.join(import.meta.dirname, '../src');
const client = path.join(src, 'client');
const shared = path.join(src, 'shared');
const read = (file: string) => readFileSync(file, 'utf8');

/** Every .ts file under `dir`. */
const tsFiles = (dir: string) => (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).map((f) => path.join(dir, f));

/** The code without its comments or quoted strings, so naming something isn't taken for using it. */
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1').replace(/'(?:[^'\\\n]|\\.)*'/g, "''");

/**
 * The relative imports of a module, resolved to files (`./foo` is foo.ts, or foo/index.ts, and the
 * shared code's `./foo.js` is foo.ts), type-only ones included.
 */
function importsOf(file: string): string[] {
  const out: string[] = [];
  for (const m of read(file).matchAll(/^\s*(?:import|export)\s(?:type\s)?[^'"]*?from\s+'(\.[^']+)'|^\s*import\s+'(\.[^']+)'/gm)) {
    const spec = m[1] ?? m[2];
    // a stylesheet
    if (spec.endsWith('.css')) continue;
    const base = path.resolve(path.dirname(file), spec.replace(/\.js$/, ''));
    const found = [`${base}.ts`, path.join(base, 'index.ts'), base].find((f) => existsSync(f) && statSync(f).isFile());
    assert.ok(found, `${path.relative(src, file)} imports ${spec}, which is not there`);
    out.push(found);
  }
  return out;
}

test('main.ts installs every feature, each with one install line', () => {
  const main = read(path.join(client, 'main.ts'));
  const features = readdirSync(path.join(client, 'features')).filter((d) => statSync(path.join(client, 'features', d)).isDirectory());
  assert.ok(features.length >= 10, `found ${features.length} features`);
  for (const f of features) {
    const dir = path.join(client, 'features', f);
    assert.ok(existsSync(path.join(dir, 'index.ts')), `features/${f} has an index.ts`);
    const installs = readdirSync(dir)
      .filter((x) => x.endsWith('.ts'))
      .flatMap((x) => [...read(path.join(dir, x)).matchAll(/^export function (install\w+)\(/gm)].map((m) => m[1]));
    assert.ok(installs.length, `features/${f} has an install function`);
    for (const name of installs) assert.equal(main.split(`${name}(ctx`).length - 1, 1, `main.ts calls ${name} once`);
  }
});

test('no part of the game imports main.ts: it only puts them together', () => {
  for (const file of tsFiles(client)) {
    if (file === path.join(client, 'main.ts')) continue;
    for (const dep of importsOf(file)) assert.notEqual(dep, path.join(client, 'main.ts'), `${path.relative(src, file)} imports main.ts`);
  }
});

test('each kind of thing you can click is defined once', () => {
  const defined = new Map<string, string[]>();
  for (const file of tsFiles(client)) {
    for (const m of read(file).matchAll(/interactions\.define(?:<[^>]*>)?\(\s*'([^']+)'/g)) {
      defined.set(m[1], [...(defined.get(m[1]) ?? []), path.relative(client, file)]);
    }
  }
  assert.ok(defined.size >= 4, `found ${defined.size} kinds`);
  for (const [kind, where] of defined) assert.equal(where.length, 1, `'${kind}' is defined in ${where.join(', ')}`);
});

test('the shared code loads no three.js, no DOM, and nothing of the page or the server', () => {
  const files = tsFiles(shared);
  assert.ok(files.length >= 8, `found ${files.length} shared files`);
  for (const file of files) {
    const rel = path.relative(src, file);
    const text = read(file);
    assert.doesNotMatch(text, /from 'three(?:\/[^']*)?'/, `${rel} imports three.js`);
    for (const dep of importsOf(file)) assert.ok(dep.startsWith(shared + path.sep), `${rel} imports ${path.relative(src, dep)}, outside src/shared`);
    assert.doesNotMatch(code(text), /\b(document|window|localStorage|sessionStorage|navigator)\s*\.|\bnew\s+DOMParser\b|\bHTML\w*Element\b/, `${rel} uses the DOM`);
  }
});
