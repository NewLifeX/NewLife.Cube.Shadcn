/**
 * 注册页
 *
 * 覆盖：用户名/手机/邮箱三种注册方式、OAuth 回跳补全、图片验证码、
 * 邮箱/手机强制验证（注册后待激活提示）。
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import type { AuthCategory, LoginConfig, LoginResult } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import CaptchaField, { useCaptcha } from '@/components/CaptchaField';
import { useT } from '@/stores/app';
import { extractCaptcha } from '@/lib/sse';
import { revokeRefreshSession } from '@/lib/tokenRefresh';
import { toast } from '@/lib/toast';
import api from '@/api';

export default function Register() {
  const navigate = useNavigate();
  const t = useT();
  const [params] = useSearchParams();
  const oauthToken = params.get('oauthToken') || '';
  const tenant = params.get('tenant') ?? params.get('tenantCode') ?? params.get('code') ?? undefined;

  const [config, setConfig] = useState<LoginConfig | null>(null);
  const [tab, setTab] = useState<'password' | 'mobile' | 'mail'>('password');
  const [sending, setSending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<LoginResult | null>(null);
  const [captchaCode, setCaptchaCode] = useState('');
  const [form, setForm] = useState({
    username: '',
    email: '',
    mobile: '',
    emailCodeTarget: '',
    code: '',
    password: '',
    confirmPassword: '',
  });

  const captcha = useCaptcha();
  const oauthMode = !!oauthToken;
  const enableSmsRegister = useMemo(() => config?.register?.sms === true, [config]);
  const enableMailRegister = useMemo(() => config?.register?.mail === true, [config]);
  const captchaRequired = config?.register?.captcha === true || !!captcha.captcha;
  const requireMail = config?.register?.requireMailVerify === true;
  const requireMobile = config?.register?.requireMobileVerify === true;

  useEffect(() => {
    api.user.getLoginConfig(tenant).then((res) => {
      setConfig(res.data);
      if (res.data?.register?.captcha) void captcha.refresh();
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant]);

  useEffect(() => {
    if (!oauthToken) return;
    api.user.getOAuthPendingInfo(oauthToken).then((res) => {
      setForm((f) => ({
        ...f,
        username: res.data?.username || f.username,
        email: res.data?.email || f.email,
        mobile: res.data?.mobile || f.mobile,
      }));
    }).catch(() => setError(t('OAuth 预填信息已过期，请重新发起登录')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oauthToken]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((v) => (v <= 1 ? 0 : v - 1)), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const sendCode = async (channel: 'Sms' | 'Mail') => {
    const username = channel === 'Sms' ? form.mobile : form.emailCodeTarget;
    if (!username) { setError(channel === 'Sms' ? t('请输入手机号') : t('请输入邮箱地址')); return; }
    setSending(true);
    setError('');
    try {
      await api.user.sendCode({
        channel,
        username,
        action: 'register',
        captchaId: captcha.captcha?.captchaId,
        captchaCode,
      });
      setCountdown(60);
      toast.success(t('已向 {0} 发送验证码', username));
    } catch (err) {
      const captchaData = extractCaptcha((err as { response?: unknown })?.response);
      if (captchaData) {
        captcha.setCaptcha(captchaData);
        setCaptchaCode('');
      }
      setError((err as Error)?.message ?? t('发送失败'));
    } finally {
      setSending(false);
    }
  };

  const submit = async () => {
    if (!form.password || !form.confirmPassword) { setError(t('请输入密码和确认密码')); return; }
    if (form.password !== form.confirmPassword) { setError(t('两次密码不一致')); return; }
    if (form.password.length < 6) { setError(t('密码至少6位')); return; }
    if (tab === 'mobile' && (!form.mobile || !form.code)) { setError(t('请填写手机号和验证码')); return; }
    if (tab === 'mail' && (!form.emailCodeTarget || !form.code)) { setError(t('请填写邮箱和验证码')); return; }
    if (captchaRequired && !captchaCode) { setError(t('请输入图片验证码')); return; }
    if (requireMail && !form.email && tab === 'password') { setError(t('请输入邮箱地址')); return; }
    if (requireMobile && !form.mobile && tab === 'password') { setError(t('请输入手机号')); return; }

    const payload = oauthMode
      ? { category: 'oauth' as AuthCategory, oauthToken, username: form.username, email: form.email, password: form.password, confirmPassword: form.confirmPassword }
      : tab === 'mobile'
        ? { category: 'mobile' as AuthCategory, username: form.username || form.mobile, mobile: form.mobile, email: form.email, code: form.code, password: form.password, confirmPassword: form.confirmPassword }
        : tab === 'mail'
          ? { category: 'mail' as AuthCategory, username: form.username || form.emailCodeTarget, email: form.emailCodeTarget, code: form.code, password: form.password, confirmPassword: form.confirmPassword }
          : { category: '' as AuthCategory, username: form.username, email: form.email, mobile: form.mobile, password: form.password, confirmPassword: form.confirmPassword };

    setLoading(true);
    setError('');
    try {
      const res = await api.user.register({
        ...payload,
        captchaId: captcha.captcha?.captchaId,
        captchaCode,
      });
      if (res.data?.pendingActivation) {
        setPending(res.data);
        return;
      }
      const token = res.data?.accessToken;
      if (token) {
        api.tokenManager.setToken(token);
        // 注册自动登录没有勾选「记住我」，不继承上一账号的刷新会话
        revokeRefreshSession();
        navigate('/', { replace: true });
        return;
      }
      navigate('/login', { replace: true });
    } catch (err) {
      const captchaData = extractCaptcha((err as { response?: unknown })?.response);
      if (captchaData) {
        captcha.setCaptcha(captchaData);
        setCaptchaCode('');
      }
      setError((err as Error)?.message ?? '注册失败');
    } finally {
      setLoading(false);
    }
  };

  if (pending) {
    const channels = pending.channels?.length ? pending.channels.join('/') : '邮箱/手机';
    const targets = pending.targets?.length ? `（${pending.targets.join('、')}）` : '';
    return (
      <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-500 to-purple-600 p-4">
        <div className="w-full max-w-sm rounded-lg border bg-card p-8 text-center shadow-xl">
          <MailCheck className="mx-auto mb-3 h-12 w-12 text-green-600" />
          <h1 className="mb-2 text-xl font-bold">{t('注册成功，请激活账号')}</h1>
          <p className="mb-4 text-sm text-muted-foreground">
            {t('激活邮件/短信已发送至 {0}{1}，完成验证后即可登录', channels, targets)}
          </p>
          <Button className="w-full" onClick={() => navigate('/login', { replace: true })}>{t('去登录')}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-500 to-purple-600 p-4">
      <div className="w-full max-w-sm rounded-lg border bg-card p-8 shadow-xl">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-bold text-card-foreground">{t('注册账号')}</h1>
        </div>

        {error && <div className="mb-4 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive" data-testid="register-error">{error}</div>}

        {!oauthMode && (
          <div className="mb-4 flex rounded-lg bg-muted p-1">
            <button type="button" className={`flex-1 rounded-md px-3 py-1.5 text-sm ${tab === 'password' ? 'bg-background shadow' : ''}`} onClick={() => setTab('password')}>{t('账号')}</button>
            {enableSmsRegister && <button type="button" className={`flex-1 rounded-md px-3 py-1.5 text-sm ${tab === 'mobile' ? 'bg-background shadow' : ''}`} onClick={() => setTab('mobile')}>{t('手机')}</button>}
            {enableMailRegister && <button type="button" className={`flex-1 rounded-md px-3 py-1.5 text-sm ${tab === 'mail' ? 'bg-background shadow' : ''}`} onClick={() => setTab('mail')}>{t('邮箱')}</button>}
          </div>
        )}

        <div className="space-y-4">
          {(tab === 'password' || oauthMode) && (
            <div className="space-y-2">
              <Label>{t('用户名')}</Label>
              <Input data-testid="register-username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} readOnly={oauthMode} placeholder={t('请输入用户名')} />
            </div>
          )}

          {(tab === 'password' || tab === 'mail' || oauthMode) && (
            <div className="space-y-2">
              <Label>{t('邮箱')}{requireMail ? ' *' : ''}</Label>
              <Input type="email" data-testid="register-email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder={t('请输入邮箱地址')} />
            </div>
          )}

          {tab === 'mobile' && (
            <div className="space-y-2">
              <Label>{t('手机号')}</Label>
              <div className="flex gap-2">
                <Input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder={t('请输入手机号')} />
                <Button variant="outline" disabled={countdown > 0 || sending} onClick={() => void sendCode('Sms')}>{countdown > 0 ? `${countdown}s` : t('发送验证码')}</Button>
              </div>
            </div>
          )}

          {tab === 'mail' && (
            <div className="space-y-2">
              <Label>{t('邮箱地址')}</Label>
              <div className="flex gap-2">
                <Input type="email" value={form.emailCodeTarget} onChange={(e) => setForm({ ...form, emailCodeTarget: e.target.value })} placeholder={t('请输入邮箱地址')} />
                <Button variant="outline" disabled={countdown > 0 || sending} onClick={() => void sendCode('Mail')}>{countdown > 0 ? `${countdown}s` : t('发送验证码')}</Button>
              </div>
            </div>
          )}

          {(tab === 'mobile' || tab === 'mail') && (
            <div className="space-y-2">
              <Label>{t('验证码')}</Label>
              <Input data-testid="register-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder={t('请输入验证码')} />
            </div>
          )}

          {captchaRequired && (
            <CaptchaField
              captcha={captcha.captcha}
              value={captchaCode}
              onChange={setCaptchaCode}
              onRefresh={() => { void captcha.refresh(); setCaptchaCode(''); }}
            />
          )}

          <div className="space-y-2">
            <Label>{t('密码')}</Label>
            <Input type="password" data-testid="register-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={t('请输入密码')} autoComplete="new-password" />
          </div>

          <div className="space-y-2">
            <Label>{t('确认密码')}</Label>
            <Input type="password" data-testid="register-confirm" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} placeholder={t('确认密码')} autoComplete="new-password" />
          </div>

          <Button className="w-full" disabled={loading} data-testid="register-submit" onClick={() => void submit()}>
            {loading ? t('提交中...') : oauthMode ? t('完成绑定并登录') : t('立即注册')}
          </Button>
        </div>

        <p className="mt-4 text-center text-sm text-muted-foreground">
          {t('已有账号？')}{' '}
          <button className="text-primary underline-offset-4 hover:underline" onClick={() => navigate('/login')}>{t('去登录')}</button>
        </p>
      </div>
    </div>
  );
}
