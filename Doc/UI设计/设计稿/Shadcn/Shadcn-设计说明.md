# Shadcn 皮肤设计说明

> 版本：v1.0 | 日期：2026-12-04
> 设计稿：[Shadcn-设计稿.html](Shadcn-设计稿.html)
> 依据：[设计稿基线](../../../../../NewLife.Cube/Doc/UI设计/设计稿/README.md) · [皮肤功能清单](../../../../../NewLife.Cube/Doc/UI设计/皮肤功能清单.md) · [皮肤设计规范](../../../../../NewLife.Cube/Doc/UI设计/皮肤设计规范.md)
> 仓库：`NewLife.Cube.Shadcn`（独立仓库）· 设计对象：`NewLife.Cube.Shadcn/web`


> **版本更新（2026-12-04）**：仓库已升级 tailwindcss/@tailwindcss/vite **4.3.5**、@tanstack/react-table **9.3.1**、lucide-react **1.87.0**、react/react-dom **19.3.1**、vite **8.4.1**、@vitejs/plugin-react **6.3.1**、TypeScript **6.0.3**、echarts **6.1.0**、vitest **5.1.2**；Radix 全系同主版本内更新。设计稿 Tailwind CDN 固定为 4.3.5，src/index.css 设计令牌未改。pnpm build 与 19 个单测通过。

> **版本更新（2026-12-20）**：新增第十屏「用户导航」（`#screen-usernav`），完整定义本人账户（资料 / 账号安全 / 我的租户）与系统管理员查看用户（资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录）两种上下文；设计稿改为离线单文件：Tailwind 4 浏览器版与 ECharts 6.1.0 本地内联，不发起外部请求。

## 1. 概述与定位

Shadcn 是魔方第三代 SPA 皮肤的 React 实现，视觉方向是 **shadcn/ui 新中性风**：zinc 灰阶、细边框、弱阴影、充足留白，控件圆角 8px、卡片 10px，主色直接沿用仓库 `--primary`（浅色近黑 / 深色近白）。设计稿的目标不是“再画一套好看的页面”，而是把当前实现最缺的骨架补成可逐项落地的规格。

### 1.1 本轮优先的 13 条缺口

按任务下发的现状口径，Shadcn 的缺口集中在表单尾段、系统管理特殊页与整个通知域：

| 序号 | 功能编号 | 缺口 | 本设计稿位置 |
|:---:|---|---|---|
| 1 | D-05 | 附件上传 / 预览 / 下载缺失 | `#screen-form` 附件区 |
| 2 | D-06 | 单对象配置页缺失（D 表单完成度约 42%） | `#screen-form` ConfigController 区 |
| 3 | H-02 | 角色权限树缺失 | `#screen-admin` 第一张卡 |
| 4 | H-03 | 用户角色分配缺失 | `#screen-admin` 第二张卡 |
| 5 | H-04 | 设置中心缺失 | `#screen-admin` 设置中心卡 |
| 6 | H-05 | 文件管理缺失 | `#screen-admin` 文件管理卡 |
| 7 | H-06 | 数据库 / 模型 / 值集 / 定时作业 / 部件 / 通知发送缺失 | `#screen-admin` 运维工具卡 |
| 8 | H-07 | 无 `/meta` 与接口型控制器的降级页缺失 | `#screen-admin` 特殊页降级卡 |
| 9 | F-01 | 通知铃铛缺失 | `#screen-shell` 顶栏 + `#screen-notify` |
| 10 | F-02 | 消息中心与通知偏好缺失 | `#screen-notify` 主区 |
| 11 | F-03 | SSE 实时流与断线重连缺失 | `#screen-notify` 实时流卡 |
| 12 | F-04 | 移动端推送设备注册缺失 | `#screen-notify` 推送设备卡 |
| 13 | 通知域整体 | F 通知域实现为 0（域级缺口，合并计 1 条） | `#screen-notify` 整屏 |

> 合计 12 个功能点 + 1 个域级缺口 = 13 条。D 表单的既有 42% 通过 `#screen-form` 的完整字段矩阵、校验、附件与配置页补齐到可验收状态；H-01 通用实体页不重复设计，直接复用列表页与表单页的 `/meta` 驱动方案。

### 1.2 与仓库文档的口径差异

仓库 `Doc/功能清单.md` 当前把 28 个功能点标记为全部完成，而任务下发的审计口径显示 D-05、D-06、H-02~H-07、F-01~F-04 等仍缺失。**本设计以任务口径为准**；落地前应先按《皮肤完成度对比报告》复核并更新功能清单，避免“文档说完成、页面不存在”。这是本轮唯一需要人工确认的口径问题。

### 1.3 设计原则

1. **字段与文案不在前端发明**：实体字段、列头、枚举、描述由后端 `/meta` 按 `Accept-Language` 下发；前端词表只承载界面文案。
2. **权限不渲染而不是灰掉**：无权限按钮直接不渲染，避免“看得见点不动”。
3. **状态必须有出口**：加载、空、错误、403、429、离线都给出原因与下一步，不白屏、不无限转圈。
4. **危险操作统一红色**：删除、批量删除、删除全部、清空表、关闭账号、解绑第三方都要二次确认。
5. **简单优先**：能用现有共享包方法（`PageLogic`、`AuthLogic`、`createTab`、`resolve*`）就不新增抽象；本设计没有发明任何接口。

## 2. 技术栈与版本

设计稿按仓库 `web/package.json` 与 `pnpm-lock.yaml` 的真实解析版本绘制，不引入新依赖。

