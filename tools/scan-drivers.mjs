#!/usr/bin/env node
// Scans a flight_kernel checkout for drivers and prints drivers.json to stdout.
//
// A driver is found two ways:
//  1. By name: hwm/hwm_<name>.h / .cpp, where <name> is a part's id or one of its
//     "kernel_names" in sensors.json (e.g. hwm_sx1276.* -> rfm95w). Nothing to add in
//     the kernel when a driver follows the usual naming.
//  2. By tag, for anything else: a comment naming the registry id(s) it implements:
//       // @axp-sensor ms5611
//       // @axp-sensor bmp390, bmp388
//
// Usage: node tools/scan-drivers.mjs <path-to-kernel-checkout> [registry.json]

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname, sep } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.argv[2];
const registryPath = process.argv[3] || 'sensors.json';
if (!root) {
  console.error('usage: scan-drivers.mjs <kernel-dir> [sensors.json]');
  process.exit(2);
}

const registry = JSON.parse(readFileSync(registryPath, 'utf8'));
const tag = registry.kernel?.tag || '@axp-sensor';
const knownIds = new Set(registry.parts.map(p => p.id));
const byKernelName = new Map();
for (const p of registry.parts) for (const n of [p.id, ...(p.kernel_names || [])]) byKernelName.set(n.toLowerCase(), p.id);
const HWM_FILE = /^hwm_([a-z0-9_]+)\.(?:h|hpp|c|cpp)$/i;
const unmatchedHwm = new Set();

const EXTS = new Set(['.c', '.cc', '.cpp', '.cxx', '.h', '.hh', '.hpp', '.hxx', '.ino', '.rs', '.py']);
const SKIP = new Set(['.git', '.pio', '.vscode', 'build', 'node_modules', '.kernel']);
const tagRe = new RegExp(tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[:\\s]+([A-Za-z0-9_\\-]+(?:\\s*,\\s*[A-Za-z0-9_\\-]+)*)');

const drivers = {};
const unknown = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) { walk(full); continue; }
    if (!EXTS.has(extname(name).toLowerCase()) || st.size > 2_000_000) continue;
    const path = relative(root, full).split(sep).join('/');
    const nameMatch = name.match(HWM_FILE);
    if (nameMatch) {
      const id = byKernelName.get(nameMatch[1].toLowerCase());
      if (id) (drivers[id] ||= []).push({ path, line: 1 });
      else unmatchedHwm.add(nameMatch[1]);
    }
    const lines = readFileSync(full, 'utf8').split(/\r?\n/);
    lines.forEach((text, i) => {
      const m = text.match(tagRe);
      if (!m) return;
      for (const id of m[1].split(',').map(s => s.trim().toLowerCase()).filter(Boolean)) {
        if (!knownIds.has(id)) unknown.push(`${path}:${i + 1} -> "${id}"`);
        (drivers[id] ||= []).push({ path, line: i + 1 });
      }
    });
  }
}
walk(root);

let commit = null;
try { commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { /* not a git checkout */ }

// drop duplicates (a file both named and tagged), then put headers before sources
for (const id of Object.keys(drivers)) {
  const seen = new Set();
  drivers[id] = drivers[id].filter(d => !seen.has(d.path) && seen.add(d.path))
    .sort((a, b) => a.path.replace(/\.h(pp)?$/, '.0').localeCompare(b.path.replace(/\.h(pp)?$/, '.0')));
}
const FRAMEWORK = new Set(['i2c', 'spi', 'serial', 'sensor', 'radio', 'ubx']);
const extra = [...unmatchedHwm].filter(n => !FRAMEWORK.has(n.toLowerCase()));
if (extra.length) console.error(`note: hwm drivers with no registry part (add one, or a kernel_names alias): ${extra.join(', ')}`);
if (unknown.length) console.error(`warning: tags with ids not in ${registryPath}:\n  ` + unknown.join('\n  '));
console.error(`found drivers for ${Object.keys(drivers).length} part(s)`);

process.stdout.write(JSON.stringify({
  repo: registry.kernel?.repo,
  commit,
  generated_at: new Date().toISOString(),
  drivers
}, null, 2) + '\n');
