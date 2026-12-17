#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAndroid } from './android-release.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const collectOnly = args.includes('--collect');
const env = { ...process.env };
env.ANDROID_HOME ||= env.ANDROID_SDK_ROOT || join(env.LOCALAPPDATA, 'Android', 'Sdk');
env.NDK_HOME ||= join(env.ANDROID_HOME, 'ndk', '28.2.13676358');
const jbr = join(env.ProgramFiles, 'Android', 'Android Studio', 'jbr');
if (existsSync(join(jbr, 'bin', 'java.exe'))) env.JAVA_HOME = jbr;
const java = env.JAVA_HOME ? join(env.JAVA_HOME, 'bin', 'java.exe') : 'java';
const buildTools = join(env.ANDROID_HOME, 'build-tools', '36.1.0');
const signer = join(buildTools, 'lib', 'apksigner.jar');
const aapt = join(buildTools, 'aapt.exe');
const android = join(root, 'src-tauri', 'gen', 'android');
const options = { cwd: root, env, stdio: 'inherit' };

function requireFile(path) {
  if (!existsSync(path) || !statSync(path).size) throw new Error('Missing release file: ' + path);
}

requireFile(signer);
requireFile(aapt);
if (!collectOnly) {
  requireFile(join(env.NDK_HOME, 'source.properties'));
  requireFile(join(android, 'keystore.properties'));
  if (!args.includes('--no-bump')) {
    const bump = args.find((arg) => !arg.startsWith('--')) ?? 'patch';
    execFileSync(process.execPath, [join(root, 'scripts', 'bump-version.mjs'), bump], options);
  }
}

const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const setupName = 'Drawizz_' + version + '_x64-setup.exe';
const setup = join(root, 'src-tauri', 'target', 'release', 'bundle', 'nsis', setupName);
const apk = join(
  android,
  'app',
  'build',
  'outputs',
  'apk',
  'universal',
  'release',
  'app-universal-release.apk',
);
const apkName = 'Drawizz-' + version + '-tablet-arm64.apk';

if (!collectOnly) {
  console.log('Building Windows and Android for Drawizz ' + version);
  // Keep the builds sequential because they both regenerate dist and the Tauri bindings.
  execFileSync(process.execPath, [process.env.npm_execpath, 'run', 'tauri:build'], options);
  buildAndroid(options);
}

requireFile(setup);
requireFile(apk);
const installerVersion = execFileSync(
  'powershell.exe',
  [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    '(Get-Item -LiteralPath $env:DRAWIZZ_INSTALLER).VersionInfo.ProductVersion',
  ],
  { encoding: 'utf8', env: { ...env, DRAWIZZ_INSTALLER: setup } },
).trim();
if (installerVersion !== version) throw new Error('Unexpected setup version: ' + installerVersion);

// Only the certificate used by the installed Drawizz app can sign an in-place update.
const expectedSigner = 'b516432e424053e92968626ea84d11eb58194b1bbc6891ae0ef942a4a03e2aee';
const verification = execFileSync(
  java,
  ['-jar', signer, 'verify', '--verbose', '--print-certs', apk],
  { encoding: 'utf8', env },
);
if (!verification.includes('Signer #1 certificate SHA-256 digest: ' + expectedSigner)) {
  throw new Error('APK signed with a different Drawizz certificate');
}
console.log('Setup version and Android signature verified.');
const info = execFileSync(aapt, ['dump', 'badging', apk], { encoding: 'utf8', env });
const pkg = info.split('\n').find((line) => line.startsWith('package:'));
const abis = info.split('\n').find((line) => line.startsWith('native-code:'));
if (!pkg?.includes("name='com.drawizz.tablet'") || !pkg.includes("versionName='" + version + "'")) {
  throw new Error('Unexpected APK package or version: ' + pkg);
}
if (!abis?.includes("'arm64-v8a'") || !abis.includes("'x86_64'")) {
  throw new Error('Expected an APK for ARM64 and x86_64. Found ' + abis);
}

const desktop = join(homedir(), 'Desktop');
const archive = join(root, 'android-release');
mkdirSync(archive, { recursive: true });
copyFileSync(apk, join(archive, apkName));
for (const [source, name] of [
  [setup, basename(setup)],
  [apk, apkName],
]) {
  const target = join(desktop, name);
  copyFileSync(source, target);
  console.log(target);
}