| 层 | 技术 | 版本（lockfile） | 设计稿用法 |
|---|---|---|---|
| 运行时 | React | **19.3.1** | 函数组件、并发渲染、`useOptimistic` 可用 |
| 路由 | react-router-dom | **7.18.7** | `/login`、`/home`、`/profile`、`/profile/security`、`* → DynamicPage` |
| 样式 | Tailwind CSS | **4.3.5** | 生产用 `@tailwindcss/vite`；设计稿仅用 `@tailwindcss/browser@4` 做工具类 |
| 设计令牌 | CSS Variables + oklch | 与 `web/src/index.css` 一致 | `--background`…`--ring`、`--sidebar-*`、`--radius` |
| 组件 | Radix UI | dialog 1.3.1 / dropdown-menu 2.1.17 / select 2.4.1 / tabs 1.2.1 / switch 1.2.0 / checkbox 1.3.1 / popover 1.4.1 / tooltip 1.5.0 | Dialog、Dropdown、Select、Tabs、Switch、Checkbox、Popover |
| 表格 | @tanstack/react-table | **8.21.3** | 列表页列模型（设计稿用静态 `<table>` 表达同一列序） |
| 状态 | zustand | **5.1.0** | `app`（主题/折叠/站点）、`user`（用户/权限）、`menu`（扁平菜单/搜索） |
| 图标 | lucide-react | **0.500.0** | 设计稿用同风格内联 SVG sprite，不引外部图标字体 |
| 图表 | ECharts | **设计稿 6.1.0 / 仓库 5.6.0** | 工作台监控、列表图表；见 §6.4 |
| 共享包 | @newlifex/cube | **0.2.0** | `PageLogic`、`AuthLogic`、`createTab`、`resolve*`、`@newlifex/cube/i18n` |
| 构建 | Vite + TypeScript | Vite 6.4.3 / TS 5.7 | 设计稿不构建，生产仍走 `pnpm build` |

设计稿离线内联（2026-12-20 起没有外链，不请求 CDN）：

- `@tailwindcss/browser@4.3.5` 的评审期工具类与 preflight 已内联到 HTML；
- `echarts@6.1.0` 已内联到 HTML（生产仓库仍用 `echarts ^5.6.0`，配置兼容）。

> 生产不得引用浏览器版 Tailwind；它只用于评审。所有组件样式最终落到 `index.css` 的语义令牌与 Tailwind 工具类上。

## 3. 设计令牌

### 3.1 仓库原生令牌（逐项对齐 `web/src/index.css`）

| 令牌 | 浅色 | 暗色 | 用途 |
|---|---|---|---|
| `--background` | `oklch(1 0 0)` | `oklch(0.145 0 0)` | 页面/卡片底色 |
| `--foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | 主文字 |
| `--card` / `--card-foreground` | `oklch(1 0 0)` / `oklch(0.145 0 0)` | `oklch(0.145 0 0)` / `oklch(0.985 0 0)` | 卡片 |
| `--popover` / `--popover-foreground` | `oklch(1 0 0)` / `oklch(0.145 0 0)` | `oklch(0.145 0 0)` / `oklch(0.985 0 0)` | 浮层 |
| `--primary` | `oklch(0.205 0 0)` | `oklch(0.985 0 0)` | 主按钮、选中态 |
| `--primary-foreground` | `oklch(0.985 0 0)` | `oklch(0.205 0 0)` | 主色上的文字 |
| `--secondary` / `--secondary-foreground` | `oklch(0.97 0 0)` / `oklch(0.205 0 0)` | `oklch(0.269 0 0)` / `oklch(0.985 0 0)` | 次级填充 |
| `--muted` / `--muted-foreground` | `oklch(0.97 0 0)` / `oklch(0.556 0 0)` | `oklch(0.269 0 0)` / `oklch(0.708 0 0)` | 弱填充 / 次文字 |
| `--accent` / `--accent-foreground` | `oklch(0.97 0 0)` / `oklch(0.205 0 0)` | `oklch(0.269 0 0)` / `oklch(0.985 0 0)` | 悬浮态 |
| `--destructive` | `oklch(0.577 0.245 27.325)` | `oklch(0.396 0.141 25.723)` | 危险色 |
| `--destructive-foreground` | `oklch(0.577 0.245 27.325)` | `oklch(0.637 0.237 25.331)` | 危险语义文字 |
| `--border` / `--input` | `oklch(0.922 0 0)` | `oklch(0.269 0 0)` | 细边框 / 输入边框 |
| `--ring` | `oklch(0.708 0 0)` | `oklch(0.439 0 0)` | 焦点环 |
| `--radius` | `0.625rem`（10px） | 同左 | 基础圆角 |
| `--sidebar-background` | `oklch(0.985 0 0)` | `oklch(0.205 0 0)` | 侧栏底色 |
| `--sidebar-foreground` | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` | 侧栏文字 |
| `--sidebar-accent` | `oklch(0.97 0 0)` | `oklch(0.269 0 0)` | 侧栏选中/悬浮 |
| `--sidebar-border` | `oklch(0.922 0 0)` | `oklch(0.269 0 0)` | 侧栏分隔 |
| `--sidebar-primary` | `oklch(0.205 0 0)` | `oklch(0.985 0 0)` | 侧栏主色 |

### 3.2 派生与设计稿补充令牌

