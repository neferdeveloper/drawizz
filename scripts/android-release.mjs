import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const DOMAINS = ['root', 'file', 'database', 'sharedpref', 'external'];
const EXCLUDES = DOMAINS.map((domain) => `<exclude domain="${domain}" path="." />`).join('');

/**
 * Boards stay on the device: Android's automatic cloud backup would otherwise copy the web
 * view storage to the user's Google account. The Android project is generated and not in the
 * repository, so the rules are applied before every build. A transfer the user starts from
 * one device to another still works.
 */
export function applyBackupRules(cwd) {
  const main = join(cwd, 'src-tauri', 'gen', 'android', 'app', 'src', 'main');
  const xml = join(main, 'res', 'xml');
  mkdirSync(xml, { recursive: true });
  const head = '<?xml version="1.0" encoding="utf-8"?>\n';
  writeFileSync(
    join(xml, 'backup_rules.xml'),
    `${head}<full-backup-content>${EXCLUDES}</full-backup-content>\n`,
  );
  writeFileSync(
    join(xml, 'data_extraction_rules.xml'),
    `${head}<data-extraction-rules><cloud-backup>${EXCLUDES}</cloud-backup></data-extraction-rules>\n`,
  );
  const file = join(main, 'AndroidManifest.xml');
  const manifest = readFileSync(file, 'utf8');
  if (manifest.includes('@xml/data_extraction_rules')) return;
  const next = manifest.replace(
    '<application',
    '<application\n        android:fullBackupContent="@xml/backup_rules"\n        android:dataExtractionRules="@xml/data_extraction_rules"',
  );
  if (next === manifest) throw new Error('AndroidManifest.xml has no <application> tag');
  writeFileSync(file, next);
}

// Gradle normally asks Tauri to link the Rust output. Some Windows accounts
// cannot create file symlinks. In that case package the same compiled files.
export function packageNativeLibraries(options) {
  const tauriDir = join(options.cwd, 'src-tauri');
  const android = join(tauriDir, 'gen', 'android');
  const assets = join(android, 'app', 'src', 'main', 'assets');
  const config = JSON.parse(readFileSync(join(tauriDir, 'tauri.conf.json'), 'utf8'));
  mkdirSync(assets, { recursive: true });
  writeFileSync(join(assets, 'tauri.conf.json'), JSON.stringify({ plugins: {}, ...config }));
  const targets = [
    ['aarch64-linux-android', 'arm64-v8a'],
    ['x86_64-linux-android', 'x86_64'],
  ];
  for (const [target, abi] of targets) {
    const name = 'libdrawizz_lib.so';
    const folder = join(android, 'app', 'src', 'main', 'jniLibs', abi);
    const dest = join(folder, name);
    mkdirSync(folder, { recursive: true });
    if (lstatSync(dest, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error('Refusing to write through a symlink: ' + dest);
    }
    copyFileSync(join(tauriDir, 'target', target, 'release', name), dest);
  }
  execFileSync(
    '.\\gradlew.bat',
    [
      ':app:assembleUniversalRelease',
      '-x',
      ':app:rustBuildUniversalRelease',
      '-PabiList=arm64-v8a,x86_64',
      '--max-workers=4',
      '--no-configuration-cache',
      '--console=plain',
    ],
    { ...options, cwd: android, shell: true },
  );
}

export function buildAndroid(options) {
  applyBackupRules(options.cwd);
  const cli = join(options.cwd, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
  const build = (targets) => {
    const result = spawnSync(
      process.execPath,
      [cli, 'android', 'build', '--apk', ...targets.flatMap((target) => ['--target', target])],
      {
        ...options,
        encoding: 'utf8',
        stdio: ['inherit', 'inherit', 'pipe'],
        maxBuffer: 16 * 1024 * 1024,
      },
    );
    if (result.error) throw result.error;
    if (result.status === 0) return null;
    const match = result.stderr.match(
      /Failed to create a symbolic link from [^\r\n]*?(aarch64|x86_64)-linux-android[^\r\n]*?libdrawizz_lib\.so/,
    );
    if (!match || !result.stderr.includes('Creation symbolic link is not allowed')) {
      throw new Error(result.stderr);
    }
    return match[1];
  };
  const failedTarget = build(['aarch64', 'x86_64']);
  if (!failedTarget) return;
  console.log('Using local Android library copies on this Windows account.');
  if (failedTarget === 'aarch64') {
    const second = build(['x86_64']);
    if (second !== 'x86_64') throw new Error('Unexpected x86_64 build result');
  }
  packageNativeLibraries(options);
}
