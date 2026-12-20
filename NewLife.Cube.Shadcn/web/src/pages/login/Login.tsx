/**
 * 登录页
 *
 * 覆盖：密码登录（RSA Challenge 加密，由 AuthLogic 处理）、图片验证码、记住登录、
 * 短信/邮箱验证码登录、MFA 二步验证、OAuth 第三方登录、多租户参数、
 * 注册/忘记密码入口、未激活账号重发激活。
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, Boxes, KeyRound, ListTree, ShieldCheck } from 'lucide-react';
import { ApiError, type LoginConfig, type LoginResult, type SiteConfig } from '@newlifex/cube';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import CaptchaField, { useCaptcha } from '@/components/CaptchaField';
import { useUserStore } from '@/stores/user';
import { useAppStore, useT } from '@/stores/app';
import { extractCaptcha, extractMfaToken } from '@/lib/sse';
import { toast } from '@/lib/toast';
import { getRememberLogin, rememberLoginSession } from '@/lib/tokenRefresh';
import api from '@/api';

type Tab = 'password' | 'sms' | 'email';

interface AuthErrorState {
  message: string;
  mfaToken: string;
  captcha: { captchaId: string; image: string } | null;
  notActivated: boolean;
}

/** 解析登录异常：MFA、风控验证码、账号未激活 */
function parseAuthError(error: unknown): AuthErrorState {
  const message = (error as Error)?.message ?? '登录失败';
  const response = error instanceof ApiError ? error.response : undefined;
  return {
    message,
    mfaToken: extractMfaToken(message, response),
    captcha: extractCaptcha(response),
    notActivated: /未激活|not activated/i.test(message),
  };
}