| 令牌 | 取值 | 说明 |
|---|---|---|
| `--radius-sm` | `calc(var(--radius) - 4px)` = 6px | 小标签、kbd |
| `--radius-md` | `calc(var(--radius) - 2px)` = **8px** | 按钮、输入、菜单项 |
| `--radius-lg` | `var(--radius)` = 10px | 卡片 |
| `--radius-xl` | `calc(var(--radius) + 4px)` = 14px | 大容器/弹窗 |
| `--page-bg` | 浅 `oklch(0.985 0 0)` / 暗 `oklch(0.115 0 0)` | 页面底色，使白卡片有层次 |
| `--success` | 浅 `oklch(0.648 0.15 152)` / 暗 `oklch(0.72 0.16 152)` | 成功、在线 |
| `--warning` | 浅 `oklch(0.769 0.16 70)` / 暗 `oklch(0.82 0.15 78)` | 待激活、告警 |
| `--info` | 浅 `oklch(0.62 0.19 259)` / 暗 `oklch(0.7 0.16 259)` | 链接、信息 |
| `--danger-on` | `oklch(0.985 0 0)` | **设计稿新增**：实底危险按钮的前景白字 |
| `--chart-1..5` | 蓝 `#2563eb`、绿 `#16a34a`、琥珀 `#d97706`、紫 `#7c3aed`、青 `#0891b2` | 图表系列色；暗色提亮 |
| `--font-sans` | `"PingFang SC", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", sans-serif` | 中文优先系统字体栈 |
| `--fs-page-title` / `--fs-card-title` / `--fs-body` / `--fs-caption` | 20 / 16 / 14 / 12 px | 字号阶梯 |
| `--sp-1..6` | 4 / 8 / 12 / 16 / 24 / 32 px | 间距阶梯 |
| `--shadow-card` / `--shadow-pop` | `0 1px 2px rgb(0 0 0 / .04)` / `0 12px 32px -8px rgb(0 0 0 / .18)` | 卡片弱阴影、浮层柔和阴影 |

### 3.3 关于 `--destructive-foreground`

仓库 `index.css` 里 `--destructive-foreground` 是红色（与 `--destructive` 同值），直接用 `bg-destructive text-destructive-foreground` 会出现红底红字。设计稿保留该令牌原值以对齐仓库，同时新增 `--danger-on: oklch(0.985 0 0)` 专用于实底危险按钮。**建议落地时把 `--destructive-foreground` 改为白色**，并全局回归危险按钮与 badge；这是一次有意的对比度修正，不影响其它令牌。

## 4. 屏说明（十屏）

### 4.1 登录与账号（`#screen-login`）

覆盖 A-01 ~ A-08、J-01、J-03。

- 左侧品牌区：产品名、定位、三条能力点、24 模块 / 99.98% / 11 语言、版权；≤992px 隐藏，右侧卡片居中。
- 右侧登录卡：租户切换、密码/短信/邮箱三 Tab、错误与限流就地提示、账号/密码/图形验证码、记住登录、忘记密码、OAuth 与 SSO 入口、注册/激活入口。
- 下方 6 张流程卡：注册（A-02）、找回密码两步（A-03）、MFA 六位码（A-05）、OAuth 回跳 / SSO（A-06/A-07）、账号激活（A-04）、登录能力开关矩阵（J-01）。
- 退出登录（A-08）入口在壳层用户菜单；密码只经 Challenge-Response 后提交，令牌不写 URL。
- 失败状态：错误、验证码、限流、未激活、MFA 都在本页就地提示，不做跳转。

### 4.2 壳层与导航（`#screen-shell`）

覆盖 B-01 ~ B-09、J-02、I-01。

- 完整应用框：248px 侧栏 + 56px 顶栏 + 37px 多标签 + 独立滚动内容区。
- 侧栏：品牌、菜单搜索、递归菜单、当前高亮、通知角标、用户区；折叠后 64px 仅图标。
- 顶栏：折叠键、面包屑、菜单搜索（Ctrl K）、语言、主题、通知铃铛、租户切换、用户菜单。
- 多标签：首页不可关，其余可关；关闭其他/全部；`sessionStorage` 恢复。
- 下方能力卡：折叠侧栏、Ctrl K 命令面板、390 移动抽屉、用户菜单/租户/铃铛三件套、AI 助手面板（SSE、页面上下文、系统诊断快捷指令）。
- 模块搜索匹配显示名、拼音全拼、首字母，命中父级自动展开。

### 4.3 列表页（`#screen-list`）

覆盖 C-01 ~ C-12、J-02、J-04。

- 查询区：关键字、布尔、枚举单选、枚举多选、数据源多选、数据源单选、日期区间、数值区间、地区级联、LOV、时间区间、备注，共 12 类控件；条件多时折叠，≤992px 两列，390 单列。
- 工具栏：新增、导入、导出、刷新、表格/图表、列设置、高级；权限位在页头集中标注（0x01~0x20）。
- 批量条：已选 3 项、批量启用/停用/删除、取消选择；删除前二次确认。
- 表格：16 列，覆盖 Id、用户（头像）、角色（Map 链接）、部门、状态、启用（开关）、积分、余额、金额、折扣、时长、日期时间、附件、标签、备注省略、操作；超宽横向滚动；含行底色、彩色文字、状态徽标。
- 统计行：主键列“合计”，数值/金额/百分比/时长按 ItemType 格式化。
- 下方六张卡：导出 5 格式（Excel/Csv/Json/Xml/Zip）、高级菜单 + 删除全部确认（输入 DELETE）、列设置抽屉（显隐/排序/恢复默认）、导入结果（121 行 / 118 成功 / 3 失败 / 下载明细）、图表（ECharts 部门分布）、加载/空/错误/403 四态。

### 4.4 表单与详情（`#screen-form`）

覆盖 D-01 ~ D-06、J-02、J-04。

