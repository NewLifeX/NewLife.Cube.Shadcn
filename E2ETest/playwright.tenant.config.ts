import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';
import { assertNoCliOutput, validateMockBaseUrl } from './tenant-mock-guard';

/**
 * SPA-12 我的租户专用配置。
 *
 * 只运行全接口 mock 的用例，绝不启动真实 .NET 后端（没有 webServer）。
 * - E2E_MOCK_BASE_URL 必填，且必须是纯 origin：http://localhost:端口 或 http://127.0.0.1:端口（见 tenant-mock-guard.ts）；
 * - 输出目录不由用户指定：这里直接在系统临时目录下 mkdtemp 一个全新目录，Playwright 清空的永远只是它，
 *   不存在“已有目录被清理”；命令行出现 --output 一律抛错。
 *   Playwright 的 worker 子进程会重新加载本配置，各自再 mkdtemp 的目录属于可接受的残留。
 * - 浏览器侧由用例对所有请求检查 URL origin 必须等于基址 origin，不等则 abort 并记录。
 *   前提：该回环端口上只有本测试启动的静态服务；浏览器网络栈内部的重定向第二跳无法被拦截，
 *   这里不再追求更多绕过防护。
 * 报告只用 list reporter，不生成 playwright-report。
 */
const baseURL = validateMockBaseUrl(process.env.E2E_MOCK_BASE_URL);
assertNoCliOutput(process.argv);
const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-shadcn-'));

export default defineConfig({
  testDir: './tests',
  testMatch: ['tenant-my-tenants.spec.ts', 'tenant-mock-guard.spec.ts'],
  outputDir,
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL,
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
});
