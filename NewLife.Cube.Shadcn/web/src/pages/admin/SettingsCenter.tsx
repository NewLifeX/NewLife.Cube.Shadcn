/**
 * 设置中心（H-04）
 *
 * 6 个单对象配置（站点/系统/Cube/Shadcn/星标/XCode 参数）直接在页内渲染；
 * 4 个列表型配置（邮件/短信/OAuth/参数）跳转通用实体页。
 * 保存走 ConfigPage：`GET {type}` + `PUT {type}`（`/api` 前缀）。
 */
import { useNavigate } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import ConfigPage from '@/pages/dynamic/ConfigPage';
import { useT } from '@/stores/app';

/** 单对象配置 */
const SINGLE_PAGES = [
  { type: '/Admin/Cube', label: 'Cube 设置', description: '站点、AI、上传、安全与开发开关' },
  { type: '/Admin/Shadcn', label: 'Shadcn 皮肤设置', description: '站点默认明暗主题与 Shadcn 专属外观' },
  { type: '/Admin/Core', label: '系统设置', description: '运行参数、日志、备份与网络' },
  { type: '/Admin/Star', label: '星标设置', description: '星标路由与默认页' },
  { type: '/Admin/Sys', label: '安全设置', description: '会话、密码与验证策略' },
  { type: '/Admin/XCode', label: 'XCode 设置', description: 'ORM 运行时参数' },
] as const;

/** 列表型配置 */
const LIST_PAGES = [
  { type: '/Admin/MailConfig', label: '邮件配置' },
  { type: '/Admin/SmsConfig', label: '短信配置' },
  { type: '/Admin/OAuthConfig', label: '第三方登录' },
  { type: '/Admin/Parameter', label: '系统参数' },
] as const;

export default function SettingsCenter() {
  const t = useT();
  const navigate = useNavigate();

  return (
    <div className="space-y-3" data-testid="settings-center">
      <div>
        <h1 className="text-lg font-semibold">{t('设置中心')}</h1>
        <p className="text-xs text-muted-foreground">{t('6 个单对象配置 + 4 个列表型配置；保存后立即生效，部分开关需刷新页面。')}</p>
      </div>

      <Tabs defaultValue={SINGLE_PAGES[0].type}>
        <TabsList className="h-auto flex-wrap justify-start">
          {SINGLE_PAGES.map((page) => (
            <TabsTrigger key={page.type} value={page.type}>{t(page.label)}</TabsTrigger>
          ))}
        </TabsList>

        {SINGLE_PAGES.map((page) => (
          <TabsContent key={page.type} value={page.type}>
            <p className="mb-2 text-xs text-muted-foreground">{t(page.description)} · <span className="font-mono">{page.type}</span></p>
            <ConfigPage key={page.type} type={page.type} title={t(page.label)} />
          </TabsContent>
        ))}
      </Tabs>

      <div className="rounded-lg border bg-card p-4">
        <h2 className="text-sm font-semibold">{t('列表型配置')}</h2>
        <p className="mb-2 text-xs text-muted-foreground">{t('列表型配置复用通用实体页：搜索、分页、增删改与导入导出一致。')}</p>
        <div className="flex flex-wrap gap-2">
          {LIST_PAGES.map((page) => (
            <Button key={page.type} variant="outline" size="sm" onClick={() => navigate(page.type)}>
              {t(page.label)}<ExternalLink className="ml-1 h-3.5 w-3.5" />
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
