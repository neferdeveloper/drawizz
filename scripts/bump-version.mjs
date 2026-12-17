#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const FILES = {
  packageJson: join(root, 'package.json'),
  packageLock: join(root, 'package-lock.json'),
  tauriConf: join(root, 'src-tauri', 'tauri.conf.json'),
  cargoToml: join(root, 'src-tauri', 'Cargo.toml'),
};

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function currentVersion() {
  const version = readJson(FILES.packageJson).version;
  if (!SEMVER.test(version)) throw new Error(`package.json version is not semver: ${version}`);
  return version;
}

function nextVersion(current, request) {
  const match = SEMVER.exec(current);
  if (!match) throw new Error(`not semver: ${current}`);
  let [major, minor, patch] = match.slice(1).map(Number);
  if (SEMVER.test(request)) return request;
  if (request === 'patch') patch += 1;
  else if (request === 'minor') {
    minor += 1;
    patch = 0;
  } else if (request === 'major') {
    major += 1;
    minor = 0;
    patch = 0;
  } else {
    throw new Error(`unknown version request: ${request}`);
  }
  return `${major}.${minor}.${patch}`;
}

function replaceOnce(path, pattern, replacement) {
  const text = readFileSync(path, 'utf8');
  const next = text.replace(pattern, replacement);
  if (next === text) throw new Error(`no version field matched in ${path}`);
  writeFileSync(path, next, 'utf8');
}

const request = process.argv[2] ?? 'patch';
const from = currentVersion();
const to = nextVersion(from, request);

replaceOnce(FILES.packageJson, /"version":\s*"[^"]+"/, `"version": "${to}"`);
const lock = readJson(FILES.packageLock);
lock.version = to;
lock.packages[''].version = to;
writeFileSync(FILES.packageLock, JSON.stringify(lock, null, 2) + '\n', 'utf8');
replaceOnce(FILES.tauriConf, /"version":\s*"[^"]+"/, `"version": "${to}"`);
replaceOnce(FILES.cargoToml, /(\[package\][\s\S]*?\nversion\s*=\s*)"[^"]+"/, `$1"${to}"`);

console.log(`Drawizz ${from} -> ${to}`);
console.log(
  'Updated package.json, package-lock.json, src-tauri/tauri.conf.json, src-tauri/Cargo.toml',
);
console.log(
  'The Android versionName/versionCode are derived from tauri.conf.json on the next build.',
);
