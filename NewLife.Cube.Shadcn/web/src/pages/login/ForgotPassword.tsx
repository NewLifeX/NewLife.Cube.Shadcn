/**
 * 忘记密码（短信/邮件验证码重置）
 *
 * 第一步发送验证码（支持图片验证码防轰炸），第二步验证并设置新密码。
 * 新密码经 RSA Challenge 加密后提交（api.user.resetPassword 内部处理）。
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import CaptchaField, { useCaptcha } from '@/components/CaptchaField';
import { useT } from '@/stores/app';
import { extractCaptcha } from '@/lib/sse';
import { toast } from '@/lib/toast';
import api from '@/api';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const t = useT();

  const [step, setStep] = useState<'input' | 'verify'>('input');
  const [username, setUsername] = useState('');
  const [channel, setChannel] = useState<'Sms' | 'Mail'>('Sms');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sending, setSending] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState('');
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captchaCode, setCaptchaCode] = useState('');
  const captcha = useCaptcha();

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((v) => (v <= 1 ? 0 : v - 1)), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const sendCode = async (withCaptcha: boolean) => {
    if (!username) { setError(t('请输入手机号或邮箱')); return; }
    if (captchaRequired && !captchaCode) { setError(t('请输入图片验证码')); return; }
    setSending(true);
    setError('');
    try {
      await api.user.sendCode({
        channel,
        username,
        action: 'reset',
        captchaId: captcha.captcha?.captchaId,
        captchaCode,
      });
      if (!withCaptcha) setStep('verify');
      setCountdown(60);
    } catch (err) {
      const data = extractCaptcha((err as { response?: unknown })?.response);
      if (data) {
        captcha.setCaptcha(data);
        setCaptchaRequired(true);
        setCaptchaCode('');
      }
      setError((err as Error)?.message ?? t('发送失败'));
    } finally {
      setSending(false);
    }
  };

  const confirmReset = async () => {
    if (!code) { setError(t('请输入验证码')); return; }
    if (!newPassword) { setError(t('请输入新密码')); return; }
    if (newPassword.length < 6) { setError(t('密码至少6位')); return; }
    if (newPassword !== confirmPassword) { setError(t('两次密码不一致')); return; }
    setSubmitting(true);
    setError('');
    try {
      await api.user.resetPassword({ username, code, newPassword, confirmPassword });
      toast.success(t('密码修改成功'));
      navigate('/login');
    } catch (err) {
      setError((err as Error)?.message ?? t('重置失败，请重试'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-500 to-purple-600 p-4">
      <div className="w-full max-w-sm rounded-lg border bg-card p-8 shadow-xl">
        <h1 className="mb-6 text-center text-2xl font-bold text-card-foreground">{t('重置密码')}</h1>

        {error && <div className="mb-4 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

        {step === 'input' ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">{t('手机号或邮箱')}</Label>
              <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t('请输入手机号或邮箱')} />
            </div>
            <div className="space-y-2">
              <Label>{t('验证渠道')}</Label>
              <div className="flex gap-2">
                {(['Sms', 'Mail'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`flex-1 rounded-md border px-3 py-2 text-sm transition-all ${channel === c ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background text-foreground hover:bg-accent'}`}
                    onClick={() => setChannel(c)}
                  >
                    {c === 'Sms' ? t('短信') : t('邮箱')}
                  </button>
                ))}
              </div>
            </div>
            {captchaRequired && (
              <CaptchaField captcha={captcha.captcha} value={captchaCode} onChange={setCaptchaCode} onRefresh={() => { void captcha.refresh(); setCaptchaCode(''); }} />
            )}
            <Button className="w-full" onClick={() => void sendCode(false)} disabled={sending}>{sending ? t('发送中...') : t('发送验证码')}</Button>
            <p className="text-center text-sm">
              <button className="text-primary underline-offset-4 hover:underline" onClick={() => navigate('/login')}>{t('返回登录')}</button>
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="code">{t('验证码')}</Label>
              <div className="flex gap-2">
                <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('请输入验证码')} className="flex-1" />
                <Button variant="outline" onClick={() => void sendCode(true)} disabled={countdown > 0 || sending} className="shrink-0">
                  {countdown > 0 ? `${countdown}s` : t('重新发送')}
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="newPwd">{t('新密码')}</Label>
              <Input id="newPwd" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder={t('请输入新密码（≥6位）')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPwd">{t('确认密码')}</Label>
              <Input id="confirmPwd" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder={t('确认密码')} />
            </div>
            {captchaRequired && (
              <CaptchaField captcha={captcha.captcha} value={captchaCode} onChange={setCaptchaCode} onRefresh={() => { void captcha.refresh(); setCaptchaCode(''); }} />
            )}
            <Button className="w-full" onClick={() => void confirmReset()} disabled={submitting}>{submitting ? t('重置中...') : t('确认重置')}</Button>
            <p className="space-x-4 text-center text-sm">
              <button className="text-muted-foreground underline-offset-4 hover:underline" onClick={() => setStep('input')}>{t('上一步')}</button>
              <button className="text-primary underline-offset-4 hover:underline" onClick={() => navigate('/login')}>{t('返回登录')}</button>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
