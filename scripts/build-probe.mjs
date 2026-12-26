#!/usr/bin/env node
// Builds the optional native ChildProbe used for fast read-only status/preflight queries.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ROOT } from '../lib/util.mjs';

const project = path.join(ROOT, 'native', 'ChildProbe', 'ChildProbe.csproj');
const outDir = path.join(ROOT, 'native', 'ChildProbe', 'publish');
const res = spawnSync('dotnet', ['publish', project, '-c', 'Release', '-o', outDir], {
  cwd: ROOT,
  stdio: 'inherit',
  windowsHide: true,
});
if (res.error || res.status !== 0) {
  console.error('ChildProbe build failed (requires .NET 8 SDK; PowerShell fallback is used when not built).');
  process.exit(res.status || 1);
}
console.log(`ChildProbe published to ${outDir}`);
