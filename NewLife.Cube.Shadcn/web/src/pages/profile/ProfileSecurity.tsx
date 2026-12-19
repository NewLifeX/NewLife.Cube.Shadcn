/**
 * 安全中心
 *
 * 联系方式验证/更换、修改密码、MFA 双因素认证（绑定/激活/关闭）、注销账号。
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, KeyRound, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import type { MfaSetupResult } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useT } from '@/stores/app';
import { logoutAndRedirect, useUserStore } from '@/stores/user';
import { toast } from '@/lib/toast';
import api from '@/api';
import UserNav from '@/components/UserNav';

type Panel = 'Mail' | 'Sms' | null;

export default function ProfileSecurity() {
  const navigate = useNavigate();
  const t = useT();
  const userInfo = useUserStore((s) => s.userInfo);
  const fetchUserInfo = useUserStore((s) => s.fetchUserInfo);

  // 联系方式验证
  const [panel, setPanel] = useState<Panel>(null);
  const [account, setAccount] = useState('');
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [countdown, setCountdown] = useState(0);

  // 修改密码
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPassword2, setNewPassword2] = useState('');
  const [pwdSubmitting, setPwdSubmitting] = useState(false);

  // MFA
  const [mfaEnabled, setMfaEnabled] = useState(false);
  const [mfaAvailable, setMfaAvailable] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<MfaSetupResult | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaBusy, setMfaBusy] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [disableOpen, setDisableOpen] = useState(false);
  const [disableCode, setDisableCode] = useState('');

  // 注销账号
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeBusy, setCloseBusy] = useState(false);

  useEffect(() => {
    api.user.mfaStatus().then((res) => {
      setMfaEnabled(!!res.data?.enabled);
      setMfaAvailable(!!res.data?.available);
    }).catch(() => setMfaAvailable(false));
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((v) => (v <= 1 ? 0 : v - 1)), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const sendVerifyCode = async () => {
    if (!account) { toast.error(t('请输入手机号或邮箱')); return; }
    setSending(true);
    try {
      await api.user.sendCode({ channel: panel === 'Sms' ? 'Sms' : 'Mail', username: account, action: 'bind' });
      setCountdown(60);
      toast.success(t('验证码已发送'));
    } catch (err) {
      toast.error((err as Error)?.message || t('发送失败'));
    } finally {
      setSending(false);
    }
  };

  const verifyContact = async () => {
    if (!account || !code) { toast.error(t('请输入验证码')); return; }
    setVerifying(true);
    try {
      await api.user.verifyContact({ channel: panel === 'Sms' ? 'Sms' : 'Mail', account, code });
      toast.success(t('验证成功'));
      setPanel(null);
      setAccount('');
      setCode('');
      await fetchUserInfo().catch(() => {});
    } catch (err) {
      toast.error((err as Error)?.message || t('验证失败'));
    } finally {
      setVerifying(false);
    }
  };

  const changePassword = async () => {
    if (!newPassword || !newPassword2) { toast.error(t('请输入新密码')); return; }
    if (newPassword !== newPassword2) { toast.error(t('两次密码不一致')); return; }
    if (newPassword.length < 8) { toast.error(t('密码至少8位')); return; }
    setPwdSubmitting(true);
    try {
      await api.user.changePassword({ oldPassword, newPassword, newPassword2 });
      toast.success(t('密码修改成功'));
      setOldPassword('');
      setNewPassword('');
      setNewPassword2('');
    } catch (err) {
      toast.error((err as Error)?.message || t('修改失败'));
    } finally {
      setPwdSubmitting(false);
    }
  };

  const startMfa = async () => {
    setMfaBusy(true);
    try {
      const res = await api.user.mfaSetup();
      setMfaSetup(res.data);
      setMfaCode('');
    } catch (err) {
      toast.error((err as Error)?.message || t('修改失败'));
    } finally {
      setMfaBusy(false);
    }
  };

  const activateMfa = async () => {
    if (!mfaCode) return;
    setMfaBusy(true);
    try {
      const res = await api.user.mfaActivate(mfaCode);
      setBackupCodes(res.data?.backupCodes ?? []);
      setMfaEnabled(true);
      setMfaSetup(null);
      toast.success(t('已开启MFA'));
    } catch (err) {
      toast.error((err as Error)?.message || t('激活失败请检查验证码'));
    } finally {
      setMfaBusy(false);
    }
  };

  const disableMfa = async () => {
    if (!disableCode) return;
    setMfaBusy(true);
    try {
      await api.user.mfaDisable(disableCode);
      setMfaEnabled(false);
      setDisableOpen(false);
      setDisableCode('');
      toast.success(t('已关闭MFA'));
    } catch (err) {
      toast.error((err as Error)?.message || t('修改失败'));
    } finally {
      setMfaBusy(false);
    }
  };

  const closeAccount = async () => {
    setCloseBusy(true);
    try {
      await useUserStore.getState().closeAccount();
      toast.success(t('账号已注销'));
      await logoutAndRedirect();
    } catch (err) {
      toast.error((err as Error)?.message || t('注销失败'));
    } finally {
      setCloseBusy(false);
      setCloseOpen(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <UserNav />
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{t('安全中心')}</h1>
        <Button variant="outline" size="sm" onClick={() => navigate('/profile')}>{t('个人中心')}</Button>
      </div>

      {/* 联系方式验证 */}
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold"><BadgeCheck className="h-4 w-4" />{t('联系方式验证')}</h2>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-16 text-muted-foreground">{t('邮箱')}</span>
            <span>{userInfo?.mail || t('未绑定')}</span>
            {userInfo?.mail && (
              <Badge variant={userInfo.mailVerified ? 'default' : 'secondary'}>{userInfo.mailVerified ? t('已验证') : t('未验证')}</Badge>
            )}
            {userInfo?.mail && (
              <Button size="sm" variant="outline" onClick={() => { setPanel(panel === 'Mail' ? null : 'Mail'); setAccount(userInfo?.mail ?? ''); }}>
                {userInfo.mailVerified ? t('更换') : t('验证')}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="w-16 text-muted-foreground">{t('手机号')}</span>
            <span>{userInfo?.mobile || t('未绑定')}</span>
            {userInfo?.mobile && (
              <Badge variant={userInfo.mobileVerified ? 'default' : 'secondary'}>{userInfo.mobileVerified ? t('已验证') : t('未验证')}</Badge>
            )}
            {userInfo?.mobile && (
              <Button size="sm" variant="outline" onClick={() => { setPanel(panel === 'Sms' ? null : 'Sms'); setAccount(userInfo?.mobile ?? ''); }}>
                {userInfo.mobileVerified ? t('更换') : t('验证')}
              </Button>
            )}
          </div>
        </div>

        {panel && (
          <div className="mt-4 space-y-3 rounded-md border p-3">
            <div className="space-y-1">
              <Label>{panel === 'Sms' ? t('手机号') : t('邮箱')}</Label>
              <Input value={account} onChange={(e) => setAccount(e.target.value)} placeholder={panel === 'Sms' ? t('请输入手机号') : t('请输入邮箱地址')} />
            </div>
            <div className="space-y-1">
              <Label>{t('验证码')}</Label>
              <div className="flex gap-2">
                <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('请输入验证码')} />
                <Button variant="outline" disabled={sending || countdown > 0} onClick={() => void sendVerifyCode()}>
                  {countdown > 0 ? `${countdown}s` : t('获取验证码')}
                </Button>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPanel(null)}>{t('取消')}</Button>
              <Button disabled={verifying} onClick={() => void verifyContact()}>{t('验证')}</Button>
            </div>
          </div>
        )}
      </section>

      {/* 修改密码 */}
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold"><KeyRound className="h-4 w-4" />{t('修改密码')}</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label>{t('原密码')}</Label>
            <Input type="password" autoComplete="current-password" value={oldPassword} onChange={(e) => setOldPassword(e.target.value)} placeholder="SSO 登录可留空" />
          </div>
          <div className="space-y-1">
            <Label>{t('新密码')}</Label>
            <Input type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="8 位以上，含大小写字母、数字与符号" />
          </div>
          <div className="space-y-1">
            <Label>{t('确认新密码')}</Label>
            <Input type="password" autoComplete="new-password" value={newPassword2} onChange={(e) => setNewPassword2(e.target.value)} />
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <Button disabled={pwdSubmitting} onClick={() => void changePassword()}>{pwdSubmitting ? t('提交中...') : t('保存')}</Button>
        </div>
      </section>

      {/* MFA */}
      <section className="rounded-lg border bg-card p-5">
        <h2 className="mb-3 flex items-center gap-2 text-base font-semibold"><ShieldCheck className="h-4 w-4" />{t('二步验证（MFA）')}</h2>
        {!mfaAvailable ? (
          <p className="text-sm text-muted-foreground">{t('当前环境未开放MFA')}</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              <Badge variant={mfaEnabled ? 'default' : 'secondary'}>{mfaEnabled ? t('已开启') : t('未开启')}</Badge>
              {mfaEnabled ? (
                <Button size="sm" variant="outline" onClick={() => setDisableOpen(true)}>{t('关闭MFA')}</Button>
              ) : (
                <Button size="sm" variant="outline" disabled={mfaBusy} onClick={() => void startMfa()}>{t('开启MFA')}</Button>
              )}
            </div>

            {mfaSetup && (
              <div className="space-y-2 rounded-md border p-3 text-sm">
                <p className="text-muted-foreground">{t('使用 Authenticator 扫码，然后输入生成的 6 位验证码')}</p>
                <img src={mfaSetup.qrCodeUri} alt="MFA QR" className="h-40 w-40 bg-white p-1" />
                <p className="break-all text-xs">
                  {t('密钥')}: <code>{mfaSetup.secret}</code>
                </p>
                <div className="flex gap-2">
                  <Input value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} placeholder="123456" maxLength={8} />
                  <Button disabled={mfaBusy} onClick={() => void activateMfa()}>{t('验证')}</Button>
                </div>
              </div>
            )}

            {backupCodes?.length ? (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
                <p className="mb-1 font-medium">{t('备用码（请妥善保存，仅显示一次）')}</p>
                <div className="grid grid-cols-2 gap-1 font-mono text-xs">{backupCodes.map((item) => <span key={item}>{item}</span>)}</div>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {/* 注销账号 */}
      <section className="rounded-lg border border-destructive/40 bg-destructive/5 p-5">
        <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-destructive"><ShieldAlert className="h-4 w-4" />{t('注销账号')}</h2>
        <p className="mb-3 text-sm text-muted-foreground">{t('注销后账号将被禁用且不可恢复，确定继续吗？')}</p>
        <Button variant="destructive" onClick={() => setCloseOpen(true)}>
          <Trash2 className="mr-1 h-4 w-4" />{t('注销账号')}
        </Button>
      </section>

      {/* 关闭 MFA */}
      <Dialog open={disableOpen} onOpenChange={setDisableOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('关闭MFA')}</DialogTitle>
            <DialogDescription>{t('输入 6 位验证码以关闭 MFA')}</DialogDescription>
          </DialogHeader>
          <Input value={disableCode} onChange={(e) => setDisableCode(e.target.value)} placeholder="123456" maxLength={8} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDisableOpen(false)}>{t('取消')}</Button>
            <Button variant="destructive" disabled={mfaBusy} onClick={() => void disableMfa()}>{t('关闭MFA')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 注销确认 */}
      <Dialog open={closeOpen} onOpenChange={setCloseOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t('注销账号')}</DialogTitle>
            <DialogDescription>{t('注销后账号将被禁用且不可恢复，确定继续吗？')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCloseOpen(false)}>{t('取消')}</Button>
            <Button variant="destructive" disabled={closeBusy} onClick={() => void closeAccount()}>{t('确定注销')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
