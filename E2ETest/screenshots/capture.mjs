/**
 * README 界面截图采集脚本（Shadcn）
 *
 * 用法：
 *   1. 构建前端并启动 UserCenter 示例站（默认 http://localhost:7124）
 *   2. cd E2ETest && pnpm install && pnpm exec playwright install chromium
 *   3. node screenshots/capture.mjs
 *
 * 产物：Doc/screenshots/{zh-CN,en-US}/*.png（桌面 1728×900，移动端 390×844）
 *
 * AI 开关说明：脚本通过真实接口（/api/Admin/Cube → aiSwitch=true）开启 AI，
 * 并拦截 /Ai/AiChat 返回演示 SSE，保证截图内容稳定。
 *
 * 数据说明：薄宿主已移除演示实体，列表/表单改用真实的用户与字典参数实体；
 * 演示用户通过实体接口写入（主键由数据库分配高位值），截图完成后清理。
 */
import { chromium } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:7124';
const REPO_ROOT = path.resolve(process.cwd(), '..');
const OUT_ROOT = path.join(REPO_ROOT, 'Doc', 'screenshots');
const LANGS = (process.env.SHOT_LANGS || 'zh-CN,en-US').split(',').map((s) => s.trim()).filter(Boolean);
const LANG_KEY = 'cube-language';
const DESKTOP = { width: 1728, height: 900 };
const MOBILE = { width: 390, height: 844 };

// 演示账号用 demo. 前缀，避免与真实账号冲突；旧版本脚本按中文姓名写入的数据一并清理
const SEED_USERS = [
  { Name: 'demo.zhangming', Password: 'e2e12345', DisplayName: '张明', Sex: 1, Age: 28, Mobile: '13800000001', Enable: true },
  { Name: 'demo.lijing', Password: 'e2e12345', DisplayName: '李静', Sex: 2, Age: 32, Mobile: '13800000002', Enable: true },
  { Name: 'demo.wanghao', Password: 'e2e12345', DisplayName: '王浩', Sex: 1, Age: 35, Mobile: '13800000003', Enable: true },
  { Name: 'demo.zhaoxue', Password: 'e2e12345', DisplayName: '赵雪', Sex: 2, Age: 26, Mobile: '13800000004', Enable: true },
];
const SEED_NAMES = [...SEED_USERS.map((user) => user.Name), '张明', '李静', '王浩', '赵雪'];

const AI_ANSWER = {
  'zh-CN': [
    '## 用户数据概览',
    '',
    '当前列表共 **4** 名用户，平均年龄 30.3 岁，全部处于启用状态。',
    '',
    '| 指标 | 数值 |',
    '| --- | --- |',
    '| 用户总数 | 4 |',
    '| 平均年龄 | 30.3 |',
    '| 启用比例 | 100% |',
    '',
    '> 建议按角色与部门维度继续下钻，定位长期未登录账号。',
  ].join('\n'),
  'en-US': [
    '## User overview',
    '',
    'The current list holds **4** users with an average age of 30.3, all of them enabled.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    '| Users | 4 |',
    '| Average age | 30.3 |',
    '| Enabled ratio | 100% |',
    '',
    '> Tip: drill down by role and department to find accounts that have not signed in for a long time.',
  ].join('\n'),
};

const log = (...args) => console.log('[shots]', ...args);

async function settle(page, ms = 600) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}

async function shot(page, dir, name, clip) {
  const file = path.join(dir, `${name}.png`);
  await page.screenshot({ path: file, animations: 'disabled', ...(clip ? { clip } : {}) });
  const size = fs.statSync(file).size;
  log(`${path.basename(path.dirname(file))}/${name}.png ${(size / 1024).toFixed(0)} KB`);
  return { name, file, size };
}

async function login(page) {
  await page.goto('/login');
  await page.locator('#username').waitFor({ timeout: 30000 });
  await settle(page, 800);
  await page.locator('#username').fill('admin');
  await page.locator('#password').fill('admin');
  await page.getByTestId('login-submit').click();
  await page.waitForURL('**/home', { timeout: 30000 });
  await settle(page, 1200);
}

/** 通过实体接口准备干净的演示用户数据 */
async function seed(page) {
  await cleanupSeed(page);
  for (const user of SEED_USERS) {
    const res = await page.request.post('/api/Admin/User', { data: user });
    if (!res.ok()) log(`seed failed: ${user.Name} HTTP ${res.status()}`);
  }
}