- 页头：面包屑、返回列表、保存并继续、保存；顶部字段错误汇总。
- 表单分组：基本信息（用户名、昵称、密码强度、性别、生日、入职、角色 Map、部门、上级树、地区、LOV、URL）、业务字段（积分、余额、折扣、时长、颜色、图标、标签）、内容字段（备注、Markdown 双栏预览、Json）、权限与安全（启用、允许登录、强制 MFA）。
- 校验：必填、格式、条件必填、fieldErrors 定位、只读字段、帮助文字、保存成功 toast、未保存离开确认。
- 右侧：详情预览、关联数据、变更记录时间线。
- D-05 附件区：上传拖拽区、图片缩略图、PDF/ZIP 文件行、上传进度、预览/下载/删除、头像图片字段、类型与大小限制、提交只回填地址。
- D-06 配置页：5 个单对象 + 4 个列表型；站点设置 Tab 展示站点名称、地址、备案号、语言、主题、验证码、密码长度、会话、审计、Logo、SMTP、存储、密钥掩码、Json；底部保存/恢复默认；保存走项目请求层 `PUT apiPrefix`。

### 4.5 工作台（`#screen-workbench`）

覆盖 E-01、E-02、E-03。

- 问候与时间、角色、租户；编辑布局/刷新/AI 诊断。
- 4 个 KPI：今日访问、在线用户、待处理工单、系统可用率，含趋势与语义色左边线。
- 监控曲线（ECharts，CPU/内存/网络双 Y 轴）、快捷入口、我的信息、系统信息、最近登录/在线用户、待办事项。
- 布局编辑态：虚线卡片、拖动句柄、隐藏按钮、已隐藏卡片可恢复、保存/重置/完成。
- AI 诊断：SSE 流式报告、1 项中风险、3 个作业错过窗口、磁盘/证书正常；重新诊断/导出/在 AI 助手中继续。

### 4.6 通知（`#screen-notify`）

覆盖 F-01 ~ F-04。

- 顶部实时流状态：已连接、ticket 60 秒、最后心跳、模拟断线。
- 左分类：全部 128、未读 12、系统 36、审批 8、告警 3、业务 81、已归档 54、通知偏好。
- 中列表：搜索、类型、日期区间、仅看未读；5 条真实消息；未读高亮；标为已读/处理/删除。
- 右详情：告警节点、当前值/阈值、持续时间、影响范围、建议、操作。
- 下方四卡：铃铛浮层（F-01）、通知偏好（F-02：站内/邮件/短信/移动推送、分类订阅、免打扰、摘要）、实时流与轮询兜底（F-03）、推送设备（F-04：当前设备、iPhone、未注册 Pad、注册/注销）。
- 断线策略：1s → 2s → 4s → 8s → 30s 封顶，期间 60 秒轮询兜底；ticket 一次性，不把长期令牌拼进 URL。

### 4.7 个人中心与安全（`#screen-account`）

覆盖 G-01 ~ G-03、J-02、J-03。

- 个人头：头像、显示名、用户名、在线、角色、租户、部门、最后活跃；登录次数、最后登录、IP、注册时间。
- 基本资料：显示名、性别、生日、邮箱/手机验证状态、备注、头像上传与预览、保存。
- 账号安全评分 86/100，密码强度、邮箱、手机、MFA 四项状态。
- 安全中心：联系方式验证（内联验证码面板）、修改密码（强度条、其他会话失效提示）、MFA（状态、QR 二维码、6 位动态码、备用码、关闭）、危险操作（关闭账号、退出所有设备、登录日志）。
- 第三方绑定：GitHub/企业微信已绑定，钉钉未绑定，SSO 受管不可解绑。
- 关闭 MFA 与关闭账号均为二次确认弹窗；关闭账号要求输入用户名与当前密码。

### 4.8 系统管理（`#screen-admin`）

覆盖 H-01 ~ H-07、J-02、J-04。

- H-02 角色权限树：左侧角色列表（系统管理员/运营主管/财务专员/客服专员），右侧菜单树与 0x01~0x20 权限位；半选状态、全选/展开/清空/重置/保存。
- H-03 用户角色分配：用户摘要、主角色、角色组多选、数据范围（全部/本部门及下级/仅本人）、合并权限预览、`api.page.update` 调用说明。
- H-04 设置中心：9 个分组导航（站点、安全、邮件、短信、存储、参数、字典、工作台部件、通知模板 = 5 单对象 + 4 列表型），站点设置表单与保存/恢复默认。
- H-05 文件管理：面包屑、上传/新建文件夹/压缩/解压/复制/移动/删除、文件网格、存储占用 2.8/10 GB、危险操作提示。
- H-06 运维工具：数据库/模型/值集/定时作业/工作台部件/通知发送 6 个 Tab；定时作业表（Cron、下次执行、上次结果、状态、立即执行/暂停）；数据库概览；通知发送表单。
- H-07 特殊页降级：无 `/meta` 说明页、元数据加载失败（请求 ID + 重试）、接口型控制器（端点摘要 + 复制/跳转）；规则是路由命中但无元数据时不抛 404。

### 4.9 状态页（`#screen-status`）

覆盖 B-08、J-02、J-03、J-04。

- 401 登录过期（3 秒倒计时、redirect 保留）、403 无权限（权限位对照、申请权限）、404 未找到（搜索/返回）、429 限流（23 秒倒计时、Retry-After）、500（请求 ID、重试/复制）、离线（last online、重连）。
- 加载页：骨架 + 进度 + “拉取 /meta 与首屏数据”。
- 空态：原因 + 清空筛选/新建记录。
- 全局反馈：成功/警告/失败 toast。
- 权限按钮矩阵：有权限渲染、无权限不渲染。
- 危险确认：删除 3 用户、清空表输入表名、退出所有设备。

