#!/usr/bin/env node
/**
 * Checks every enabled locale against English (the source of truth):
 *   - no missing keys and no extra keys,
 *   - no empty values,
 *   - the same {{placeholders}} and <tags> as English,
 *   - plural keys: every plural form the language needs (Intl.PluralRules),
 *     and no forms it does not use.
 * Also checks that every locale is listed in meta.json.
 *
 * Usage: npm run i18n:check   (exits 1 on any problem)
 */
const fs = require('fs');
const path = require('path');

const LOCALES_DIR = path.join(__dirname, '..', 'src', 'i18n', 'locales');
const LANGUAGES_FILE = path.join(__dirname, '..', 'src', 'i18n', 'languages.ts');
const META_FILE = path.join(__dirname, '..', 'src', 'i18n', 'meta.json');
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function enabledLanguages() {
  const source = fs.readFileSync(LANGUAGES_FILE, 'utf8');
  const codes = [];
  for (const match of source.matchAll(/code: '([\w-]+)'[^\n]*?locale: '([\w-]+)'[^\n]*?enabled: (true|false)/g)) {
    if (match[3] === 'true') codes.push({ code: match[1], locale: match[2] });
  }
  return codes;
}

function flatten(object, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(object)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object') flatten(value, full, out);
    else out[full] = value;
  }
  return out;
}

function tokens(text) {
  const placeholders = (String(text).match(/\{\{\s*[\w.]+\s*\}\}/g) ?? []).map((item) => item.replace(/\s/g, ''));
  const tags = String(text).match(/<\/?\w+\s*\/?>/g) ?? [];
  return [...placeholders, ...tags].sort().join(' ');
}

/** Groups plural keys under their base: "a.b_one" -> "a.b". */
function splitPlurals(flat) {
  const plain = {};
  const plural = {};
  for (const [key, value] of Object.entries(flat)) {
    const match = PLURAL_SUFFIX.exec(key);
    if (match) {
      const base = key.slice(0, -match[0].length);
      (plural[base] ??= {})[match[1]] = value;
    } else {
      plain[key] = value;
    }
  }
  return { plain, plural };
}

function checkLocale(english, translated, locale) {
  const problems = [];
  const en = splitPlurals(flatten(english));
  const other = splitPlurals(flatten(translated));
  const needed = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;

  for (const [key, value] of Object.entries(en.plain)) {
    if (!(key in other.plain)) problems.push(`missing key ${key}`);
    else if (typeof other.plain[key] !== 'string' || other.plain[key].trim() === '') problems.push(`empty value ${key}`);
    else if (tokens(other.plain[key]) !== tokens(value)) {
      problems.push(`placeholders differ in ${key}: "${tokens(value)}" vs "${tokens(other.plain[key])}"`);
    }
  }
  for (const key of Object.keys(other.plain)) {
    if (!(key in en.plain)) problems.push(`extra key ${key}`);
  }

  for (const [base, forms] of Object.entries(en.plural)) {
    const translatedForms = other.plural[base];
    if (!translatedForms) {
      problems.push(`missing plural key ${base}`);
      continue;
    }
    const expectedTokens = tokens(forms.other);
    for (const category of needed) {
      const value = translatedForms[category];
      if (value === undefined) problems.push(`missing plural form ${base}_${category}`);
      else if (String(value).trim() === '') problems.push(`empty value ${base}_${category}`);
      else if (tokens(value) !== expectedTokens) {
        problems.push(`placeholders differ in ${base}_${category}: "${expectedTokens}" vs "${tokens(value)}"`);
      }
    }
    for (const category of Object.keys(translatedForms)) {
      if (!needed.includes(category)) problems.push(`extra plural form ${base}_${category} (not used in ${locale})`);
    }
  }
  for (const base of Object.keys(other.plural)) {
    if (!(base in en.plural)) problems.push(`extra plural key ${base}`);
  }
  return problems;
}

function runCheck() {
  const english = JSON.parse(fs.readFileSync(path.join(LOCALES_DIR, 'en.json'), 'utf8'));
  const meta = JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
  const report = {};
  for (const { code, locale } of enabledLanguages()) {
    const file = path.join(LOCALES_DIR, `${code}.json`);
    const problems = [];
    if (!fs.existsSync(file)) {
      problems.push('locale file missing');
    } else {
      const translated = JSON.parse(fs.readFileSync(file, 'utf8'));
      problems.push(...(code === 'en' ? checkLocale(english, english, locale) : checkLocale(english, translated, locale)));
    }
    if (!meta[code]) problems.push('not listed in meta.json');
    report[code] = problems;
  }
  return report;
}

module.exports = { checkLocale, runCheck, tokens };

if (require.main === module) {
  const report = runCheck();
  let total = 0;
  for (const [code, problems] of Object.entries(report)) {
    total += problems.length;
    console.log(`${code}: ${problems.length === 0 ? 'ok' : `${problems.length} problem(s)`}`);
    for (const problem of problems.slice(0, 40)) console.log(`  - ${problem}`);
    if (problems.length > 40) console.log(`  ... and ${problems.length - 40} more`);
  }
  if (total > 0) {
    console.error(`i18n:check failed with ${total} problem(s)`);
    process.exit(1);
  }
  console.log('i18n:check passed');
}
