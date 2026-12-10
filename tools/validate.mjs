#!/usr/bin/env node
// Checks sensors.json for mistakes before it reaches the site.
// Usage: node tools/validate.mjs [sensors.json]

import { readFileSync, existsSync } from 'node:fs';

const file = process.argv[2] || 'sensors.json';
const errors = [];
const warn = [];
let reg;
try { reg = JSON.parse(readFileSync(file, 'utf8')); }
catch (e) { console.error(`${file}: invalid JSON: ${e.message}`); process.exit(1); }

const cats = new Set((reg.categories || []).map(c => c.id));
const specKeys = new Set(Object.keys(reg.spec_labels || {}));
const ids = new Set();
const isUrl = u => typeof u === 'string' && /^https?:\/\/\S+$/.test(u);

for (const [mid, m] of Object.entries(reg.missions || {})) {
  for (const r of m.requirements || []) {
    if (r.category !== '*' && !cats.has(r.category)) errors.push(`mission ${mid}: unknown category "${r.category}"`);
    if (!specKeys.has(r.spec)) errors.push(`mission ${mid}: spec "${r.spec}" has no entry in spec_labels`);
    if (!['<=', '>=', '<', '>', '=='].includes(r.op)) errors.push(`mission ${mid}: bad op "${r.op}"`);
  }
}

for (const p of reg.parts || []) {
  const at = `part ${p.id || '(no id)'}`;
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(p.id || '')) errors.push(`${at}: id must be lowercase letters, digits, - or _`);
  if (ids.has(p.id)) errors.push(`${at}: duplicate id`);
  ids.add(p.id);
  for (const k of ['name', 'category', 'manufacturer', 'summary', 'datasheet']) if (!p[k]) errors.push(`${at}: missing ${k}`);
  if (p.category && !cats.has(p.category)) errors.push(`${at}: unknown category "${p.category}"`);
  if (p.datasheet && !isUrl(p.datasheet)) errors.push(`${at}: datasheet is not an http(s) URL`);
  for (const b of p.breakouts || []) if (!isUrl(b.url)) errors.push(`${at}: breakout "${b.name}" URL is not http(s)`);
  for (const k of Object.keys(p.specs || {})) {
    if (!specKeys.has(k)) errors.push(`${at}: spec "${k}" has no entry in spec_labels`);
    if (typeof p.specs[k] !== 'number') errors.push(`${at}: spec "${k}" must be a number`);
  }
  if (p.image && !/^https?:/.test(p.image) && !existsSync(p.image)) errors.push(`${at}: image "${p.image}" not found`);
  const sentences = (p.summary || '').split(/(?<=[.!?])\s+(?=[A-Z])/).filter(Boolean).length;
  if (sentences !== 2) warn.push(`${at}: summary has ${sentences} sentence(s), aim for 2`);
  if (p.kernel_names && !(Array.isArray(p.kernel_names) && p.kernel_names.every(n => /^[a-z0-9_]+$/i.test(n)))) errors.push(`${at}: kernel_names must be a list of hwm_<name> stems`);
  for (const r of p.replaced_by || []) if (!(reg.parts || []).some(q => q.id === r.id)) errors.push(`${at}: replaced_by "${r.id}" is not a part id`);
  if (!['active', 'eol', undefined].includes(p.status)) errors.push(`${at}: status must be active or eol (eol also covers not-recommended-for-new-designs)`);
}

warn.forEach(w => console.warn('warning: ' + w));
if (errors.length) { errors.forEach(e => console.error('error: ' + e)); process.exit(1); }
console.log(`${file}: ${reg.parts.length} parts, ${cats.size} categories OK`);