### 4.10 用户导航 UserNav（`#screen-usernav`，2026-12-20 增补）

**目标**：在页签条与页面头之间提供一条单行、可横滚、键盘可达的用户导航，覆盖“本人账户”与“系统管理员查看某个用户”两个互斥上下文。

**入口位置与尺寸**

- 入口在布局多标签条（40px）下方 8px、页面标题/主内容上方 12px；与主内容同宽（沿用 `max-w` 内容列），桌面左右 16px（`p-4`），窄屏 8px（`p-2`）；不放进顶栏用户菜单，不占侧栏。
- 单行最小高 44px；项最小高 40px，左右内边距 14px（窄屏 12px），项间距 4px；容器 8px 圆角（`--radius-md`）+ 1px `--border`，不吸顶、不遮挡内容。
- 两种上下文互斥：同一时间只显示一条，不叠加两份导航。

**上下文 A：本人账户**

| 项 | 路由 | 显示 / 激活 |
| --- | --- | --- |
| 资料 | `/profile` | 始终显示；`/profile` 激活 |
| 账号安全 | `/profile/security` | 始终显示；`/profile/security` 激活 |
| 我的租户 | `/profile/tenants` | 仅 `userInfo.enableTenant === true` 时显示；已在 `/profile/tenants` 时即使开关短暂为假也保留，避免刷新闪烁 |

**上下文 B：系统管理员查看某个用户**

显示条件：`userInfo.isSystemAdmin === true`（必须严格等于 true；无此字段按无权限），且当前路径属于下列用户相关路径并解析到正整数目标。

| 项 | 链接 | 激活路径 |
| --- | --- | --- |
| 资料详情 | `/Admin/User/Detail?Id={id}` | `/Admin/User/Detail`、`/Admin/User/Edit`（Edit 激活资料） |
| 关联账号 | `/Admin/UserConnect?userId={id}` | `/Admin/UserConnect` |
| 令牌 | `/Admin/UserToken?userId={id}` | `/Admin/UserToken` |
| OAuth 日志 | `/Admin/OAuthLog?userId={id}` | `/Admin/OAuthLog` |
| 操作日志 | `/Admin/Log?userId={id}` | `/Admin/Log` |
| 通知记录 | `/Admin/NotificationRecord?userId={id}&channel=InApp` | `/Admin/NotificationRecord` |

- 目标 id 解析顺序：路由参数（`/Admin/User/Detail/:id`、`/Admin/User/Edit/:id`）→ `userId` → `Id`/`id`（仅 Detail/Edit 接受这一级）。仅接受正整数（`/^[1-9]\d*$/`），0、负数、小数、`abc`、空串一律视为无目标。
- 非系统管理员永远不能通过 `?userId=` 生成指向他人的导航；无关页面不显示。切换只保留目标 id 与目标页固定参数（例如通知的 `channel=InApp`），不继承来源页的筛选、`tenantId` 等无关查询参数，防止跨用户串数据。
- 链接必须是 React Router 的 `Link` / `NavLink`（站内跳转不整页刷新）。刷新当前页后 URL 保留目标 id，导航与高亮保持可用。
- 目标摘要显示“查看用户 · 用户 #1024”：**不为显示姓名调用用户详情接口**，不读取敏感字段，不写 localStorage。若页面已有获准展示的用户名可增强显示，最多 144px、单行省略并保留 `title` 全文；名称缺失、加载失败或目标不存在时一律回退“用户 #{id}”，不阻塞导航。

**状态、溢出与移动端**

- 加载：`userInfo` 未就绪时显示 44px 等高三格骨架（`aria-busy="true"`），身份就绪后才决定显示本人 / 管理员 / 不显示；高度不变，不抖动。
- 无权限、无目标、目标非法、无关页面：整条不渲染且不保留 44px 占位（没有空框）。
- 横向溢出：仅 `.cube-user-nav__track` 设 `overflow-x: auto`、隐藏滚动条、`scroll-padding-inline: 8px`；容器左右渐隐 28px，依据 `has-left` / `has-right` 状态随滚动与 ResizeObserver 切换，端点自动消失，不占布局宽度、不拦截点击。
- 移动端 390：同一单行结构，项高 40px（建议 44px）、左右 12px 内边距；目标摘要最多 132px 并隐藏“查看用户”字样；外层 `min-w-0 max-w-full`，320 宽也可横滚，页面级 `scrollWidth` 必须等于视口宽度。RTL 使用逻辑属性，渐隐镜像。
- 长用户名：摘要 `text-overflow: ellipsis` + `title`，不换行；不因长名字把六项导航挤走。

**键盘与 ARIA**

- `<nav aria-label="用户导航">`（管理员上下文 aria-label 含目标用户 #id）；每项为真实链接，Tab 顺序与视觉顺序一致，Enter 可激活；当前项 `aria-current="page"`；装饰图标 `aria-hidden="true"`。
- `:focus-visible` 2px `--ring` 外描边 + 2px 偏移，不得移除 outline；hover 仅作辅助，不替代焦点可见。
- 点击区域为整项 40px 高 + 14px 水平内边距，视觉底部指示条只是状态提示，不缩小命中区域。

**主题令牌映射（仅用本皮肤已有令牌）**

