/**
 * 轻量界面多语言（中/英）
 *
 * 词条以中文原文为键，英文为翻译。切换到 zh-CN 时原样返回，
 * 避免维护两套键名；与 `@newlifex/cube` 的服务端元数据语言通过 Accept-Language 保持一致。
 */
import { EXTRA_EN } from '@/lib/translations.extra';

export type CubeLang = 'zh-CN' | 'en-US';

/** 支持的语言 */
export const LANGUAGES: { value: CubeLang; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en-US', label: 'English' },
];

const en: Record<string, string> = {
  首页: 'Home',
  登录: 'Sign in',
  注册: 'Sign up',
  忘记密码: 'Forgot password',
  账号激活: 'Activate account',
  个人中心: 'Profile',
  '账号信息与安全设置仅对当前账号生效': 'Account details and security settings apply to your account only',
  安全中心: 'Security',
  退出登录: 'Sign out',
  个人资料: 'Profile',
  用户: 'User',
  用户中心: 'Account',
  系统: 'System',
  业务: 'Business',
  安全: 'Security',
  任务: 'Task',
  营销: 'Marketing',
  'Shadcn SPA 皮肤 · React 19': 'Shadcn SPA skin · React 19',
  '第三代 SPA 皮肤 · Shadcn 中性质感': 'Third-gen SPA skin · Shadcn neutral',
  '把后台管理，做得像产品一样干净。': 'Make admin feel like a product — clean by default.',
  '统一身份、字段元数据驱动、多租户与 11 语言，开箱即用的 .NET 管理后台。':
    'Unified identity, metadata-driven fields, multi-tenancy and 11 locales — an out-of-the-box .NET admin.',
  '权限位细到动作，菜单与按钮同步收敛': 'Permission bits down to actions; menus and buttons stay in sync',
  '列表、表单、搜索由后端 /meta 一次下发': 'Lists, forms and search are driven by one /meta payload',
  '工作台监控、AI 诊断与 SSE 通知开箱可用': 'Dashboard monitoring, AI diagnosis and SSE notifications work out of the box',
  实体模块: 'Entity modules',
  '近 30 天可用率': '30-day availability',
  '登录魔方管理平台': 'Sign in to Cube',
  '使用组织账号继续，或切换到短信 / 邮箱验证码': 'Continue with your org account, or switch to SMS / email code',
  搜索菜单: 'Search menus',
  搜索菜单或功能: 'Search menus or features',
  没有匹配的菜单: 'No matching menus',
  暂无数据: 'No data',
  加载中: 'Loading',
  正在加载: 'Loading',
  刷新: 'Refresh',
  重置: 'Reset',
  搜索: 'Search',
  取消: 'Cancel',
  确定: 'OK',
  保存: 'Save',
  关闭: 'Close',
  删除: 'Delete',
  编辑: 'Edit',
  新增: 'New',
  详情: 'Detail',
  格式化: 'Format',
  压缩: 'Compress',
  操作: 'Actions',
  合计: 'Total',
  上一页: 'Previous',
  下一页: 'Next',
  共: 'Total',
  条: '',
  每页: 'Per page',
  导出: 'Export',
  导入: 'Import',
  导出Excel: 'Export Excel',
  导出CSV: 'Export CSV',
  导出JSON: 'Export JSON',
  导出XML: 'Export XML',
  导出模板: 'Export template',
  '导出 Excel': 'Export Excel',
  '导出 CSV': 'Export CSV',
  '导出 JSON': 'Export JSON',
  '导出 XML': 'Export XML',
  '导出 Zip': 'Export Zip',
  高级: 'Advanced',
  备份: 'Backup',
  还原: 'Restore',
  备份导出: 'Backup & download',
  清空数据表: 'Clear table',
  删除选中: 'Delete selected',
  删除全部: 'Delete all',
  确认删除: 'Confirm delete',
  列设置: 'Columns',
  表格: 'Table',
  图表: 'Chart',
  恢复默认: 'Restore defaults',
  已隐藏: 'Hidden',
  显示: 'Show',
  隐藏: 'Hide',
  上移: 'Move up',
  下移: 'Move down',
  关闭全部: 'Close all',
  关闭其他: 'Close others',
  标签页: 'Page tabs',
  标签页菜单: 'Tab actions',
  刷新当前: 'Refresh current',
  深色模式: 'Dark mode',
  浅色模式: 'Light mode',
  界面语言: 'Language',
  全部: 'All',
  '共 {0} 条': '{0} items',
  '第 {0} / {1} 页': 'Page {0} / {1}',
  '确定删除选中的 {0} 条记录吗？': 'Delete the {0} selected records?',
  '确定启用选中的 {0} 条记录吗？': 'Enable the {0} selected records?',
  '确定停用选中的 {0} 条记录吗？': 'Disable the {0} selected records?',
  已启用: 'Enabled',
  已停用: 'Disabled',
  '确定清空数据表全部数据吗？此操作不可恢复！': 'Clear all data in this table? This cannot be undone!',
  布局已保存: 'Layout saved',
  布局保存失败: 'Failed to save layout',
  布局已重置: 'Layout reset',
  布局重置失败: 'Failed to reset layout',
  '正在加载工作台…': 'Loading workbench…',
  工作台加载失败: 'Failed to load workbench',
  重试: 'Retry',
  编辑布局: 'Edit layout',
  完成: 'Done',
  已隐藏的卡片: 'Hidden cards',
  点击恢复: 'click to restore',
  '拖动卡片调整顺序，点击隐藏按钮可隐藏卡片': 'Drag cards to reorder, click Hide to hide a card',
  暂无工作台数据: 'No workbench data',
  暂无快捷入口: 'No quick links',
  暂无登录记录: 'No login records',
  暂无在线用户: 'No online users',
  最近登录: 'Recent logins',
  在线用户: 'Online users',
  登录次数: 'Logins',
  最后登录: 'Last login',
  登录地址: 'Login IP',
  注册时间: 'Registered',
  在线: 'Online',
  离线: 'Offline',
  用户名: 'Username',
  密码: 'Password',
  确认密码: 'Confirm password',
  请输入用户名: 'Enter username',
  请输入密码: 'Enter password',
  请输入用户名和密码: 'Enter username and password',
  '登录中...': 'Signing in…',
  '登 录': 'Sign in',
  密码登录: 'Password',
  手机验证码: 'SMS code',
  邮箱验证码: 'Email code',
  手机号: 'Mobile',
  邮箱: 'Email',
  邮箱地址: 'Email address',
  验证码: 'Verification code',
  获取验证码: 'Send code',
  '发送中...': 'Sending…',
  请输入验证码: 'Enter verification code',
  请输入手机号: 'Enter mobile number',
  请输入邮箱地址: 'Enter email address',
  记住我: 'Remember me',
  '忘记密码？': 'Forgot password?',
  '还没有账号？': 'No account yet?',
  立即注册: 'Sign up now',
  '已有账号？': 'Already have an account?',
  去登录: 'Sign in',
  注册账号: 'Create account',
  其他登录方式: 'Other sign-in methods',
  图片验证码: 'Image captcha',
  '看不清？换一张': 'Refresh captcha',
  请输入图片验证码: 'Enter captcha',
  用户名或密码错误: 'Invalid username or password',
  登录失败: 'Sign-in failed',
  账号未激活: 'Account not activated',
  '账号尚未激活，请先完成邮箱/手机验证': 'Your account is not activated. Verify your email or mobile first.',
  重新发送激活: 'Resend activation',
  '激活邮件/短信已发送': 'Activation message sent',
  二步验证: 'Two-factor verification',
  '请输入 Authenticator 应用中的 6 位验证码': 'Enter the 6-digit code from your authenticator app',
  验证并登录: 'Verify and sign in',
  '验证码错误，请重试': 'Invalid code, try again',
  返回登录: 'Back to sign in',
  重置密码: 'Reset password',
  发送验证码: 'Send code',
  重新发送: 'Resend',
  新密码: 'New password',
  请输入新密码: 'Enter new password',
  '请输入新密码（≥6位）': 'Enter new password (at least 6 characters)',
  确认重置: 'Reset password',
  '重置中...': 'Resetting…',
  两次密码不一致: 'Passwords do not match',
  密码至少6位: 'Password must be at least 6 characters',
  上一步: 'Back',
  手机号或邮箱: 'Mobile or email',
  验证渠道: 'Channel',
  短信: 'SMS',
  账号: 'Account',
  手机: 'Mobile',
  请填写手机号和验证码: 'Enter mobile and verification code',
  请填写邮箱和验证码: 'Enter email and verification code',
  '提交中...': 'Submitting…',
  完成绑定并登录: 'Bind and sign in',
  激活成功: 'Activated',
  激活失败: 'Activation failed',
  激活链接无效或已过期: 'The activation link is invalid or expired',
  '正在激活账号…': 'Activating account…',
  返回登录页: 'Back to sign in',
  邮箱激活: 'Email activation',
  '已向 {0} 发送验证码': 'Verification code sent to {0}',
  发送失败: 'Failed to send',
  个人资料保存成功: 'Profile saved',
  保存成功: 'Saved',
  保存失败: 'Save failed',
  昵称: 'Display name',
  性别: 'Gender',
  生日: 'Birthday',
  未知: 'Unknown',
  男: 'Male',
  女: 'Female',
  头像: 'Avatar',
  上传头像: 'Upload avatar',
  头像已上传: 'Avatar uploaded. Save to apply.',
  上传失败: 'Upload failed',
  基本资料: 'Basic information',
  备注: 'Remark',
  '早上好，{0}': 'Good morning, {0}',
  '中午好，{0}': 'Good afternoon, {0}',
  '下午好，{0}': 'Good afternoon, {0}',
  '晚上好，{0}': 'Good evening, {0}',
  '夜深了，{0}': 'Working late, {0}',
  第三方绑定: 'Linked accounts',
  绑定: 'Link',
  解绑: 'Unlink',
  已绑定: 'Linked',
  未绑定: 'Not linked',
  暂无第三方平台: 'No third-party platforms',
  修改密码: 'Change password',
  原密码: 'Current password',
  确认新密码: 'Confirm new password',
  密码修改成功: 'Password changed',
  修改失败: 'Update failed',
  联系方式验证: 'Contact verification',
  已验证: 'Verified',
  未验证: 'Not verified',
  验证: 'Verify',
  更换: 'Change',
  验证成功: 'Verified successfully',
  验证失败: 'Verification failed',
  验证码已发送: 'Verification code sent',
  '二步验证（MFA）': 'Two-factor authentication (MFA)',
  已开启: 'Enabled',
  未开启: 'Disabled',
  当前环境未开放MFA: 'MFA is not available',
  开启MFA: 'Enable MFA',
  关闭MFA: 'Disable MFA',
  '使用 Authenticator 扫码，然后输入生成的 6 位验证码': 'Scan with your authenticator app, then enter the 6-digit code',
  密钥: 'Secret',
  '备用码（请妥善保存，仅显示一次）': 'Backup codes (save them now, shown only once)',
  已开启MFA: 'MFA enabled',
  已关闭MFA: 'MFA disabled',
  激活失败请检查验证码: 'Activation failed. Check the code.',
  '输入 6 位验证码以关闭 MFA': 'Enter a 6-digit code to disable MFA',
  注销账号: 'Delete account',
  '注销后账号将被禁用且不可恢复，确定继续吗？': 'Your account will be disabled and cannot be recovered. Continue?',
  确定注销: 'Delete account',
  账号已注销: 'Account deleted',
  注销失败: 'Delete failed',
  账号设置: 'Account settings',
  返回首页: 'Back to home',
  页面不存在: 'Page not found',
  没有权限访问该页面: 'You do not have permission to access this page',
  未授权: 'Unauthorized',
  'OAuth 预填信息已过期，请重新发起登录': 'OAuth prefill expired. Start the sign-in again.',
  '注册成功，请激活账号': 'Registration succeeded. Activate your account.',
  '激活邮件/短信已发送至 {0}{1}，完成验证后即可登录': 'An activation message was sent to {0}{1}. Verify it to sign in.',
  请输入密码和确认密码: 'Enter password and confirmation',
  密码至少8位: 'Password must be at least 8 characters',
  '勾选需要显示的列，使用箭头调整顺序': 'Check columns to display; use arrows to reorder',
  操作成功: 'Operation succeeded',
  操作失败: 'Operation failed',
  解绑成功: 'Unlinked',
  解绑失败: 'Unlink failed',
  '账号已激活，请登录': 'Account activated. Please sign in.',
  激活账号: 'Activate account',
  全选: 'Select all',
  选择: 'Select',
  '重置失败，请重试': 'Reset failed, try again',
  是: 'Yes',
  否: 'No',
  加载失败: 'Failed to load',
  '确定删除当前筛选条件下的全部数据吗？': 'Delete all data matching the current filters?',
  请输入手机号或邮箱: 'Enter mobile or email',
  'AI 助手': 'AI Assistant',
  'AI 助手，点击打开对话面板': 'AI assistant. Click to open the chat panel.',
  'AI 对话': 'AI chat',
  'AI 正在思考…': 'AI is thinking…',
  发送: 'Send',
  清空会话: 'Clear chat',
  最大化: 'Maximize',
  折叠: 'Collapse',
  深度思考: 'Deep reasoning',
  '请输入问题，Enter 发送': 'Ask a question. Press Enter to send.',
  帮我分析当前列表数据: 'Analyze the current list data',
  帮我填写表单: 'Help me fill the form',
  系统诊断: 'System diagnostics',
  'AI 调用失败': 'AI request failed',
  '请求失败，请确认已开启 AI 助手': 'Request failed. Make sure the AI assistant is enabled.',
  工具调用: 'Tool call',
  执行中: 'running',
  失败: 'failed',
  '已中断': ' (interrupted)',
  '表单已智能填充 {0} 个字段：{1}': 'AI filled {0} form fields: {1}',
  智能填充: 'Smart fill',
  新建记录: 'New record',
  编辑记录: 'Edit record',
  记录详情: 'Record detail',
  填写新记录信息: 'Fill in the new record',
  修改记录信息: 'Update the record',
  查看记录详细信息: 'View record details',
  保存失败请检查表单: 'Save failed. Check the form.',
  删除成功: 'Deleted',
  删除失败: 'Delete failed',
  导入成功: 'Imported',
  导入失败: 'Import failed',
  导入结果: 'Import result',
  总计: 'Total',
  成功: 'Succeeded',
  无效: 'Invalid',
  行号: 'Row',
  来源: 'Source',
  原因: 'Reason',
  批次: 'Batch',
  '失败明细（{0} 行）': 'Failure details ({0} rows)',
  '下载失败行 CSV': 'Download failed rows as CSV',
  '没有失败行。': 'No failed rows.',
  新建文件夹: 'New folder',
  重命名: 'Rename',
  文件夹名称: 'Folder name',
  '新名称（含扩展名）': 'New name (with extension)',
  文件夹已创建: 'Folder created',
  重命名完成: 'Renamed',
  创建: 'Create',
  请输入名称: 'Enter a name',
  '名称不能包含 / \\ 或 ..': 'The name cannot contain / \\ or ..',
  导出文件: 'Export file',
  暂无图表: 'No charts',
  '正在采集监控数据…': 'Collecting monitor data…',
  系统监控: 'System monitor',
  当前用户: 'Current user',
  快捷入口: 'Quick links',
  登录日志: 'Login logs',
 '正在登录：{{name}}': 'Signing in to: {{name}}',
  租户: 'Tenant',
  '切换到租户 {0}': 'Switch to tenant {0}',
  管理后台: 'Admin console',
  租户切换: 'Switch tenant',
  '打开菜单搜索（Ctrl+K）': 'Open menu search (Ctrl+K)',
};

