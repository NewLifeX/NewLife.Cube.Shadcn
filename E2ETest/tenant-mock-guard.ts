/**
 * 我的租户 mock 专用配置的安全校验（失败关闭，纯函数，便于测试）。
 */

/**
 * 校验 mock 基址：必须是纯 origin，返回它。
 *
 * 协议 http:，主机仅 localhost 或 127.0.0.1，必须带端口，路径只能是 '/'，
 * 无 search / hash / 凭据，且 new URL(x).origin 与去掉末尾单个 '/' 后的输入完全相等
 * （因此拒绝 /app/..、大小写变形、默认端口省略等一切“看起来像 origin”的写法）。
 */
export function validateMockBaseUrl(raw: string | undefined): string {
  if (!raw) throw new Error('E2E_MOCK_BASE_URL is required; the tenant mock config never starts the real .NET backend.');

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`E2E_MOCK_BASE_URL is not a valid URL: ${raw}`);
  }
  if (url.protocol !== 'http:') throw new Error(`E2E_MOCK_BASE_URL must use http:, got ${url.protocol}`);
  if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
    throw new Error(`E2E_MOCK_BASE_URL must target localhost or 127.0.0.1, got ${url.hostname}`);
  }
  if (url.username || url.password) throw new Error('E2E_MOCK_BASE_URL must not contain credentials.');
  if (!url.port) throw new Error('E2E_MOCK_BASE_URL must include an explicit port.');
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new Error('E2E_MOCK_BASE_URL must be a bare origin (no path, query or fragment).');
  }
  const withoutTrailingSlash = raw.endsWith('/') ? raw.slice(0, -1) : raw;
  if (url.origin !== withoutTrailingSlash) throw new Error(`E2E_MOCK_BASE_URL must be exactly an origin like ${url.origin}, got ${raw}`);
  return url.origin;
}

/** 命令行出现 --output（任何形式）即拒绝：输出目录只由配置自己新建的临时目录决定 */
export function assertNoCliOutput(argv: readonly string[]): void {
  if (argv.some((arg) => arg === '--output' || arg.startsWith('--output='))) {
    throw new Error('--output is not allowed with the tenant mock config; the output directory is created by the config itself.');
  }
}
