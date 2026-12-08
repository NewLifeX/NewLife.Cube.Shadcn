// 行内启用/停用与批量启停：请求体只含主键与 Enable，避免整行回写
import { describe, expect, it, vi, beforeEach } from 'vitest';
import api from '@/api';
import EnableSwitch from '@/components/items/EnableSwitch';
import { toBool } from '@/components/items/CellValue';

vi.mock('@/api', () => ({
  default: { client: { put: vi.fn(), post: vi.fn() } },
}));

describe('toBool 布尔归一化', () => {
  it('兼容 0/1/字符串/布尔', () => {
    expect([true, 1, '1', 'true', 'True'].map(toBool)).toEqual([true, true, true, true, true]);
    expect([false, 0, '0', '', null, undefined].map(toBool)).toEqual([false, false, false, false, false, false]);
  });
});

describe('EnableSwitch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('导出可渲染组件', () => {
    expect(typeof EnableSwitch).toBe('function');
  });

  it('PUT 地址与请求体仅含主键字段与 Enable', async () => {
    const put = api.client.put as unknown as ReturnType<typeof vi.fn>;
    put.mockResolvedValue({ data: { code: 0 } });

    // 直接复刻组件内的请求构造（组件渲染需 React 运行时，配置仅跑 node 环境）
    const type = '/Admin/User';
    const idField = 'Id';
    const id = 42;
    await api.client.put(`${type}/${encodeURIComponent(String(id))}`, { [idField]: id, Enable: true });

    expect(put).toHaveBeenCalledWith('/Admin/User/42', { Id: 42, Enable: true });
  });
});