| 用途 | 令牌 |
| --- | --- |
| 激活底色 / 文字 / 底部 2px 指示条 | `color-mix(in oklab, var(--primary) 9%, transparent)` / `--primary` |
| 悬停底色 | `--accent` |
| 容器 / 边框 / 圆角 | `--card` / `--border` / `--radius-md` |
| 文字层级 | `--foreground`（激活、目标名）、`--muted-foreground`（项、标签） |
| 骨架 / 焦点 | `--muted` / `--ring`；`prefers-reduced-motion` 下关闭骨架脉冲 |
| 渐隐 | 由 `--card` 到 transparent 的渐变，不新增硬编码色值 |

**保留 / 改进 / 新增**

- 保留：`/profile`、`/profile/security`、`/profile/tenants` 页面与顶栏用户菜单；Radix + Tailwind 的令牌与圆角；现有 G-01 / G-02 / G-03 与 401/403/429 处理。
- 改进：把散落在头像下拉里的三项提升为页内一级导航；统一 44px 高、项 40px、8px / 12px 页间距与 `--ring` 焦点环；hover、激活、焦点、骨架全部映射到现有令牌；移动端只在条内横滚。
- 新增：`UserNav` 组件及上下文判定（本人 / 管理员 / 不显示）、管理员六项上下文与“用户 #id”摘要、状态矩阵、横滚渐隐、键盘/ARIA 规格，以及离线可打开的设计稿（内联 Tailwind 4 浏览器版、ECharts 6.1.0，无外链请求）。

**验收点**

1. 1440 与 390 宽度下导航单行显示，页面级无横向溢出；无外部资源请求、无 console error。
2. 本人从资料 → 账号安全 → 我的租户切换，激活态与地址一致；`enableTenant=false` 时不出现我的租户，已在租户页时不闪烁。
3. 系统管理员从 `/Admin/User/Detail?Id=…` 依次进入六个用户页，目标 id 不变、页面加载正常、刷新后仍可用、`/Admin/User/Edit` 激活资料详情。
4. 非系统管理员（含缺少 `isSystemAdmin` 字段）带 `?userId=` 不显示导航；无关页面、无目标、非法目标不渲染且不占高度。
5. Tab 可达、Enter 有效、`aria-current` 正确、`:focus-visible` 可见；390 / 320 宽仅条内横滚，项可点高度 ≥ 40px。

## 5. 落地映射

### 5.1 现有文件与组件

| 设计稿区域 | 落地文件（仓库真实存在） | 说明 |
|---|---|---|
| 设计令牌 / 暗色 | `web/src/index.css` | `:root`、`.dark`、`@theme inline`、`@custom-variant dark` |
| 路由与页面骨架 | `web/src/App.tsx` | `/login`、`/register`、`/forgot-password`、`/activate`、`Layout`、`/home`、`/profile`、`/profile/security`、`* → DynamicPage` |
| 壳层 / 侧栏 / 顶栏 / 多标签 | `web/src/layouts/Layout.tsx` | 递归 `SidebarItems`、`createTab/openTab/closeTab`、`sessionStorage`、菜单/语言/主题/租户/用户菜单、`AiAssistant` |
| 菜单搜索命令面板 | `web/src/components/MenuSearch.tsx` | Ctrl K、`searchMenus`、拼音/首字母、父级展开 |
| 列表 / 表单 / 配置页 | `web/src/pages/dynamic/DynamicPage.tsx` | 搜索区、工具栏、批量条、表格、统计行、分页、列设置、导出/导入、图表、新增/编辑/详情弹窗、二次确认 |
| 字段控件 | `web/src/components/FieldInput.tsx` | `resolveWidget` → shadcn 控件；**当前 `image/file` 只是地址输入，D-05 需升级** |
| 列设置 | `web/src/components/list/ColumnSetting.tsx` | 勾选显隐、上下移动、恢复默认 |
| 列偏好 | `web/src/lib/columnPrefs.ts` | 按用户 × 页面分桶、localStorage |
| 工作台 | `web/src/pages/home/Home.tsx` | KPI、监控、快捷入口、个人信息、系统信息、登录日志、布局编辑 |
| 登录 / 注册 / 找回 / 激活 | `web/src/pages/login/Login.tsx`、`Register.tsx`、`ForgotPassword.tsx`、`pages/activate/Activate.tsx` | 登录配置、验证码、MFA、OAuth、租户、注册、激活 |
| 个人中心 / 安全 | `web/src/pages/profile/Profile.tsx`、`ProfileSecurity.tsx` | 资料、头像、第三方绑定、改密、联系方式、MFA、注销 |
| AI 助手 | `web/src/components/ai/AiAssistant.tsx` | 悬浮球、会话隔离、快捷指令、SSE、Markdown |
| 状态 | `App.tsx` + `DynamicPage` 降级分支 | 403/404 目前由路由与元数据缺失分支承担 |
| UI 基础组件 | `web/src/components/ui/*.tsx` | Radix 包装：button、dialog、dropdown-menu、select、switch、checkbox、table、toast 等 |
| 状态管理 | `web/src/stores/app.ts`、`menu.ts`、`user.ts` | 主题/折叠/站点、扁平菜单、用户/权限/租户 |
| 请求与认证 | `web/src/api/index.ts`、`@newlifex/cube` | `createCubeApi`、401 跳登录、`Accept-Language` |
| SSE / Markdown / AI 上下文 | `web/src/lib/sse.ts`、`markdown.ts`、`aiContext.ts`、`aiFill.ts` | 实时流、清理、页面上下文、表单桥接 |

### 5.2 落地时建议新增的文件

以下文件当前不存在，仅为按设计稿实现时的建议落点，不改变现有架构：