/** 删除演示用户（含旧版脚本写入的中文姓名数据） */
async function cleanupSeed(page) {
  const list = await page.request.get('/api/Admin/User?pageIndex=0&pageSize=200');
  if (!list.ok()) return;
  const json = await list.json();
  const data = json?.data;
  const rows = Array.isArray(data) ? data : (data?.rows ?? []);
  for (const row of Array.isArray(rows) ? rows : []) {
    const name = row?.name ?? row?.Name;
    if (row?.id != null && SEED_NAMES.includes(name)) await page.request.delete(`/api/Admin/User/${row.id}`);
  }
}

/** 通过“列设置”隐藏指定列（按显示名匹配，兼容中英文元数据） */
async function hideColumns(page, labels) {
  await page.getByTestId('column-setting-trigger').click();
  const dialog = page.locator('[role="dialog"]').last();
  await dialog.waitFor({ timeout: 10000 });
  for (const label of labels) {
    const checkbox = dialog.getByRole('checkbox', { name: label, exact: true });
    if (!(await checkbox.count()) || (await checkbox.isDisabled())) continue;
    if (await checkbox.isChecked()) await checkbox.uncheck();
  }
  const save = dialog.getByRole('button', { name: /保存|Save/ });
  if (await save.count()) await save.click();
  else await page.keyboard.press('Escape');
  // 等“保存成功”提示出现并自动消失，避免截进画面
  await page.waitForTimeout(3400);
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
}

/** 在字典参数新增弹窗中填入演示内容（按数据字段定位，避免依赖界面语言） */
async function fillParameterForm(page, dialog, lang) {
  const demo = lang === 'en-US'
    ? { category: 'Demo', longValue: 'A demo long text shown in the dictionary parameter form.' }
    : { category: '演示', longValue: '这是一段用于界面截图演示的字典参数长文本，展示多行输入控件。' };
  const field = (name) => dialog.locator(`[data-field="${name}"]`);
  const fill = async (name, value) => {
    const input = field(name).locator('input, textarea').first();
    if (await input.count()) await input.fill(value);
  };
  await fill('Category', demo.category);
  await fill('Name', 'DemoGreeting');
  await fill('Value', 'Hello Cube');
  await fill('LongValue', demo.longValue);

  const kind = field('Kind').locator('button').first();
  if (await kind.count()) {
    await kind.click();
    await page.waitForTimeout(400);
    const option = page.locator('[role="option"]:visible').filter({ hasText: /普通|Normal/ }).first();
    if (await option.count()) await option.click();
    else await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  }

  const enable = field('Enable').locator('button[role="switch"], button').first();
  if (await enable.count()) await enable.click();
}

/** 读取 CubeSetting.aiSwitch（未登录/接口不可用时返回 null） */
async function getAiSwitch(page) {
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return null;
  const json = await res.json();
  return json?.data?.aiSwitch ?? null;
}

/** 写入 CubeSetting.aiSwitch */
async function setAiSwitch(page, value) {
  const res = await page.request.get('/api/Admin/Cube');
  if (!res.ok()) return;
  const json = await res.json();
  if (!json?.data) return;
  json.data.aiSwitch = value;
  await page.request.put('/api/Admin/Cube', { data: json.data });
}

/** 开启 AI：置 CubeSetting.aiSwitch=true（真实配置，前台 /Cube/Site 会下发 features.ai） */
async function enableAi(page) {
  if ((await getAiSwitch(page)) === true) return;
  await setAiSwitch(page, true);
}

async function mockAi(page, lang) {
  const events = [
    { type: 'message_start' },
    { type: 'tool_call_start', toolCallId: 't1', name: 'query_data' },
    { type: 'tool_call_done', toolCallId: 't1', name: 'query_data', result: '{"count":4}' },
    { type: 'content_delta', content: AI_ANSWER[lang] ?? AI_ANSWER['zh-CN'] },
    { type: 'message_done' },
  ];
  await page.route('**/Ai/AiChat*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream',
      body: events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''),
    });
  });
}

/** 监控曲线每 5 秒追加一个点，等到至少两个点再截图，避免曲线空白 */
async function waitMonitor(page, timeout = 25000) {
  await page
    .waitForFunction(
      () => Array.from(document.querySelectorAll('svg polyline')).some((el) => (el.getAttribute('points') || '').trim().split(/\s+/).length >= 2),
      null,
      { timeout },
    )
    .catch(() => {});
}

