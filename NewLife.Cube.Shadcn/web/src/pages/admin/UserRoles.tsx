/**
 * 用户角色分配（H-03）
 *
 * 按用户编号加载用户，分配主角色与角色组（`roleId` / `roleIds`），
 * 保存复用 `api.page.update('/Admin/User', {...}, userId)`（PUT /api/Admin/User/{id}）。
 */
import { useCallback, useEffect, useState } from 'react';
import { Loader2, Save, UserCog } from 'lucide-react';
import { getFieldValue } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import MultiSelect from '@/components/items/MultiSelect';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ErrorState, LoadingPage } from '@/pages/status/StatusPages';
import { toast } from '@/lib/toast';
import { useT } from '@/stores/app';
import api from '@/api';

interface RoleItem {
  id: number;
  name: string;
  displayName?: string;
}

/** 归一化角色组（数组/逗号串/对象数组） */
function toIdList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => (item && typeof item === 'object' ? (item as { id?: unknown }).id : item))
      .filter((item) => item !== null && item !== undefined && item !== '')
      .map(String);
  }
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function UserRoles() {
  const t = useT();
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [userId, setUserId] = useState('');
  const [user, setUser] = useState<Record<string, unknown> | null>(null);
  const [roleId, setRoleId] = useState('');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadRoles = useCallback(async () => {
    try {
      const res = await api.page.getList('/Admin/Role', { pageIndex: 1, pageSize: 100 });
      const list = ((res.data ?? []) as unknown as RoleItem[]).map((item) => ({ ...item, id: Number(item.id) }));
      setRoles(list);
      if (list.length && !roleId) setRoleId(String(list[0]!.id));
    } catch {
      /* 角色不可用时仍可手工输入编号 */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadRoles();
  }, [loadRoles]);

  const loadUser = async () => {
    const id = Number(userId);
    if (!id) {
      toast.error(t('请输入用户编号'));
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await api.page.getDetail<Record<string, unknown>>('/Admin/User', id);
      const row = (res.data ?? {}) as Record<string, unknown>;
      setUser(row);
      setRoleId(String(getFieldValue(row, 'roleId') ?? ''));
      const ids = getFieldValue(row, 'roleIds') ?? getFieldValue(row, 'roles');
      setRoleIds(toIdList(ids));
    } catch (err) {
      setUser(null);
      setError((err as Error)?.message || t('加载失败'));
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    const id = Number(userId);
    if (!id) return;
    setSaving(true);
    try {
      await api.page.update('/Admin/User', { roleId: Number(roleId) || 0, roleIds: roleIds.join(',') }, id);
      toast.success(t('保存成功'));
      await loadUser();
    } catch (err) {
      toast.error((err as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const roleOptions = roles.map((role) => ({ value: String(role.id), label: role.displayName || role.name }));
  const name = String(getFieldValue(user ?? {}, 'displayName') ?? getFieldValue(user ?? {}, 'name') ?? '');
  const userName = String(getFieldValue(user ?? {}, 'name') ?? '');

  return (
    <div className="space-y-3" data-testid="user-roles">
      <div>
        <h1 className="text-lg font-semibold">{t('用户角色')}</h1>
        <p className="text-xs text-muted-foreground">{t('为用户分配主角色与角色组；角色决定菜单与按钮权限。')}</p>
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
        <div className="space-y-1">
          <Label className="text-xs text-muted-foreground">{t('用户编号')}</Label>
          <Input value={userId} onChange={(event) => setUserId(event.target.value.replace(/\D/g, ''))} placeholder="1" className="w-40" />
        </div>
        <Button size="sm" onClick={() => void loadUser()} disabled={loading}>
          {loading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <UserCog className="mr-1 h-4 w-4" />}
          {t('加载用户')}
        </Button>
      </div>

      {error ? <ErrorState message={error} onRetry={() => void loadUser()} /> : null}
      {loading && !user ? <LoadingPage label={t('正在加载用户…')} /> : null}

      {user ? (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4 rounded-lg border bg-card p-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-sm font-semibold">
                {(name || userName || '?').slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{name || userName}</p>
                <p className="truncate text-xs text-muted-foreground">{userName} · #{userId}</p>
              </div>
              <Badge variant="secondary" className="ml-auto">{String(getFieldValue(user, 'roleName') ?? '-')}</Badge>
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t('主角色')}</Label>
              {roleOptions.length ? (
                <Select value={roleId} onValueChange={setRoleId}>
                  <SelectTrigger className="w-60"><SelectValue placeholder={t('请选择')} /></SelectTrigger>
                  <SelectContent>
                    {roleOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input value={roleId} onChange={(event) => setRoleId(event.target.value.replace(/\D/g, ''))} className="w-40" placeholder="1" />
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">{t('角色组')}</Label>
              <MultiSelect options={roleOptions} value={roleIds} onChange={setRoleIds} placeholder={t('可多选')} className="w-72" />
            </div>

            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => void save()} disabled={saving} data-testid="user-roles-save">
                {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Save className="mr-1 h-4 w-4" />}
                {saving ? t('保存中...') : t('保存')}
              </Button>
              <span className="text-xs text-muted-foreground">{t('保存后权限在下一次请求生效')}</span>
            </div>
          </div>

          <aside className="space-y-2 rounded-lg border bg-card p-4 text-sm">
            <h2 className="text-sm font-semibold">{t('权限预览')}</h2>
            <dl className="space-y-1 text-xs">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t('账号')}</dt><dd>{userName || '-'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t('显示名')}</dt><dd>{name || '-'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t('角色')}</dt><dd>{String(getFieldValue(user, 'roleName') ?? '-')}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t('角色组')}</dt><dd className="max-w-40 truncate">{roleIds.join(', ') || '-'}</dd></div>
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">{t('权限串')}</dt><dd className="max-w-40 truncate font-mono">{String(getFieldValue(user, 'permission') ?? '-')}</dd></div>
            </dl>
            <p className="text-[11px] leading-4 text-muted-foreground">{t('权限串来自用户的角色并集，实际按钮显隐以服务端 /meta 与权限位为准。')}</p>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
