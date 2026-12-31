import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(__dirname, '..');
const androidDir = path.join(mobileDir, 'android');

if (!fs.existsSync(androidDir)) {
  console.error('Thư mục android/ chưa tồn tại. Hãy chạy "npx cap add android" trước.');
  process.exit(1);
}

// Auto-detect JDK 17 (preferred for Capacitor 6 / Gradle 8) if available
const candidateJdk17 = path.join(
  process.env.LOCALAPPDATA ?? '',
  'Programs',
  'Eclipse Adoptium',
  'jdk-17.0.15.6-hotspot',
);

const env = { ...process.env };
if (fs.existsSync(path.join(candidateJdk17, 'bin', 'java.exe'))) {
  env.JAVA_HOME = candidateJdk17;
  env.PATH = `${path.join(candidateJdk17, 'bin')}${path.delimiter}${env.PATH ?? ''}`;
}

const candidateSdk = path.join(process.env.LOCALAPPDATA ?? '', 'Android', 'Sdk');
if (!env.ANDROID_HOME && fs.existsSync(candidateSdk)) {
  env.ANDROID_HOME = candidateSdk;
  env.ANDROID_SDK_ROOT = candidateSdk;
}

const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
console.log(`Building Android Debug APK using JAVA_HOME=${env.JAVA_HOME ?? '(system)'}...`);

const result = spawnSync(gradlew, ['assembleDebug'], {
  cwd: androidDir,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const apkPath = path.join(
  androidDir,
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk',
);
if (fs.existsSync(apkPath)) {
  const sizeMb = (fs.statSync(apkPath).size / (1024 * 1024)).toFixed(2);
  console.log(`\nAPK built successfully: ${apkPath} (${sizeMb} MB)`);
}
