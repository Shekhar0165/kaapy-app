#!/usr/bin/env node
/**
 * Writes the static files behind Settings > About:
 *   src/config/appInfo.json   version name and build number (from android/app/build.gradle)
 *   src/config/licenses.json  every package shipped in the app (production
 *                             dependencies and what they pull in) with its license
 *
 * Run after changing dependencies or the app version: npm run about:generate
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const pkg = require(path.join(root, 'package.json'));

function readGradleVersion() {
  const gradle = fs.readFileSync(path.join(root, 'android', 'app', 'build.gradle'), 'utf8');
  const version = /versionName\s+"([^"]+)"/.exec(gradle)?.[1] ?? pkg.version;
  const build = /versionCode\s+(\d+)/.exec(gradle)?.[1] ?? '1';
  return { build, version };
}

function findPackageDir(name, fromDir) {
  let dir = fromDir;
  for (;;) {
    const candidate = path.join(dir, 'node_modules', name, 'package.json');
    if (fs.existsSync(candidate)) return path.dirname(candidate);
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function licenseOf(meta) {
  if (typeof meta.license === 'string') return meta.license;
  if (meta.license && typeof meta.license.type === 'string') return meta.license.type;
  if (Array.isArray(meta.licenses)) return meta.licenses.map((item) => item.type ?? item).join(' OR ');
  return 'UNKNOWN';
}

const seen = new Map();
function walk(name, fromDir) {
  const dir = findPackageDir(name, fromDir);
  if (!dir) return;
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  const key = `${meta.name}@${meta.version}`;
  if (seen.has(key)) return;
  seen.set(key, { license: licenseOf(meta), name: meta.name, version: meta.version });
  for (const dependency of Object.keys(meta.dependencies ?? {})) walk(dependency, dir);
}

for (const dependency of Object.keys(pkg.dependencies ?? {})) walk(dependency, root);

const licenses = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
const configDir = path.join(root, 'src', 'config');
fs.mkdirSync(configDir, { recursive: true });
fs.writeFileSync(path.join(configDir, 'appInfo.json'), `${JSON.stringify(readGradleVersion(), null, 2)}\n`);
fs.writeFileSync(path.join(configDir, 'licenses.json'), `${JSON.stringify(licenses, null, 2)}\n`);
console.log(`about: ${licenses.length} packages, version ${readGradleVersion().version} (${readGradleVersion().build})`);