const dicts: Record<CubeLang, Record<string, string>> = { 'zh-CN': {}, 'en-US': en };

// v2 新增页面词条：合并到英文词典，保持主词表文件稳定
Object.assign(dicts['en-US'], EXTRA_EN);

let current: CubeLang = 'zh-CN';

/** 读取当前语言 */
export function getLanguage(): CubeLang {
  return current;
}

/** 规范化语言标识；不支持时回退 zh-CN */
export function normalizeLanguage(value?: string | null): CubeLang {
  if (!value) return 'zh-CN';
  const lower = value.toLowerCase();
  if (lower.startsWith('en')) return 'en-US';
  if (lower.startsWith('zh')) return 'zh-CN';
  // 其它语言暂按英文展示，避免出现完全看不懂的中文
  return 'en-US';
}

/** 设置当前语言（同步 html lang 与本地存储） */
export function setLanguage(lang: CubeLang) {
  current = normalizeLanguage(lang);
  try {
    localStorage.setItem('cube-language', current);
    if (typeof document !== 'undefined') document.documentElement.lang = current;
  } catch {
    /* 存储不可用时仅本次生效 */
  }
}

/** 恢复上次语言 */
export function restoreLanguage(): CubeLang {
  let lang: CubeLang = 'zh-CN';
  try {
    lang = normalizeLanguage(localStorage.getItem('cube-language'));
  } catch {
    /* ignore */
  }
  setLanguage(lang);
  return current;
}

/**
 * 翻译：词条缺失时返回中文原文
 *
 * @param text 中文原文词条
 * @param args 占位参数，替换 {0}/{1}…
 */
export function translate(text: string, ...args: unknown[]): string {
  const template = dicts[current][text] ?? text;
  if (!args.length) return template;
  return template.replace(/\{(\d+)\}/g, (_, index: string) => String(args[Number(index)] ?? ''));
}

/**
 * 翻译角色名组合。内置角色有词条，自定义角色原样返回。
 *
 * @param text 角色名，多个角色以 `/` 连接
 * @returns 目标语言文本
 */
export function translateRoles(text: string): string {
  return String(text || '')
    .split(/\s*\/\s*/)
    .map((role) => translate(role.trim()))
    .filter(Boolean)
    .join(' / ');
}
