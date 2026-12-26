#!/usr/bin/env node
// Prepare local GitHub Release assets for the current package version.
// Outputs to dist/release-v<version>/ (git-ignored): repo archive, pinned upstream
// corresponding source archive, release notes, and SHA256SUMS.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, readPackageInfo } from '../lib/util.mjs';

const UPSTREAM = {
  name: 'pudding-bgi',
  version: '0.1.6',
  commit: '80ec2dc55f73d5c22ee7fde42cf9eef575075b79',
  sourceUrl: 'https://codeload.github.com/Pudding-Player/Pudding-BGI-Bridge/zip/80ec2dc55f73d5c22ee7fde42cf9eef575075b79',
  sourceSha256: '761ae92b78c7810e006e41e3a25f7bf4661cc8f60d6b053bd363822e0c803f57',
  sourceSize: 2563954,
};

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function run(command, args, label) {
  const res = spawnSync(command, args, { cwd: ROOT, encoding: 'utf8' });
  if (res.error) throw new Error(`${label} 启动失败: ${res.error.message}`);
  if (res.status !== 0) {
    const detail = (res.stderr || res.stdout || '').trim().slice(0, 500);
    throw new Error(`${label} 失败（exit=${res.status}）: ${detail}`);
  }
  return res.stdout || '';
}

function git(args, label) {
  return run('git', args, label).trim();
}

async function download(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(120000),
    headers: { 'User-Agent': 'pudding-bgi-local-mcp-release' },
  });
  if (!res.ok) throw new Error(`下载失败 HTTP ${res.status}: ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

function extractReleaseNotes(version) {
  const lines = fs.readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8').split(/\r?\n/);
  const header = `## [${version}]`;
  const start = lines.findIndex((line) => line.startsWith(header));
  if (start < 0) throw new Error(`CHANGELOG.md 中找不到版本条目: ${header}`);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^## \[/.test(lines[i])) {
      end = i;
      break;
    }
  }
  const body = lines.slice(start + 1, end).join('\n').trim();
  if (!body) throw new Error(`CHANGELOG.md 的 ${header} 条目为空`);
  return `# v${version}\n\n${body}\n`;
}

async function main() {
  const pkg = readPackageInfo();
  const tag = `v${pkg.version}`;

  // Upstream copy must still match upstream.lock.json.
  const verify = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'verify-upstream.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (verify.status !== 0) throw new Error('backend 与 upstream.lock.json 不一致，中止生成 Release 附件');

  const status = git(['status', '--porcelain'], '检查工作区');
  if (status) throw new Error('工作区存在未提交改动，请先提交后再生成 Release 附件');

  const head = git(['rev-parse', 'HEAD'], '读取 HEAD');
  const tagCommit = git(['rev-parse', '-q', '--verify', `refs/tags/${tag}^{commit}`], '读取标签');
  if (!tagCommit) throw new Error(`找不到标签 ${tag}`);
  if (tagCommit !== head) throw new Error(`标签 ${tag} 未指向当前 HEAD，请先打标签`);

  const backendVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'backend', 'version.json'), 'utf8')).version;
  if (backendVersion !== UPSTREAM.version) {
    throw new Error(`backend/version.json 版本 ${backendVersion} 与脚本锁定的上游 ${UPSTREAM.version} 不一致`);
  }

  const outDir = path.join(ROOT, 'dist', `release-${tag}`);
  fs.mkdirSync(outDir, { recursive: true });

  const repoZipName = `${pkg.name}-${pkg.version}.zip`;
  const repoZip = path.join(outDir, repoZipName);
  run('git', ['archive', '--format=zip', `--prefix=${pkg.name}-${pkg.version}/`, '-o', repoZip, tag], '生成仓库源码包');

  const upstreamZipName = `${UPSTREAM.name}-${UPSTREAM.version}-source.zip`;
  const upstreamZip = path.join(outDir, upstreamZipName);
  let upstreamBuf = null;
  if (fs.existsSync(upstreamZip)) {
    const existing = fs.readFileSync(upstreamZip);
    if (existing.length === UPSTREAM.sourceSize && sha256(existing) === UPSTREAM.sourceSha256) {
      upstreamBuf = existing;
      process.stdout.write(`[release] 复用已存在的上游源码包 ${upstreamZipName}\n`);
    }
  }
  if (!upstreamBuf) {
    process.stdout.write(`[release] 下载上游 ${UPSTREAM.name}@${UPSTREAM.version} 对应源码（commit ${UPSTREAM.commit.slice(0, 7)}）...\n`);
    upstreamBuf = await download(UPSTREAM.sourceUrl);
    const digest = sha256(upstreamBuf);
    if (upstreamBuf.length !== UPSTREAM.sourceSize || digest !== UPSTREAM.sourceSha256) {
      throw new Error(
        `上游源码包校验不一致：size=${upstreamBuf.length}（期望 ${UPSTREAM.sourceSize}），`
        + `sha256=${digest}（期望 ${UPSTREAM.sourceSha256}）`,
      );
    }
    fs.writeFileSync(upstreamZip, upstreamBuf);
  }

  const notesName = `release-notes-${tag}.md`;
  const notes = extractReleaseNotes(pkg.version);
  fs.writeFileSync(path.join(outDir, notesName), notes, 'utf8');

  const assetNames = [repoZipName, upstreamZipName, notesName];
  const lines = assetNames.map((name) => {
    const buffer = fs.readFileSync(path.join(outDir, name));
    return `${sha256(buffer)}  ${name}`;
  });
  fs.writeFileSync(path.join(outDir, 'SHA256SUMS'), `${lines.join('\n')}\n`, 'utf8');

  process.stdout.write(`\n[release] 已生成 ${outDir}\n`);
  for (const line of lines) process.stdout.write(`  ${line}\n`);
  process.stdout.write('  请上传到 GitHub Release 的附件中（release-notes 可粘贴到 Release 说明）；SHA256SUMS 一并上传。\n');
}

main().catch((err) => {
  process.stderr.write(`[release] 失败: ${err.message}\n`);
  process.exit(1);
});
