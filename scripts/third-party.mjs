import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// npm runs lifecycle scripts from the package root. Keep the text local to the app.
const read = (path) => readFileSync(path, 'utf8').trim();
const { packages } = JSON.parse(read('package-lock.json'));
const sections = [read('LICENSE'), read('THIRD_PARTY_NOTICES.md')];
for (const [dir, info] of Object.entries(packages)) {
  if (!dir || info.dev || (info.optional && !existsSync(dir))) continue;
  const name = dir.split('node_modules/').pop();
  const files = readdirSync(dir)
    .filter(
      (file) => /^(licen[sc]e|copying|notice|ofl)([.\-_]|$)/i.test(file) && !file.endsWith('.spdx'),
    )
    .sort()
    .map((file) => join(dir, file));
  if (name === '@tauri-apps/plugin-http') {
    files.push(join(dir, 'LICENSE.spdx'), 'node_modules/@tauri-apps/api/LICENSE-MIT');
  }
  if (!files.length && name.startsWith('@mathjax/') && info.license === 'Apache-2.0')
    files.push('public/licenses/MathJax-Apache-2.0.txt');
  if (!files.length) throw new Error('Review missing distribution license for ' + name);
  sections.push(
    [name + ' ' + info.version + ' (' + info.license + ')', ...files.map(read)].join('\n\n'),
  );
}
writeFileSync(
  'public/licenses/third-party.txt',
  sections.join('\n\n' + '-'.repeat(64) + '\n\n') + '\n',
);
console.log('Frontend licenses collected for ' + (sections.length - 2) + ' packages.');