```
web/src/pages/notify/NotifyCenter.tsx        # F-02/F-03/F-04
web/src/components/notify/NotifyBell.tsx     # F-01
web/src/components/upload/AttachmentField.tsx# D-05（预览/下载/进度）
web/src/pages/admin/RolePermission.tsx       # H-02
web/src/pages/admin/UserRoles.tsx            # H-03
web/src/pages/admin/SettingsCenter.tsx       # H-04
web/src/pages/admin/FileManager.tsx          # H-05
web/src/pages/admin/OpsTools.tsx             # H-06
web/src/pages/admin/Unsupported.tsx          # H-07
```

- 路由建议：`/notify`、`/admin/role-permission`、`/admin/settings`、`/admin/file`、`/admin/ops`；由 `/Cube/MenuTree` 返回的菜单项进入。
- 不建议把这些页面塞进 `DynamicPage` 的 `switch`；特殊页是独立路由，但共用 `Layout`。

### 5.3 关键接口 / 方法映射（不新增端点）

| 功能 | 现有方法 / 端点 |
|---|---|
| 登录配置 / 登录 / 注册 / MFA | `api.user.getLoginConfig`、`api.user.login`、`api.user.register`、`api.user.mfaVerify`（`POST /Mfa/Verify`） |
| 菜单树 | `GET /Cube/MenuTree`（`api.menu.getMenuTree`） |
| 列表 / 元数据 / CRUD | `api.page.getPage/getList/getDetail/add/update/remove/restore`；`GET /api/Admin/User/meta` 形态 |
| 导入 / 导出 | `PageLogic.importFile`、`PageLogic.getExportUrl` |
| 删除选中 / 全部 | `PageLogic.deleteSelect`、`PageLogic.deleteAll`（当前查询条件） |
| 开发操作 | `getAction/postAction`（`Backup`、`Restore`、`BackupAndExport`、`Clear`） |
| 图表 | `api.page.getChartData`、`normalizeChartList` |
| 附件 | `api.page.uploadFile` → `/Cube/Image`、`/Cube/File` |
| 单对象配置 | `api.page.getPage` + 项目请求层 `PUT apiPrefix` |
| 角色权限 | `GET /api/Admin/Role/PermissionTree`、`POST /api/Admin/Role/SavePermission` |
| 用户角色 | `api.page.update('/api/Admin/User', { roleId, roleIds }, userId)` |
| 文件管理 | `/api/Admin/File/*` |
| 通知 | `/Notify/Count`、`/Notify/Recent`、`/Notify/StreamTicket`、`/Notify/Stream`、`/Notify/RegisterDevice`、`/Notify/UnregisterDevice`；已读/全部已读/删除按 `/Notify/*` 现有动作命名 |
| AI | `/Ai/AiChat`、`/Ai/OperationResult`、`/api/Admin/Index/AiDiagnose` |
| 站点 / 个人 / 安全 | `api.site.getSite`、`api.user.profile/updateProfile/changePassword/verifyContact/sendCode/binds/unbind/mfaSetup/mfaActivate/mfaDisable/closeAccount` |

> 通知域的 `Read/ReadAll/Delete` 等动作按现有 `/Notify/*` 控制器命名；若后端实际动作名不同，以控制器为准，设计稿不新增语义。

## 6. 迁移与风险

### 6.1 Tailwind 4

- 生产用 `@tailwindcss/vite` + `@import "tailwindcss"`；设计稿的浏览器版只用于评审，**禁止进产物**。
- `index.css` 已使用 `@custom-variant dark (&:is(.dark *))`，因此暗色必须把 `.dark` 放在祖先节点（当前 `App.tsx` 根 `div`）。设计稿同时支持 `html.dark` 与 `html[data-theme=dark]`，落地时保持 `.dark` 单一口径即可。
- Tailwind 4 的 preflight 会重置表单元素与边框；设计稿中的语义类都显式设置边框/背景，迁移到组件时应继续显式声明，避免“设计稿有边框、实现没边框”。
- `oklch()` 需要现代浏览器；若还需支持旧内核，在 `@supports not (color: oklch(0 0 0))` 中补 hex 回退。当前 NewLife 管理端基线可按现代浏览器处理。
- 圆角：`--radius: 0.625rem`（10px）是仓库现值；控件用 `--radius-md`（8px），卡片用 `--radius-lg`（10px）。不要为了“8px”把 `--radius` 直接改成 8px，否则 `--radius-sm` 变成 4px、`--radius-xl` 变成 12px，与现有组件不一致。

### 6.2 Radix 无障碍

- Dialog / AlertDialog：必须有 `DialogTitle`；视觉隐藏时用 `sr-only`，不能省略。遮罩点击关闭、Esc 关闭、焦点陷阱、关闭后焦点归还触发按钮，Radix 已提供，落地不要自写 div 弹窗。
- DropdownMenu / Select：键盘 ↑↓/Enter/Esc、`aria-expanded`、`aria-haspopup`；图标按钮必须有 `aria-label` 或 Tooltip。
- Tabs：`role="tablist"`、`aria-selected`、方向键切换；设计稿的静态 Tab 仅表达视觉。
- Switch：`role="switch"`、`aria-checked`；不要用 checkbox 假装开关。
- 对比度：暗色下 `--muted-foreground` 0.708 对 `--background` 0.145 足够；危险按钮必须用白字（见 §3.3）。
- 焦点态：全局 `:focus-visible` 2px ring；不要在组件里 `outline: none` 而不补 ring。

### 6.3 数据与权限

