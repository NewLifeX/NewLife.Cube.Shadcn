/**
 * 账号激活页
 *
 * 两种入口：
 * 1. 激活邮件链接 `/activate?token=xxx&account=xxx` → 自动调用 activateByLink；
 * 2. 手动输入手机/邮箱与验证码 → activateByCode。
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BadgeCheck, MailWarning } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useT } from '@/stores/app';
import { toast } from '@/lib/toast';
import api from '@/api';

export default function Activate() {
  const navigate = useNavigate();
  const t = useT();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const account = params.get('account') ?? '';

  const [status, setStatus] = useState<'loading' | 'success' | 'manual' | 'error'>(token && account ? 'loading' : 'manual');
  const [message, setMessage] = useState('');
  const [channel, setChannel] = useState<'Mail' | 'Sms'>('Mail');
  const [manualAccount, setManualAccount] = useState(account);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const ranRef = useRef(false);

  useEffect(() => {
    if (!token || !account || ranRef.current) return;
    ranRef.current = true;
    api.user.activateByLink(token, account)
      .then((res) => {
        if (res.data?.activated) {
          setStatus('success');
          toast.success(t('激活成功'));
        } else {
          setStatus('error');
          setMessage(t('激活链接无效或已过期'));
        }
      })
      .catch((err: Error) => {
        setStatus('error');
        setMessage(err?.message || t('激活链接无效或已过期'));
      });
  }, [token, account, t]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => setCountdown((v) => (v <= 1 ? 0 : v - 1)), 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const sendCode = async () => {
    if (!manualAccount) { setMessage(t('请输入手机号或邮箱')); return; }
    try {
      await api.user.sendActivateCode(channel, manualAccount);
      setCountdown(60);
      toast.success(t('已向 {0} 发送验证码', manualAccount));
    } catch (err) {
      setMessage((err as Error)?.message || t('发送失败'));
    }
  };

  const submitCode = async () => {
    if (!manualAccount || !code) { setMessage(t('请输入验证码')); return; }
    setSubmitting(true);
    setMessage('');
    try {
      const res = await api.user.activateByCode({ channel, account: manualAccount, code });
      if (res.data?.activated) {
        setStatus('success');
        toast.success(t('激活成功'));
      } else {
        setMessage(t('激活失败'));
      }
    } catch (err) {
      setMessage((err as Error)?.message || t('激活失败'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-500 to-purple-600 p-4">
      <div className="w-full max-w-sm rounded-lg border bg-card p-8 text-center shadow-xl">
        {status === 'loading' && (
          <>
            <MailWarning className="mx-auto mb-3 h-12 w-12 animate-pulse text-primary" />
            <p className="text-sm text-muted-foreground">{t('正在激活账号…')}</p>
          </>
        )}

        {status === 'success' && (
          <>
            <BadgeCheck className="mx-auto mb-3 h-12 w-12 text-green-600" />
            <h1 className="mb-2 text-xl font-bold">{t('激活成功')}</h1>
            <p className="mb-4 text-sm text-muted-foreground">{t('账号已激活，请登录')}</p>
            <Button className="w-full" onClick={() => navigate('/login', { replace: true })}>{t('返回登录页')}</Button>
          </>
        )}

        {(status === 'manual' || status === 'error') && (
          <>
            <MailWarning className="mx-auto mb-3 h-12 w-12 text-amber-500" />
            <h1 className="mb-2 text-xl font-bold">{t('邮箱激活')}</h1>
            {message && <div className="mb-3 rounded-md border border-destructive/50 bg-destructive/10 p-2 text-sm text-destructive">{message}</div>}
            <div className="space-y-3 text-left">
              <div className="space-y-1">
                <Label>{t('验证渠道')}</Label>
                <select
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as 'Mail' | 'Sms')}
                >
                  <option value="Mail">{t('邮箱')}</option>
                  <option value="Sms">{t('手机')}</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>{t('手机号或邮箱')}</Label>
                <Input value={manualAccount} onChange={(e) => setManualAccount(e.target.value)} placeholder={t('请输入手机号或邮箱')} />
              </div>
              <div className="space-y-1">
                <Label>{t('验证码')}</Label>
                <div className="flex gap-2">
                  <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={t('请输入验证码')} />
                  <Button variant="outline" disabled={countdown > 0} onClick={() => void sendCode()}>
                    {countdown > 0 ? `${countdown}s` : t('获取验证码')}
                  </Button>
                </div>
              </div>
              <Button className="w-full" disabled={submitting} onClick={() => void submitCode()}>
                {submitting ? t('提交中...') : t('激活账号')}
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => navigate('/login')}>{t('返回登录页')}</Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