async function captureLanguage(browser, lang) {
  const dir = path.join(OUT_ROOT, lang);
  fs.mkdirSync(dir, { recursive: true });

  const context = await browser.newContext({ baseURL: BASE, viewport: DESKTOP, locale: lang, deviceScaleFactor: 1 });
  await context.addInitScript(([key, value]) => {
    try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
  }, [LANG_KEY, lang]);
  const page = await context.newPage();
  const shots = [];

  // AI 对话用确定性演示流，配置开关走真实接口
  await mockAi(page, lang);

  try {
    // 登录页改为分栏布局，整屏截图才能体现左侧品牌区
    await page.goto('/login');
    await page.locator('#login-form, [data-testid="login-form"]').first().waitFor({ timeout: 30000 }).catch(() => {});
    await settle(page, 900);
    shots.push(await shot(page, dir, 'login'));

    await login(page);
    const aiSwitchBefore = await getAiSwitch(page);
    await enableAi(page);
    // 站点配置只在布局挂载时拉取，开启 AI 后整页刷新一次
    await page.reload();
    await waitMonitor(page);
    await settle(page, 600);
    shots.push(await shot(page, dir, 'workbench'));

    await seed(page);
    await page.goto('/Admin/User');
    await page.getByTestId('data-table').waitFor({ timeout: 30000 });
    await settle(page, 900);
    // 隐藏次要列，让演示表格收进一屏
    await hideColumns(page, ['编号', 'Id', '头像', 'Avatar', '邮件', 'Mail', '手机', 'Mobile', '地区', 'Area', '角色组', 'Role Group', '部门', 'Department', '登录次数', 'Login Count', '最后登录', 'Last Login', '在线时间', 'Online Time']);
    shots.push(await shot(page, dir, 'list'));

    // 表单：字典参数新增弹窗，字段少且覆盖开关、下拉、多行文本
    await page.goto('/Admin/Parameter');
    await page.getByTestId('data-table').waitFor({ timeout: 30000 });
    await settle(page, 700);
    await page.getByTestId('add-button').click();
    const formDialog = page.getByTestId('form-dialog');
    await formDialog.waitFor({ timeout: 15000 });
    await fillParameterForm(page, formDialog, lang);
    await page.mouse.move(0, 0);
    await settle(page, 700);
    shots.push(await shot(page, dir, 'form'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);

    await page.goto('/profile');
    await page.getByText(/个人资料|Profile/).first().waitFor({ timeout: 30000 }).catch(() => {});
    await settle(page, 900);
    shots.push(await shot(page, dir, 'user-center'));

    // 用户导航：系统管理员查看指定用户的资料详情与六项上下文
    await page.goto('/Admin/User/Detail?Id=1');
    await page.getByTestId('user-detail-card').waitFor({ timeout: 30000 });
    await page.getByTestId('user-nav').waitFor({ timeout: 10000 });
    await settle(page, 900);
    shots.push(await shot(page, dir, 'user-detail'));

    // AI 助手叠加在用户列表上，和页面上下文联动
    await page.goto('/Admin/User');
    await page.getByTestId('data-table').waitFor({ timeout: 30000 });
    await settle(page, 800);
    await page.getByTestId('ai-fab').click();
    await page.getByTestId('ai-panel').waitFor();
    await page.getByTestId('ai-input').fill(lang === 'en-US' ? 'Analyze the current user data' : '分析当前用户数据');
    await page.getByTestId('ai-send').click();
    await page.getByTestId('ai-panel').getByText(lang === 'en-US' ? 'User overview' : '用户数据概览').waitFor({ timeout: 15000 });
    await settle(page, 800);
    shots.push(await shot(page, dir, 'ai-assistant'));
    await page.getByTestId('ai-panel').locator('header button').last().click();
    await page.waitForTimeout(300);

    await page.goto('/home');
    await waitMonitor(page);
    await page.getByTestId('theme-toggle').click();
    await page.getByRole('menuitem', { name: /深色模式|Dark mode/i }).click();
    await page.mouse.move(0, 0);
    await settle(page, 600);
    shots.push(await shot(page, dir, 'dark'));

    // 还原演示库原始开关，避免影响后续 E2E（AI 关闭用例会校验无悬浮球）
    if (aiSwitchBefore === false) await setAiSwitch(page, false);
  } finally {
    await cleanupSeed(page).catch(() => {});
    await context.close();
  }

  const mobileContext = await browser.newContext({
    baseURL: BASE,
    viewport: MOBILE,
    locale: lang,
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  await mobileContext.addInitScript(([key, value]) => {
    try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
  }, [LANG_KEY, lang]);
  const mobilePage = await mobileContext.newPage();
  await login(mobilePage);
  await mobilePage.goto('/home');
  await settle(mobilePage, 1200);
  shots.push(await shot(mobilePage, dir, 'mobile'));
  await mobileContext.close();

  return shots;
}

(async () => {
  const browser = await chromium.launch();
  const all = [];
  try {
    for (const lang of LANGS) {
      log(`语言：${lang}`);
      all.push(...(await captureLanguage(browser, lang)));
    }
  } finally {
    await browser.close();
  }
  const total = all.reduce((sum, s) => sum + s.size, 0);
  log(`完成：${all.length} 张，合计 ${(total / 1024 / 1024).toFixed(2)} MB`);
})();
