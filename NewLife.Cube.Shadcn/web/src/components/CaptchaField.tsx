/**
 * 图片验证码（算数题 SVG）
 *
 * 后端 GET /Auth/Captcha 返回 captchaId 与 SVG 文本；
 * 当登录/注册/发码被风控要求验证码（业务码 -6）或配置项开启时使用。
 */
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Input } from '@/components/ui/input';
import api from '@/api';

export interface CaptchaState {
  captchaId: string;
  image: string;
}

/** 获取与刷新图片验证码 */
export function useCaptcha(autoLoad = false) {
  const [captcha, setCaptcha] = useState<CaptchaState | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.user.getCaptcha();
      if (res.data?.captchaId) setCaptcha(res.data);
    } catch {
      setCaptcha(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (autoLoad) void refresh();
  }, [autoLoad, refresh]);

  return { captcha, loading, refresh, setCaptcha };
}

interface CaptchaFieldProps {
  captcha: CaptchaState | null;
  value: string;
  onChange: (value: string) => void;
  onRefresh: () => void;
  label?: string;
}

/** 验证码输入 + 图片 */
export default function CaptchaField({ captcha, value, onChange, onRefresh, label }: CaptchaFieldProps) {
  return (
    <div className="space-y-2">
      <label className="text-sm font-medium">{label ?? '图片验证码'}</label>
      <div className="flex gap-2">
        <Input
          data-testid="captcha-input"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="请输入图片验证码"
          autoComplete="off"
        />
        <button
          type="button"
          title="看不清？换一张"
          className="flex h-9 w-28 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-white"
          onClick={onRefresh}
        >
          {captcha?.image ? (
            <span className="captcha-svg h-full w-full" dangerouslySetInnerHTML={{ __html: captcha.image }} />
          ) : (
            <RefreshCw className="h-4 w-4 animate-spin text-muted-foreground" />
          )}
        </button>
      </div>
    </div>
  );
}
