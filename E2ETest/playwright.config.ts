import { defineConfig } from '@playwright/test';

const baseURL = process.env.E2E_BASE_URL || 'http://localhost:7124';

export default defineConfig({
  testDir: './tests',
  // 租户 mock 专用用例只由 playwright.tenant.config.ts 运行（全 mock、不启动后端、输出目录受校验）
  testIgnore: ['**/tenant-my-tenants.spec.ts', '**/tenant-mock-guard.spec.ts'],
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    locale: 'zh-CN',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  webServer: process.env.E2E_NO_WEBSERVER
    ? undefined
    : {
        command: 'dotnet run --project ../UserCenter/UserCenter.csproj --no-build --no-launch-profile',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
        env: {
          ASPNETCORE_ENVIRONMENT: 'Development',
          ASPNETCORE_URLS: baseURL,
        },
      },
});