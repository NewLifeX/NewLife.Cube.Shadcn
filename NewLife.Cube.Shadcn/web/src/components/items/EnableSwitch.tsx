/**
 * 行内启用/停用开关（列表 `Enable` 布尔列）
 *
 * 点击只发 `PUT {type}/{id}`，请求体仅主键与 `Enable`，避免整行回写覆盖他人修改；
 * 成功后由调用方按作用域刷新列表，失败还原开关并提示原因。
 */
import { useEffect, useState } from 'react';
import type { ApiResponse } from '@newlifex/cube';
import { Switch } from '@/components/ui/switch';
import api from '@/api';

function EnableSwitch({
  type,
  idField,
  id,
  enabled,
  disabled = false,
  label,
  onChanged,
  onError,
}: {
  /** 实体接口路径，如 `/Admin/User` */
  type: string;
  /** 主键字段名（请求体键名） */
  idField: string;
  /** 主键值 */
  id: unknown;
  /** 当前是否启用 */
  enabled: boolean;
  /** 只读或无权限时禁用 */
  disabled?: boolean;
  /** 无障碍标签 */
  label?: string;
  /** 切换成功（已按作用域校验） */
  onChanged?: (next: boolean) => void;
  /** 切换失败（已按作用域校验） */
  onError?: (message: string) => void;
}) {
  const [checked, setChecked] = useState(enabled);
  const [pending, setPending] = useState(false);

  // 列表刷新后以服务端值为准
  useEffect(() => setChecked(enabled), [enabled]);

  const change = async (next: boolean) => {
    if (pending || disabled) return;
    setChecked(next);
    setPending(true);
    try {
      const res = await api.client.put<ApiResponse<unknown>>(`${type}/${encodeURIComponent(String(id ?? ''))}`, {
        [idField]: id,
        Enable: next,
      });
      const body = res.data;
      if (body && typeof body.code === 'number' && body.code !== 0) throw new Error(body.message || '');
      onChanged?.(next);
    } catch (err) {
      setChecked(!next);
      onError?.((err as Error)?.message || '');
    } finally {
      setPending(false);
    }
  };

  return (
    <Switch
      checked={checked}
      disabled={disabled || pending}
      onCheckedChange={(next) => void change(next)}
      aria-label={label}
      data-testid="enable-switch"
    />
  );
}

export default EnableSwitch;
