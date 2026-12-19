/**
 * 用户导航 UserNav
 *
 * 本人账户：资料 / 账号安全 / 我的租户（enableTenant 才出现）。
 * 系统管理员查看用户：目标摘要 + 资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录。
 * 其余页面整条不渲染；身份未就绪时只在可能出现导航的路径显示 44px 等高骨架。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  Building2,
  Globe2,
  KeyRound,
  Link2,
  ScrollText,
  ShieldCheck,
  User,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useT } from '@/stores/app';
import { useUserStore } from '@/stores/user';
import { resolveUserNav, shouldShowUserNavSkeleton, type UserNavIcon, type UserNavInput } from '@/lib/userNav';

const ICONS: Record<UserNavIcon, LucideIcon> = {
  user: User,
  shield: ShieldCheck,
  building: Building2,
  link: Link2,
  key: KeyRound,
  globe: Globe2,
  log: ScrollText,
  bell: Bell,
};

export default function UserNav() {
  const location = useLocation();
  const t = useT();
  const userInfo = useUserStore((state) => state.userInfo);

  const query = useMemo(() => {
    const result: Record<string, unknown> = {};
    new URLSearchParams(location.search).forEach((value, key) => {
      const prev = result[key];
      if (prev === undefined) result[key] = value;
      else if (Array.isArray(prev)) prev.push(value);
      else result[key] = [prev, value];
    });
    return result;
  }, [location.search]);

  const input = useMemo<UserNavInput>(
    () => ({
      path: location.pathname,
      query,
      user: userInfo ? { isSystemAdmin: userInfo.isSystemAdmin, enableTenant: userInfo.enableTenant } : null,
    }),
    [location.pathname, query, userInfo],
  );

  const state = useMemo(() => resolveUserNav(input), [input]);
  const skeleton = shouldShowUserNavSkeleton(input);
  const stateKey = state ? `${state.context}:${state.targetId ?? 0}:${state.activeKey}:${state.items.length}` : '';

  const trackRef = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  /** 依据实际滚动位置切换左右渐隐提示；不改变布局宽度 */
  const updateOverflow = useCallback(() => {
    const el = trackRef.current;
    if (!el) {
      setEdges((prev) => (prev.left || prev.right ? { left: false, right: false } : prev));
      return;
    }
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    updateOverflow();
    if (!el) return undefined;
    el.addEventListener('scroll', updateOverflow, { passive: true });
    window.addEventListener('resize', updateOverflow);
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => updateOverflow()) : null;
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', updateOverflow);
      window.removeEventListener('resize', updateOverflow);
      observer?.disconnect();
    };
  }, [stateKey, updateOverflow]);

  if (skeleton) {
    return (
      <nav
        className="cube-user-nav is-loading"
        aria-busy="true"
        aria-label={t('用户导航加载中')}
        data-testid="user-nav-loading"
      >
        <div className="cube-user-nav__track">
          <span className="cube-user-nav__bone" style={{ width: 64 }} aria-hidden="true" />
          <span className="cube-user-nav__bone" style={{ width: 84 }} aria-hidden="true" />
          <span className="cube-user-nav__bone" style={{ width: 76 }} aria-hidden="true" />
        </div>
      </nav>
    );
  }

  if (!state) return null;

  const targetLabel = t('用户 #{0}', state.targetId ?? 0);
  const navLabel = state.context === 'admin' ? t('用户导航（目标用户 #{0}）', state.targetId ?? 0) : t('用户导航');

  return (
    <nav
      className={cn('cube-user-nav', edges.left && 'has-left', edges.right && 'has-right')}
      aria-label={navLabel}
      data-context={state.context}
      data-active-key={state.activeKey}
      data-testid="user-nav"
    >
      {state.context === 'admin' ? (
        <>
          <span className="cube-user-nav__target" title={targetLabel}>
            <User aria-hidden="true" />
            <span className="cube-user-nav__target-label">{t('查看用户')}</span>
            <span className="cube-user-nav__target-name">{targetLabel}</span>
          </span>
          <span className="cube-user-nav__divider" aria-hidden="true" />
        </>
      ) : null}
      <div ref={trackRef} className="cube-user-nav__track">
        {state.items.map((item) => {
          const Icon = ICONS[item.icon] ?? User;
          return (
            <Link
              key={item.key}
              to={item.to}
              className={cn('cube-user-nav__item', item.active && 'is-active')}
              aria-current={item.active ? 'page' : undefined}
              data-usernav-key={item.key}
            >
              <Icon aria-hidden="true" />
              <span>{t(item.labelKey)}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
