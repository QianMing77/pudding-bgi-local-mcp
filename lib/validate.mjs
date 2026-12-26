/** Pure validation helpers (no I/O) so they can be unit-tested deterministically. */

const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001f]/;

export function isValidConfigName(name) {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 120) return false;
  if (trimmed === '.' || trimmed === '..') return false;
  if (trimmed.includes('..')) return false;
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('"')) return false;
  if (INVALID_FILENAME_CHARS.test(trimmed)) return false;
  return true;
}

export function assertConfigName(name) {
  if (!isValidConfigName(name)) {
    const err = new Error(`非法的一条龙配置名: ${JSON.stringify(name)}`);
    err.code = 'INVALID_CONFIG_NAME';
    throw err;
  }
  return name.trim();
}

/** BGI matches OneDragon config Name with StringComparison.Ordinal (case sensitive). */
export function exactConfigNameMatches(fileName, innerName) {
  return typeof fileName === 'string' && typeof innerName === 'string' && fileName === innerName;
}

export function normalizeGroups(value) {
  if (!Array.isArray(value)) {
    const err = new Error('groups 必须是字符串数组');
    err.code = 'INVALID_GROUPS';
    throw err;
  }
  const out = [];
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim()) {
      const err = new Error('groups 中存在空字符串或非字符串项');
      err.code = 'INVALID_GROUPS';
      throw err;
    }
    const g = item.trim();
    if (INVALID_FILENAME_CHARS.test(g) || g === '.' || g === '..' || g.includes('..')) {
      const err = new Error(`非法的脚本组名: ${g}`);
      err.code = 'INVALID_GROUPS';
      throw err;
    }
    if (!out.includes(g)) out.push(g);
  }
  if (out.length === 0) {
    const err = new Error('groups 至少需要一个脚本组名');
    err.code = 'INVALID_GROUPS';
    throw err;
  }
  return out;
}

export function normalizeTarget(value, fallback = 'root') {
  const v = (value ?? fallback ?? 'root').toString().toLowerCase();
  if (v === 'root' || v === 'child') return v;
  const err = new Error(`target 只接受 root 或 child，收到: ${value}`);
  err.code = 'INVALID_TARGET';
  throw err;
}

export function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}
