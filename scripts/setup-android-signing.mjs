import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const root = process.cwd();
const androidDir = path.join(root, 'src-tauri', 'gen', 'android');
// Keystore file name and alias follow the product name; keep them stable so an installed
// APK can be upgraded in place.
const keystorePath = path.join(androidDir, 'drawizz-release.keystore');
const propertiesPath = path.join(androidDir, 'keystore.properties');
const gradlePath = path.join(androidDir, 'app', 'build.gradle.kts');

if (!existsSync(androidDir)) {
  console.error('Android project missing. Run "npm run android:init" first.');
  process.exit(1);
}

const javaHome =
  process.env.JAVA_HOME ?? 'C:\\Program Files\\Microsoft\\jdk-17.0.20.101-hotspot';
const keytool = path.join(javaHome, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool');

if (!existsSync(propertiesPath)) {
  if (!existsSync(keystorePath)) {
    const password = randomBytes(18).toString('base64url').slice(0, 24);
    execFileSync(
      keytool,
      [
        '-genkeypair',
        '-keystore',
        keystorePath,
        '-alias',
        'drawizz',
        '-keyalg',
        'RSA',
        '-keysize',
        '2048',
        '-validity',
        '10000',
        '-storepass',
        password,
        '-keypass',
        password,
        '-dname',
        'CN=Drawizz, OU=Personal, O=Drawizz, C=TR',
      ],
      { stdio: 'inherit' },
    );
    const properties = [
      'storeFile=drawizz-release.keystore',
      `storePassword=${password}`,
      'keyAlias=drawizz',
      `keyPassword=${password}`,
      '',
    ].join('\n');
    writeFileSync(propertiesPath, properties, 'utf8');
    console.log('Created a local release keystore. Keep keystore.properties private.');
  }
}

let gradle = readFileSync(gradlePath, 'utf8');
let changed = false;

if (!gradle.includes('val keystoreProperties')) {
  gradle = gradle.replace(
    /(val tauriProperties = Properties\(\)\.apply \{[\s\S]*?\n\})/,
    `$1\n\nval keystoreProperties = Properties().apply {\n    val propFile = file("../keystore.properties")\n    if (propFile.exists()) {\n        propFile.inputStream().use { load(it) }\n    }\n}`,
  );
  changed = true;
}

if (!gradle.includes('signingConfigs {')) {
  gradle = gradle.replace(
    '    buildTypes {',
    `    signingConfigs {\n        if (keystoreProperties.getProperty("storeFile") != null) {\n            create("release") {\n                storeFile = file("../" + keystoreProperties.getProperty("storeFile"))\n                storePassword = keystoreProperties.getProperty("storePassword")\n                keyAlias = keystoreProperties.getProperty("keyAlias")\n                keyPassword = keystoreProperties.getProperty("keyPassword")\n            }\n        }\n    }\n    buildTypes {`,
  );
  changed = true;
}

if (!gradle.includes('signingConfig = signingConfigs.getByName("release")')) {
  gradle = gradle.replace(
    /getByName\("release"\) \{\n/,
    'getByName("release") {\n            if (keystoreProperties.getProperty("storeFile") != null) {\n                signingConfig = signingConfigs.getByName("release")\n            }\n',
  );
  changed = true;
}

if (gradle.includes('manifestPlaceholders["usesCleartextTraffic"] = "false"')) {
  gradle = gradle.replace(
    'manifestPlaceholders["usesCleartextTraffic"] = "false"',
    '// LAN sync talks plain HTTP to a peer on the same Wi-Fi; the app never calls the internet.\n        manifestPlaceholders["usesCleartextTraffic"] = "true"',
  );
  changed = true;
}

const stringsPath = path.join(androidDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
if (existsSync(stringsPath)) {
  const strings = readFileSync(stringsPath, 'utf8');
  const renamed = strings
    .replace(/(<string name="app_name">)"[^"]*"(<\/string>)/, '$1"Drawizz"$2')
    .replace(/(<string name="main_activity_title">)"[^"]*"(<\/string>)/, '$1"Drawizz"$2');
  if (renamed !== strings) {
    writeFileSync(stringsPath, renamed, 'utf8');
    console.log('Set the Android launcher label to Drawizz.');
  }
}

if (changed) {
  writeFileSync(gradlePath, gradle, 'utf8');
  console.log('Patched app/build.gradle.kts with the release signing config.');
} else {
  console.log('Signing config already present.');
}
