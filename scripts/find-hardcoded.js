#!/usr/bin/env node
// Lists likely user-facing strings that bypass t(): JSX text, and literal
// strings in text props, alerts and toasts. Used while converting; run with
// `node scripts/find-hardcoded.js`.
const fs = require('fs');
const path = require('path');

const PROPS = ['label', 'title', 'placeholder', 'accessibilityLabel', 'accessibilityHint', 'subtitle', 'message', 'hint', 'description', 'prompt', 'action', 'eyebrow'];
const ALLOWED = /^(Kaapy|K|SMS|SIM|OTP|UPI|PIN|\+91|₹|0|#|·|…)$/;
const files = [];
(function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full);
    else if (/\.tsx?$/.test(name)) files.push(full);
  }
})(path.join(__dirname, '..', 'src'));

let count = 0;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, index) => {
    const hits = [];
    for (const prop of PROPS) {
      const match = new RegExp(`\b${prop}=(?:"([^"]*[A-Za-z][^"]*)"|\{['\`]([^'\`]*[A-Za-z][^'\`]*)['\`]\})`).exec(line);
      if (match) hits.push(match[1] ?? match[2]);
    }
    const jsxText = />\s*([A-Za-z][^<>{}]*[A-Za-z.!?])\s*</.exec(line);
    if (jsxText && !/^\s*(\/\/|\*)/.test(line)) hits.push(jsxText[1]);
    const call = /(Alert\.alert|showToast)\(\s*['`"]([^'`"]+)['`"]/.exec(line);
    if (call) hits.push(call[2]);
    for (const hit of hits) {
      if (ALLOWED.test(hit.trim())) continue;
      count += 1;
      console.log(`${path.relative(process.cwd(), file)}:${index + 1}: ${hit.trim()}`);
    }
  });
}
console.log(`${count} possible hardcoded strings`);
process.exitCode = count > 0 ? 1 : 0;