- 所有字段/列头/枚举/描述来自 `/meta`；前端词表只存界面文案。设计稿中的中文业务数据是演示数据，不要硬编码进组件。
- 权限按位解析：`hasPermissionAction` / `parsePermissionString`；无权限不渲染，不占位。
- 删除全部必须带当前查询条件；无条件时禁用并由后端拒绝；清空表只在 `canDevelop`（开发模式 + 系统管理员）显示。
- 401 由 `createCubeApi` 统一处理：先刷新令牌，失败清理并跳 `/login?redirect=`；429 读取 `Retry-After`，不清空表单；SSE 只用一次性 ticket。

### 6.4 ECharts 版本

- 仓库 `package.json` 是 `echarts ^5.6.0`，设计稿按任务要求用 6.1.0 CDN。两者的 `line`/`bar` 配置 API 在本设计范围内兼容；若升级到 6.x，需回归 `tooltip`、`grid`、`yAxis` 与按需引入的 bundle 体积。
- 实现时用 `ResizeObserver` 监听容器，切屏/切表图时 `dispose`，避免隐藏容器宽高为 0 导致图表塌陷。
- 设计稿提供 `chart-panel:empty` 的“图表加载中”占位；生产应改为 Skeleton，不要留空卡片。

### 6.5 其它取舍与风险

| 项 | 取舍 | 风险 / 后续 |
|---|---|---|
| 2K 预览 | 设计稿 stage 固定 2560，在 1440 视口横向滚动 | 这是评审用的宽度示意，不是布局缺陷；生产由容器自适应 |
| 危险按钮前景 | 保留 `--destructive-foreground` 原值，新增 `--danger-on` | 需同步修正 `index.css` 与现有 danger badge/button，否则实现仍红底红字 |
| 设计稿样式类 | 用语义类（`.card`/`.btn`/`.data-table`）表达规格，少量 Tailwind 工具类 | 生产用 Radix + Tailwind 组件，不复制设计稿 CSS |
| 通知偏好接口 | 设计稿只写“按 `/Notify/*` 现有控制器”，不虚构路径 | 落地前与后端确认动作名 |
| 文档口径 | 任务口径 13 条缺口 vs 仓库功能清单 28/28 | 落地前复核并更新 `Doc/功能清单.md` |
| ECharts 版本 | 设计 6.1.0 / 仓库 5.6.0 | 升级或保持 5.6 均可，但需一次真实渲染回归 |
| 上传字段 | 当前 `FieldInput` 的 `image/file` 只是地址输入 | D-05 必须新增上传组件与回填逻辑，不能只改样式 |

## 7. 验收清单

### 7.1 设计稿自检（已执行）

- [x] `<section class="screen">` 开闭各 10 个；10 个 id：`screen-login|shell|list|form|workbench|notify|account|admin|status|usernav`。
- [x] `.spec-bar` 10 个，每屏首都有功能编号 + 标题 + 用途。
- [x] 无重复 id（195 个 id 去重校验通过）。
- [x] `lorem` / `TODO` 计数 0；无占位符。
- [x] 所有 `href="#..."` 锚点均存在；无失效相对链接。
- [x] 图标按钮均有 `aria-label` / 文本；`img` 均无缺失 alt（本稿全部使用内联 SVG）。
- [x] 1440 / 390 视口无横向溢出、无控制台错误；2560 内容不畸形（按设计横向滚动）。
- [x] 明暗切换、10 屏切换、`#screen-*` 刷新恢复、Ctrl K、弹窗 Esc、标签关闭、开关、图表渲染均可用。
- [x] 离线 `file://` 打开 `#screen-usernav`：1440 / 390 视图无页面级横向溢出、无 console error；切换本人账户 / 管理员上下文后激活项为“关联账号”，`aria-current="page"` 正确；0 个外链 `src` / `href`，无外部请求。
- [x] ECharts 工作台监控与列表图表均渲染出 canvas。

### 7.2 功能覆盖验收（按屏）

| 屏 | 通过标准 |
|---|---|
| 登录 | A-01~A-08 入口齐全；验证码/错误/限流/未激活/MFA/租户就地提示；注册/找回/激活/OAuth/SSO 有完整流程卡 |
| 壳层 | 递归菜单、折叠、面包屑、Ctrl K、多标签、语言/主题/租户/铃铛/用户菜单、AI 面板全部可见 |
| 列表 | C-02 的 12 类搜索控件、C-03 的 16 列、C-05 工具栏、C-06 五格式、C-07 导入结果、C-08/C-09 危险确认、C-04 列设置、C-11 统计行、C-12 图表、C-01 四态 |
| 表单 | D-02/D-03 全字段、D-04 校验与未保存确认、D-05 附件、D-06 配置页；大文本全宽 |
| 工作台 | E-01 六类卡、E-02 编辑/隐藏/恢复、E-03 SSE 诊断 |
| 通知 | F-01 铃铛、F-02 列表/筛选/已读/偏好、F-03 SSE/重连/轮询、F-04 设备注册 |
| 个人 | G-01 资料与统计、G-02 改密/联系方式/三方绑定、G-03 MFA/注销 |
| 系统管理 | H-02 权限位树、H-03 角色分配、H-04 设置中心、H-05 文件管理、H-06 运维工具、H-07 降级页 |
| 状态 | 401/403/404/429/500/离线、加载/空、权限按钮矩阵、危险确认 |

### 7.3 落地前门禁

1. 在仓库根目录执行 `pnpm install`，通过主题 token 门禁（AGENTS.md 铁律）。
2. `pnpm build` 通过（含 `tsc -b`）。
3. 现有单测与 E2E 全绿；新增通知、权限树、文件管理、配置页的 E2E。
4. 逐屏对照本设计稿评审；设计稿与实现不一致时先改设计稿，再改代码。
5. 完成后回流 `Doc/功能清单.md` 的实现/测试/注释三维状态与统计。

---

（完）
