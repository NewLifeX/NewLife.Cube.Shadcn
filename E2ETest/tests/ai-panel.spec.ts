import { expect, test } from '@playwright/test';
import { login, mockAi, openMenu } from './helpers';

const SSE = [
  'data: {"type":"message_start"}',
  '',
  'data: {"type":"content_delta","content":"**你好**，我是"}',
  '',
  'data: {"type":"content_delta","content":" AI 助手。"}',
  '',
  'data: {"type":"tool_call_start","toolCallId":"t1","name":"fill_form"}',
  '',
  'data: {"type":"tool_call_done","toolCallId":"t1","name":"fill_form","result":"{\\"kind\\":\\"fill_form\\",\\"values\\":{\\"Name\\":\\"AI 自动填充\\"}}"}',
  '',
  'data: {"type":"message_done"}',
  '',
  '',
].join('\n');

test.describe('AI 助手', () => {
  test('悬浮球打开面板、流式 Markdown 与工具调用可视化', async ({ page }) => {
    await mockAi(page, SSE);
    await login(page, '/home');
    await openMenu(page, '系统管理', '用户');

    const fab = page.getByTestId('ai-fab');
    await expect(fab).toBeVisible();
    await fab.click();

    const panel = page.getByTestId('ai-panel');
    await expect(panel).toBeVisible();
    await page.getByTestId('ai-input').fill('帮我分析当前列表');
    await page.getByTestId('ai-send').click();

    // Markdown 加粗渲染
    await expect(panel.locator('.ai-markdown strong').first()).toHaveText('你好');
    // 工具调用卡片
    await expect(panel.getByText('fill_form').first()).toBeVisible();
    // fill_form 触发列表页新增表单并预填
    await expect(page.getByTestId('form-dialog')).toBeVisible();
    await expect(page.getByTestId('form-dialog').getByRole('textbox').first()).toHaveValue('AI 自动填充');
  });

  test('AI 关闭时不渲染悬浮球', async ({ page }) => {
    await login(page, '/home');
    await expect(page.getByTestId('ai-fab')).toHaveCount(0);
  });
});
