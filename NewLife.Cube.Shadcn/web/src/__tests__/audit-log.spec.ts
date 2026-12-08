// 审计日志按用途排版（SPA-66r）
import { describe, expect, it } from 'vitest';
import { isLogSuccess, summarizeLogs, toAuditRow } from '@/pages/admin/AuditLogs';

describe('审计日志归一（SPA-66r）', () => {
  it('结论兼容 1/"1"/true，失败为默认', () => {
    expect(isLogSuccess(1)).toBe(true);
    expect(isLogSuccess('1')).toBe(true);
    expect(isLogSuccess(true)).toBe(true);
    expect(isLogSuccess(0)).toBe(false);
    expect(isLogSuccess(undefined)).toBe(false);
  });

  it('兼容 PascalCase / camelCase 并截断时间', () => {
    const row = toAuditRow({
      Id: 12,
      Success: 'True',
      Category: '登录',
      Action: 'Login',
      Remark: '登录成功',
      CreateUserName: '管理员',
      CreateTime: '2026-01-02T03:04:05.123',
    });
    expect(row).toEqual({
      id: 12,
      success: true,
      category: '登录',
      action: 'Login',
      remark: '登录成功',
      operator: '管理员',
      time: '2026-01-02 03:04:05',
    });
  });

  it('统计成功与失败条数', () => {
    const rows = [
      toAuditRow({ id: 1, success: true }),
      toAuditRow({ id: 2, success: false }),
      toAuditRow({ id: 3, success: true }),
    ];
    expect(summarizeLogs(rows)).toEqual({ total: 3, success: 2, failed: 1 });
  });
});
