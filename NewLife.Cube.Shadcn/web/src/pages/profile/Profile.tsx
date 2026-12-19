/**
 * 个人中心
 *
 * 资料编辑（昵称/性别/生日/邮箱/手机/备注/头像上传）、第三方授权绑定与解绑、
 * 安全中心与退出登录入口。
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, ShieldCheck, Upload } from 'lucide-react';
import { normalizeRoles, type BindsResult, type UserInfo } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { toast } from '@/lib/toast';
import api from '@/api';
import TenantSummary from './TenantSummary';
import UserNav from '@/components/UserNav';

export default function Profile() {
  const navigate = useNavigate();
  const t = useT();
  const userInfo = useUserStore((s) => s.userInfo);
  const fetchUserInfo = useUserStore((s) => s.fetchUserInfo);
  const logout = useUserStore((s) => s.logout);

  const [profile, setProfile] = useState<UserInfo | null>(null);
  const [binds, setBinds] = useState<BindsResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    displayName: '',
    sex: '',
    birthday: '',
    mail: '',
    mobile: '',
    remark: '',
  });

  useEffect(() => {
    api.user.profile().then((res) => {
      const data = res.data ?? null;
      setProfile(data);
      const birthday = data?.birthday ? String(data.birthday).substring(0, 10) : '';
      setForm({
        displayName: data?.displayName ?? '',
        sex: data?.sex != null ? String(data.sex) : '',
        // 后端未填生日时返回 0001-01-01，日期控件应显示为空
        birthday: birthday.startsWith('0001-') ? '' : birthday,
        mail: data?.mail ?? '',
        mobile: data?.mobile ?? '',
        remark: data?.remark ?? '',
      });
    }).catch(() => {});
    api.user.binds().then((res) => setBinds(res.data ?? null)).catch(() => {});
  }, []);

  const avatar = profile?.avatar || userInfo?.avatar || '';
  const displayName = profile?.displayName || userInfo?.displayName || userInfo?.name || t('用户');
  const roleText = normalizeRoles((userInfo as { roles?: string | string[] } | null)?.roles).join(' / ') || userInfo?.roleName || t('用户');

  const save = async () => {
    setSaving(true);
    try {
      const userName = profile?.name || userInfo?.name || '';
      const data: Record<string, unknown> = {
        id: profile?.id ?? userInfo?.id,
        name: userName,
        displayName: form.displayName,
        updateUser: form.displayName || userName,
        remark: form.remark,
      };
      if (form.sex !== '') data.sex = Number(form.sex);
      if (form.birthday) data.birthday = `${form.birthday}T00:00:00`;
      if (form.mail) data.mail = form.mail;
      if (form.mobile) data.mobile = form.mobile;
      if (avatar) data.avatar = avatar;

      await api.user.updateProfile(data);
      toast.success(t('保存成功'));
      await fetchUserInfo().catch(() => {});
      api.user.profile().then((res) => setProfile(res.data ?? null)).catch(() => {});
    } catch (err) {
      toast.error((err as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const res = await api.page.uploadFile('/Admin/User', file, { id: profile?.id ?? userInfo?.id });
      const filePath = (res.data as { filePath?: string } | undefined)?.filePath;
      if (filePath) {
        setProfile((p) => (p ? { ...p, avatar: filePath } : p));
        toast.success(t('头像已上传'));
      } else {
        toast.error(t('上传失败'));
      }
    } catch (err) {
      toast.error((err as Error)?.message || t('上传失败'));
    } finally {
      setUploading(false);
    }
  };

  const unbind = async (provider?: string) => {
    if (!provider) return;
    try {
      await api.user.unbind(provider);
      toast.success(t('解绑成功'));
      api.user.binds().then((res) => setBinds(res.data ?? null)).catch(() => {});
    } catch (err) {
      toast.error((err as Error)?.message || t('解绑失败'));
    }
  };

  const bind = (provider?: string) => {
    if (!provider) return;
    window.location.href = `/Sso/Bind/${provider}`;
  };

  const linked = (binds?.connects ?? []).filter((item) => item.enable !== false);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <UserNav />
      {/* 页面标题（对齐设计稿 account 页头） */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t('个人中心')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('账号信息与安全设置仅对当前账号生效')}</p>
      </div>
      {/* 用户卡 */}
      <div className="flex flex-col items-center gap-4 rounded-lg border bg-card p-6 sm:flex-row sm:items-start">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-2xl font-semibold">
          {avatar ? <img src={avatar} alt="" className="h-20 w-20 object-cover" /> : displayName.charAt(0).toUpperCase()}
        </div>
        <div className="flex-1 text-center sm:text-left">
          <h1 className="text-xl font-bold">{displayName}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{profile?.name || userInfo?.name}</p>
          <div className="mt-2 flex flex-wrap justify-center gap-1 sm:justify-start">
            <Badge variant={userInfo?.online ? 'default' : 'secondary'}>{userInfo?.online ? t('在线') : t('离线')}</Badge>
            {roleText.split(' / ').filter(Boolean).map((role) => <Badge key={role} variant="outline">{t(role)}</Badge>)}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <Button variant="outline" onClick={() => navigate('/profile/security')}>
            <ShieldCheck className="mr-1 h-4 w-4" />{t('安全中心')}
          </Button>
          <Button variant="ghost" onClick={async () => { await logout(); navigate('/login'); }}>
            <LogOut className="mr-1 h-4 w-4" />{t('退出登录')}
          </Button>
        </div>
      </div>

      {/* 账号统计（G-01） */}
      <div className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 sm:grid-cols-4">
        {[
          { label: t('登录次数'), value: String(profile?.logins ?? userInfo?.logins ?? '-') },
          { label: t('最后登录'), value: String(profile?.lastLogin ?? userInfo?.lastLogin ?? '-') },
          { label: t('登录地址'), value: String(profile?.lastLoginIP ?? userInfo?.lastLoginIP ?? '-') },
          {
            label: t('注册时间'),
            // 后端空日期返回 0001-01-01，展示为占位符而非 0001 年
            value: (() => {
              const value = String(profile?.registerTime ?? userInfo?.registerTime ?? '');
              return value && !value.startsWith('0001-') ? value : '—';
            })(),
          },
        ].map((item) => (
          <div key={item.label}>
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className="truncate text-sm font-medium" title={item.value}>{item.value}</p>
          </div>
        ))}
      </div>

      {/* 我的租户摘要（SPA-12）：仅多租户开启时渲染 */}
      <TenantSummary />

      {/* 基本资料 */}
      <div className="rounded-lg border bg-card p-6">
        <h2 className="mb-4 text-base font-semibold">{t('基本资料')}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label>{t('昵称')}</Label>
            <Input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>{t('性别')}</Label>
            <select
              className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
              value={form.sex}
              onChange={(e) => setForm({ ...form, sex: e.target.value })}
            >
              <option value="">{t('未知')}</option>
              <option value="1">{t('男')}</option>
              <option value="2">{t('女')}</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label>{t('生日')}</Label>
            <Input type="date" value={form.birthday} onChange={(e) => setForm({ ...form, birthday: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>{t('邮箱')}</Label>
            <Input type="email" value={form.mail} onChange={(e) => setForm({ ...form, mail: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>{t('手机号')}</Label>
            <Input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label>{t('头像')}</Label>
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-input px-3 text-sm hover:bg-accent">
              <Upload className="h-4 w-4" />
              {uploading ? t('正在加载') : t('上传头像')}
              <input type="file" accept="image/*" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void uploadAvatar(file); }} />
            </label>
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label>{t('备注')}</Label>
            <Input value={form.remark} onChange={(e) => setForm({ ...form, remark: e.target.value })} />
          </div>
        </div>
        <div className="mt-4 flex justify-end">
          <Button disabled={saving} onClick={() => void save()}>{saving ? t('提交中...') : t('保存')}</Button>
        </div>
      </div>

      {/* 第三方绑定 */}
      <div className="rounded-lg border bg-card p-6">
        <h2 className="mb-4 text-base font-semibold">{t('第三方绑定')}</h2>
        {binds?.oAuthItems?.length ? (
          <div className="space-y-2">
            {binds.oAuthItems.map((item) => {
              const record = linked.find((bind) => bind.provider?.toLowerCase() === item.name?.toLowerCase());
              return (
                <div key={item.id ?? item.name} className="flex items-center justify-between gap-3 rounded-md border p-3">
                  <div className="flex min-w-0 items-center gap-2">
                    {item.logo ? <img src={item.logo} alt="" className="h-6 w-6 rounded-full object-contain" /> : null}
                    <span className="truncate text-sm">{item.nickName || item.name}</span>
                    <Badge variant={record ? 'default' : 'secondary'}>{record ? t('已绑定') : t('未绑定')}</Badge>
                  </div>
                  {record ? (
                    <Button variant="outline" size="sm" onClick={() => void unbind(item.name)}>{t('解绑')}</Button>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => bind(item.name)}>{t('绑定')}</Button>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{t('暂无第三方平台')}</p>
        )}
      </div>
    </div>
  );
}
