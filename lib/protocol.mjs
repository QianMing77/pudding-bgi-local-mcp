// Shared MCP protocol helpers: tool-name normalization, permission gating, result envelopes.

/** Read-only provider tools of pudding-bgi 0.1.6. Any tool not in the whitelist is treated as a write. */
export const PROVIDER_READ_ONLY_TOOLS = new Set([
  'groups.list',
  'connection.status',
  'api.search',
  'api.describe',
  'api.read',
  'job.get',
  'recovery.list',
  'recovery.status',
  'recovery.preview',
]);

export const EXTRA_READ_ONLY_TOOLS = new Set(['child_session.status', 'child_session.preflight']);

export function isReadOnlyTool(name) {
  return PROVIDER_READ_ONLY_TOOLS.has(name) || EXTRA_READ_ONLY_TOOLS.has(name);
}

export function normalizeName(name) {
  if (typeof name !== 'string') return '';
  let normalized = name.trim();
  if (normalized.startsWith('mcp__bgi__')) normalized = normalized.slice('mcp__bgi__'.length);
  if (normalized.startsWith('bgi.')) normalized = normalized.slice('bgi.'.length);
  return normalized;
}

/** Returns `{ code, message }` when the tool is blocked by config, otherwise null. */
export function blockReason(name, settings = {}) {
  const disabled = Array.isArray(settings.disabledMethods) ? settings.disabledMethods : [];
  if (disabled.includes(name)) {
    return { code: 'METHOD_DISABLED', message: `工具已被配置禁用: ${name}` };
  }
  if (settings.allowWrite === false && !isReadOnlyTool(name)) {
    return {
      code: 'WRITE_DISABLED',
      message: `写入类工具被禁止: ${name}（allowWrite=false，仅放行只读白名单工具）`,
    };
  }
  return null;
}

export function textResult(data, isError = false) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    isError,
  };
}

export function codedError(message, code, cause) {
  const err = new Error(message);
  err.code = code;
  if (cause) err.cause = cause;
  return err;
}

export function errorResult(err, fallbackCode = 'TOOL_ERROR') {
  const code = err && typeof err === 'object' && err.code !== undefined && err.code !== null
    ? err.code
    : fallbackCode;
  const error = { code, message: err && err.message ? err.message : String(err) };
  if (err && typeof err === 'object' && err.data !== undefined) error.data = err.data;
  return {
    content: [{ type: 'text', text: JSON.stringify({ error }, null, 2) }],
    isError: true,
  };
}