export default function Login() {
  const navigate = useNavigate();
  const t = useT();
  const [params] = useSearchParams();
  const login = useUserStore((s) => s.login);
  const loginByCode = useUserStore((s) => s.loginByCode);
  const setSite = useAppStore((s) => s.setSite);
  // 登录链接可用 ?tenant={id|code|name} 指定租户，透传给站点配置与登录能力接口
  const tenant = params.get('tenant') ?? params.get('tenantCode') ?? params.get('code') ?? undefined;
  const redirect = params.get('redirect') ?? params.get('r') ?? '/';

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(() => getRememberLogin());
  const [smsUsername, setSmsUsername] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [mailUsername, setMailUsername] = useState('');
  const [mailCode, setMailCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [codeLoading, setCodeLoading] = useState(false);
  const [mailLoading, setMailLoading] = useState(false);
  const [smsCountdown, setSmsCountdown] = useState(0);
  const [mailCountdown, setMailCountdown] = useState(0);
  const [error, setError] = useState('');
  const [config, setConfig] = useState<LoginConfig | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('password');
  const [captchaCode, setCaptchaCode] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaLoading, setMfaLoading] = useState(false);
  const [notActivated, setNotActivated] = useState(false);
  const [activateChannel, setActivateChannel] = useState<'Mail' | 'Sms'>('Mail');
  const [activateAccount, setActivateAccount] = useState('');
  const [activating, setActivating] = useState(false);

  const captcha = useCaptcha();
  const captchaRequired = config?.login?.captcha === true || !!captcha.captcha;

  useEffect(() => {
    api.user.getLoginConfig(tenant)
      .then((res) => {
        setConfig(res.data);
        if (res.data?.login?.password === false) {
          if (res.data.login.sms) setActiveTab('sms');
          else if (res.data.login.mail) setActiveTab('email');
        }
        if (res.data?.login?.captcha) void captcha.refresh();
      })
      .catch(() => {});
    // 品牌、版权、备案等站点信息由匿名接口提供，失败时回退内置默认
    api.site.getSite(tenant).then((res) => {
      setSiteConfig(res.data);
      if (res.data) setSite(res.data);
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant]);

  useEffect(() => {
    if (smsCountdown <= 0) return;
    const timer = setInterval(() => setSmsCountdown((v) => (v <= 1 ? 0 : v - 1)), 1000);
    return () => clearInterval(timer);
  }, [smsCountdown]);

  useEffect(() => {
    if (mailCountdown <= 0) return;
    const timer = setInterval(() => setMailCountdown((v) => (v <= 1 ? 0 : v - 1)), 1000);
    return () => clearInterval(timer);
  }, [mailCountdown]);

  const applyAuthError = useCallback((err: unknown) => {
    const parsed = parseAuthError(err);
    setError(parsed.message);
    setNotActivated(parsed.notActivated);
    if (parsed.mfaToken) {
      setMfaToken(parsed.mfaToken);
      setMfaCode('');
    }
    if (parsed.captcha) {
      captcha.setCaptcha(parsed.captcha);
      setCaptchaCode('');
    }
  }, [captcha]);

  /** 登录成功后的跳转（含待激活提示） */
  const finishLogin = useCallback(
    (result: LoginResult | undefined) => {
      if (result?.pendingActivation) {
        setNotActivated(true);
        setActivateAccount(username || smsUsername || mailUsername);
        setError(result.channels?.length ? `账号尚未激活，请先完成 ${result.channels.join('/')} 验证` : '账号尚未激活，请先完成邮箱/手机验证');
        return;
      }
      if (result?.accessToken) {
        navigate(redirect, { replace: true });
      }
    },
    [navigate, redirect, username, smsUsername, mailUsername],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username || !password) { setError('请输入用户名和密码'); return; }
    if (captchaRequired && !captchaCode) { setError('请输入图片验证码'); return; }
    setLoading(true);
    setError('');
    setNotActivated(false);
    try {
      const res = await login(username, password, {
        captchaId: captcha.captcha?.captchaId,
        captchaCode,
        remember,
      });
      finishLogin(res.data);
    } catch (err) {
      applyAuthError(err);
    } finally {
      setLoading(false);
    }
  };

  const handleMfaVerify = async () => {
    if (!mfaCode) { setError('请输入验证码'); return; }
    setMfaLoading(true);
    setError('');
    try {
      const res = await api.user.mfaVerify({ mfaToken, code: mfaCode });
      if (res.data?.accessToken) {
        api.tokenManager.setToken(res.data.accessToken, res.data.expireIn);
        rememberLoginSession(remember, username, res.data.refreshToken);
        setMfaToken('');
        navigate(redirect, { replace: true });
      }
    } catch (err) {
      setError((err as Error)?.message || '验证码错误，请重试');
    } finally {
      setMfaLoading(false);
    }
  };

  const startCountdown = (channel: 'sms' | 'mail') => {
    (channel === 'sms' ? setSmsCountdown : setMailCountdown)(60);
  };

  const handleSendCode = async (channel: 'Sms' | 'Mail') => {
    const name = channel === 'Sms' ? smsUsername : mailUsername;
    if (!name) { setError(channel === 'Sms' ? '请输入手机号' : '请输入邮箱地址'); return; }
    if (config?.login?.sendCode && !captcha.captcha) void captcha.refresh();
    setError('');
    try {
      await api.user.sendCode({
        channel,
        username: name,
        action: 'login',
        captchaId: captcha.captcha?.captchaId,
        captchaCode,
      });
      startCountdown(channel === 'Sms' ? 'sms' : 'mail');
      toast.success(t('已向 {0} 发送验证码', name));
    } catch (err) {
      applyAuthError(err);
    }
  };

  const handleCodeLogin = async (category: 'mobile' | 'mail') => {
    const name = category === 'mobile' ? smsUsername : mailUsername;
    const code = category === 'mobile' ? smsCode : mailCode;
    if (!name) { setError(category === 'mobile' ? '请输入手机号' : '请输入邮箱地址'); return; }
    if (!code) { setError('请输入验证码'); return; }
    (category === 'mobile' ? setCodeLoading : setMailLoading)(true);
    setError('');
    setNotActivated(false);
    try {
      const res = await loginByCode(name, code, category === 'mobile' ? 'mobile' : 'mail', { remember: true });
      finishLogin(res.data);
    } catch (err) {
      applyAuthError(err);
    } finally {
      (category === 'mobile' ? setCodeLoading : setMailLoading)(false);
    }
  };

  const handleResendActivation = async () => {
    const account = activateAccount || username;
    if (!account) { setError('请输入手机号或邮箱'); return; }
    setActivating(true);
    try {
      const res = await api.user.sendActivateCode(activateChannel, account);
      toast.success(t('已向 {0} 发送验证码', res.data?.target ?? account));
    } catch (err) {
      setError((err as Error)?.message || '发送失败');
    } finally {
      setActivating(false);
    }
  };

  const logoSrc = siteConfig?.logo || '';
  const showPassword = config?.login?.password !== false;
  const showSms = !!config?.login?.sms;
  const showMail = !!config?.login?.mail;
  const oauthProviders = config?.oauth ?? [];
  /** SSO/OIDC/CAS 供应商单列入口 */
  const ssoProviders = oauthProviders.filter((p) => /sso|oidc|cas|saml/i.test(`${p.name} ${p.nickName ?? ''}`));
  const thirdPartyProviders = oauthProviders.filter((p) => !ssoProviders.includes(p));  const allowRegister = config?.register?.enabled === true;
  const forgotEnabled = config?.login?.sms === true || config?.login?.mail === true;
  const hasTabs = useMemo(
    () => (showPassword ? 1 : 0) + (showSms ? 1 : 0) + (showMail ? 1 : 0) > 1,
    [showPassword, showSms, showMail],
  );

  const goOAuth = (provider: string) => {
    const target = redirect.startsWith('http') ? redirect : `${window.location.origin}${redirect}`;
    window.location.href = `/Sso/Login/${provider}?source=front-end&redirect_uri=${encodeURIComponent(target)}`;
  };

  // 多租户：后端已用 EnableTenant && LoginShowTenant 合成该开关，解析到租户时提示
  // 共享包 LoginConfig 类型尚未含租户字段，按后端契约断言
  const tenantCfg = config as (typeof config & { loginShowTenant?: boolean; tenantName?: string | null }) | null;
  const tenantTip = tenantCfg?.loginShowTenant && tenantCfg.tenantName
    ? t('正在登录：{{name}}', { name: tenantCfg.tenantName })
    : '';
  const tenantBox = tenantTip ? (
    <div className="mb-4 rounded-md border border-border bg-muted/40 p-3 text-sm" data-testid="login-tenant">
      {tenantTip}
    </div>
  ) : null;

  const errorBox = error ? (
    <div className="mb-4 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive" data-testid="login-error">
      {error}
    </div>
  ) : null;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {/* 品牌栏：站点标识（对齐设计稿登录页左上新生命魔方） */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-5 lg:px-8">
        <div className="flex min-w-0 items-center gap-3">
          {logoSrc ? (
            <img src={logoSrc} alt="" className="h-10 w-10 rounded-xl object-contain" />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
              <Boxes className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight">{siteConfig?.name ?? '魔方管理平台'}</p>
            <p className="truncate text-xs text-muted-foreground">{t('Shadcn SPA 皮肤 · React 19')}</p>
          </div>
        </div>
        <span className="hidden rounded-md border px-2 py-0.5 text-xs text-muted-foreground sm:inline-block">v6.17</span>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-8 px-4 pb-10 lg:grid-cols-2 lg:px-8">
        {/* 品牌面板（桌面端；设计稿左侧浅色渐变主视觉） */}
        <section className="relative hidden h-full min-h-[560px] flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br from-slate-50 via-white to-slate-100 p-10 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 lg:flex">
          <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full border border-border/60" />
          <div className="space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full border bg-background/70 px-3 py-1 text-xs text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('第三代 SPA 皮肤 · Shadcn 中性质感')}
            </span>
            <h2 className="max-w-md text-3xl font-bold leading-tight tracking-tight">
              {t('把后台管理，做得像产品一样干净。')}
            </h2>
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
              {t('统一身份、字段元数据驱动、多租户与 11 语言，开箱即用的 .NET 管理后台。')}
            </p>
            <ul className="space-y-3 text-sm">
              {[
                { icon: ShieldCheck, text: t('权限位细到动作，菜单与按钮同步收敛') },
                { icon: ListTree, text: t('列表、表单、搜索由后端 /meta 一次下发') },
                { icon: Activity, text: t('工作台监控、AI 诊断与 SSE 通知开箱可用') },
              ].map((item) => (
                <li key={item.text} className="flex items-start gap-2.5">
                  <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="text-muted-foreground">{item.text}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {[
              { value: '24', label: t('实体模块') },
              { value: '99.98%', label: t('近 30 天可用率') },
              { value: '11', label: t('界面语言') },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border bg-background/80 p-4">
                <p className="text-2xl font-bold leading-tight">{item.value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{item.label}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="flex justify-center">
      <div className="w-full max-w-sm rounded-lg border bg-card p-8 shadow-sm">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-card-foreground">{t('登录魔方管理平台')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {siteConfig?.loginTip || t('使用组织账号继续，或切换到短信 / 邮箱验证码')}
          </p>
        </div>

        {tenantBox}
        
        {errorBox}

        {hasTabs ? (
          <div>
            <div className="mb-4 flex rounded-lg bg-muted p-1">
              {showPassword && (
                <button type="button"
                  className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-all ${activeTab === 'password' ? 'bg-background text-foreground shadow' : 'text-muted-foreground hover:text-foreground'}`}
                  onClick={() => setActiveTab('password')}>{t('密码登录')}</button>
              )}
              {showSms && (
                <button type="button"
                  className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-all ${activeTab === 'sms' ? 'bg-background text-foreground shadow' : 'text-muted-foreground hover:text-foreground'}`}
                  onClick={() => setActiveTab('sms')}>{t('手机验证码')}</button>
              )}
              {showMail && (
                <button type="button"
                  className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-all ${activeTab === 'email' ? 'bg-background text-foreground shadow' : 'text-muted-foreground hover:text-foreground'}`}
                  onClick={() => setActiveTab('email')}>{t('邮箱验证码')}</button>
              )}
            </div>

            {activeTab === 'password' && showPassword && (
              <form onSubmit={handleSubmit} className="space-y-4" data-testid="login-form">
                <div className="space-y-2">
                  <Label htmlFor="username">{t('用户名')}</Label>
                  <Input id="username" name="username" autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t('请输入用户名')} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password">{t('密码')}</Label>
                  <Input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('请输入密码')} />
                </div>
                {captchaRequired && (
                  <CaptchaField
                    captcha={captcha.captcha}
                    value={captchaCode}
                    onChange={setCaptchaCode}
                    onRefresh={() => { void captcha.refresh(); setCaptchaCode(''); }}
                  />
                )}
                <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
                  <Checkbox
                    checked={remember}
                    onCheckedChange={(v) => setRemember(v === true)}
                    aria-label={t('记住我')}
                    data-testid="remember-login"
                  />
                  {t('记住我')}
                </label>
                <Button type="submit" className="w-full" disabled={loading} data-testid="login-submit">
                  {loading ? t('登录中...') : t('登 录')}
                </Button>
              </form>
            )}

            {activeTab === 'sms' && showSms && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>{t('手机号')}</Label>
                  <Input value={smsUsername} onChange={(e) => setSmsUsername(e.target.value)} placeholder={t('请输入手机号')} autoComplete="tel" />
                </div>
                <div className="space-y-2">
                  <Label>{t('验证码')}</Label>
                  <div className="flex gap-2">
                    <Input value={smsCode} onChange={(e) => setSmsCode(e.target.value)} placeholder={t('请输入验证码')} inputMode="numeric" />
                    <Button type="button" variant="outline" disabled={smsCountdown > 0} onClick={() => void handleSendCode('Sms')}>
                      {smsCountdown > 0 ? `${smsCountdown}s` : t('获取验证码')}
                    </Button>
                  </div>
                </div>
                <Button className="w-full" disabled={codeLoading} onClick={() => void handleCodeLogin('mobile')}>
                  {codeLoading ? t('登录中...') : t('登 录')}
                </Button>
              </div>
            )}

            {activeTab === 'email' && showMail && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>{t('邮箱地址')}</Label>
                  <Input type="email" value={mailUsername} onChange={(e) => setMailUsername(e.target.value)} placeholder={t('请输入邮箱地址')} autoComplete="email" />
                </div>
                <div className="space-y-2">
                  <Label>{t('验证码')}</Label>
                  <div className="flex gap-2">
                    <Input value={mailCode} onChange={(e) => setMailCode(e.target.value)} placeholder={t('请输入验证码')} inputMode="numeric" />
                    <Button type="button" variant="outline" disabled={mailCountdown > 0} onClick={() => void handleSendCode('Mail')}>
                      {mailCountdown > 0 ? `${mailCountdown}s` : t('获取验证码')}
                    </Button>
                  </div>
                </div>
                <Button className="w-full" disabled={mailLoading} onClick={() => void handleCodeLogin('mail')}>
                  {mailLoading ? t('登录中...') : t('登 录')}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" data-testid="login-form">
            <div className="space-y-2">
              <Label htmlFor="username">{t('用户名')}</Label>
              <Input id="username" name="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t('请输入用户名')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">{t('密码')}</Label>
              <Input id="password" name="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('请输入密码')} />
            </div>
            {captchaRequired && (
              <CaptchaField
                captcha={captcha.captcha}
                value={captchaCode}
                onChange={setCaptchaCode}
                onRefresh={() => { void captcha.refresh(); setCaptchaCode(''); }}
              />
            )}
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <Checkbox
                checked={remember}
                onCheckedChange={(v) => setRemember(v === true)}
                aria-label={t('记住我')}
                data-testid="remember-login"
              />
              {t('记住我')}
            </label>
            <Button type="submit" className="w-full" disabled={loading} data-testid="login-submit">
              {loading ? t('登录中...') : t('登 录')}
            </Button>
          </form>
        )}

        {/* 未激活账号：重发激活 */}
        {notActivated && (
          <div className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <p className="mb-2 flex items-center gap-1 font-medium"><ShieldCheck className="h-4 w-4" />{t('账号未激活')}</p>
            <div className="flex gap-2">
              <select
                className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                value={activateChannel}
                onChange={(e) => setActivateChannel(e.target.value as 'Mail' | 'Sms')}
              >
                <option value="Mail">{t('邮箱')}</option>
                <option value="Sms">{t('手机')}</option>
              </select>
              <Input className="h-8" value={activateAccount} onChange={(e) => setActivateAccount(e.target.value)} placeholder={t('手机号或邮箱')} />
              <Button size="sm" variant="outline" disabled={activating} onClick={() => void handleResendActivation()}>
                {t('重新发送激活')}
              </Button>
            </div>
          </div>
        )}

        {/* 单点登录（SSO/OIDC）：与第三方登录同一 /Sso/Login/{name} 端点，按名称区分入口 */}
        {ssoProviders.length ? (
          <>
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">{t('单点登录（SSO）')}</span>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2" data-testid="sso-entry">
              {ssoProviders.map((p) => (
                <Button key={p.name} variant="outline" size="sm" className="gap-2" onClick={() => goOAuth(p.name)} title={p.nickName ?? p.name}>
                  {p.logo ? <img src={p.logo} alt="" className="h-4 w-4 rounded object-contain" /> : <ShieldCheck className="h-4 w-4" />}
                  {p.nickName ?? p.name}
                </Button>
              ))}
            </div>
          </>
        ) : null}

        {/* OAuth 第三方登录 */}
        {thirdPartyProviders.length ? (
          <>
            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">{t('其他登录方式')}</span>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              {thirdPartyProviders.map((p) => (
                <button key={p.name} type="button" className="flex flex-col items-center gap-1" title={p.nickName ?? p.name} onClick={() => goOAuth(p.name)}>
                  {p.logo
                    ? <img src={p.logo} alt="" className="h-9 w-9 rounded-full object-contain" />
                    : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-base font-semibold">
                        {(p.nickName ?? p.name).charAt(0).toUpperCase()}
                      </span>}
                  <span className="max-w-[88px] overflow-hidden text-ellipsis whitespace-nowrap text-xs text-muted-foreground">{p.nickName ?? p.name}</span>
                </button>
              ))}
            </div>
          </>
        ) : null}

        {allowRegister && (
          <p className="mt-4 text-center text-sm text-muted-foreground">
            {t('还没有账号？')}{' '}
            <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => navigate('/register')}>{t('立即注册')}</button>
          </p>
        )}

        {forgotEnabled ? (
          <p className="mt-2 text-center text-sm">
            <button className="text-primary underline-offset-4 hover:underline" onClick={() => navigate('/forgot-password')}>{t('忘记密码？')}</button>
          </p>
        ) : null}

        {(siteConfig?.copyright || siteConfig?.registration) && (
          <div className="mt-4 text-center text-xs text-muted-foreground">
            {siteConfig.copyright && <div dangerouslySetInnerHTML={{ __html: siteConfig.copyright }} />}
            {siteConfig.registration && (
              <a href="https://www.beianx.cn/" target="_blank" rel="noopener noreferrer" className="hover:underline">{siteConfig.registration}</a>
            )}
          </div>
        )}
      </div>
        </section>
      </main>

      {/* MFA 二步验证 */}
      <Dialog open={!!mfaToken} onOpenChange={(open) => { if (!open) setMfaToken(''); }}>
        <DialogContent className="max-w-sm" data-testid="mfa-dialog">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4" />{t('二步验证')}</DialogTitle>
            <DialogDescription>{t('请输入 Authenticator 应用中的 6 位验证码')}</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value)}
            placeholder="123456"
            inputMode="numeric"
            maxLength={8}
            onKeyDown={(e) => { if (e.key === 'Enter') void handleMfaVerify(); }}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setMfaToken('')}>{t('取消')}</Button>
            <Button disabled={mfaLoading} onClick={() => void handleMfaVerify()}>{t('验证并登录')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
