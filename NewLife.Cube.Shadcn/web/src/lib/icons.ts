/**
 * 菜单图标映射
 *
 * 后端菜单 `icon` 沿用 FontAwesome（`fa-user`）等历史写法；皮肤不引图标字体，
 * 这里映射到 lucide 图标，未知图标回退为圆点，避免菜单项出现空白。
 */
import {
  Activity, BookOpen, Boxes, Briefcase, Building2, Calendar, CalendarClock, ChartLine, CircleDot, ClipboardList, Clock,
  Cloud, Cog, Database, FileText, Folder, Gauge, Globe2, HardDrive, History, Home, Image, KeyRound, LayoutDashboard,
  LayoutGrid, ListTodo, Mail, MapPin, Menu, MessageSquare, Monitor, Package, Paperclip, Puzzle, Server, Settings,
  ShieldCheck, ShoppingCart, SlidersHorizontal, Sparkles, Star, Table2, Tags, Terminal, User, Users, Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

/**
 * 精确别名：后端菜单 Icon 字段（Element Plus 组件名或实体语义名）→ lucide。
 *
 * 键为小写、去前缀、去分隔符后的紧凑写法。
 */
const MENU_ALIASES: Record<string, LucideIcon> = {
  // Element Plus 组件名（数据库当前主流）
  monitor: Monitor,
  user: User,
  // 部门与用户必须区分：用户单人、部门多人
  userfilled: Users,
  circleplus: ShieldCheck,
  operation: SlidersHorizontal,
  menu: Menu,
  timer: History,
  tools: Wrench,
  databoard: Database,
  odometer: Gauge,
  dataline: MapPin,
  star: Star,
  document: FileText,
  clock: Clock,
  homefilled: Home,
  files: Folder,
  // 实体语义名（后端可直接下发实体名作图标名）
  role: ShieldCheck,
  log: BookOpen,
  db: Database,
  lov: ListTodo,
  area: MapPin,
  app: LayoutGrid,
  attachment: Paperclip,
  cron: CalendarClock,
  cronjob: CalendarClock,
  widget: Puzzle,
  tenant: Building2,
};

/** 图标名（小写，去掉 fa- 前缀）→ lucide */
const ICONS: Record<string, LucideIcon> = {
  home: Home,
  dashboard: LayoutDashboard,
  gauge: Gauge,
  table: Table2,
  table2: Table2,
  list: ClipboardList,
  todo: ListTodo,
  user: User,
  users: Users,
  group: Users,
  team: Users,
  role: ShieldCheck,
  shield: ShieldCheck,
  lock: KeyRound,
  key: KeyRound,
  setting: Settings,
  settings: Settings,
  cog: Cog,
  gear: Cog,
  wrench: Wrench,
  tool: Wrench,
  tools: Wrench,
  database: Database,
  db: Database,
  server: Server,
  cloud: Cloud,
  harddrive: HardDrive,
  hdd: HardDrive,
  folder: Folder,
  file: FileText,
  files: FileText,
  image: Image,
  picture: Image,
  chart: ChartLine,
  linechart: ChartLine,
  bar: ChartLine,
  activity: Activity,
  monitor: Activity,
  book: BookOpen,
  log: BookOpen,
  mail: Mail,
  message: MessageSquare,
  comment: MessageSquare,
  chat: MessageSquare,
  cart: ShoppingCart,
  shop: ShoppingCart,
  product: Package,
  box: Package,
  boxes: Boxes,
  puzzle: Puzzle,
  plugin: Puzzle,
  tag: Tags,
  tags: Tags,
  star: Star,
  calendar: Calendar,
  map: MapPin,
  location: MapPin,
  globe: Globe2,
  language: Globe2,
  code: Terminal,
  terminal: Terminal,
  briefcase: Briefcase,
  sparkles: Sparkles,
  ai: Sparkles,
  grid: LayoutGrid,
  apps: LayoutGrid,
  catalog: LayoutGrid,
};

/**
 * 解析菜单图标
 *
 * @param name 后端图标名（如 `fa-user`、`fa-solid fa-table`、`Monitor`）
 * @param alias 备用名称（通常是菜单实体名），`name` 未命中时继续用它解析
 * @returns lucide 图标组件
 * @example resolveMenuIcon('fa-users') // Users
 */
export function resolveMenuIcon(name?: string | null, alias?: string | null): LucideIcon {
  return lookupIcon(name) ?? lookupIcon(alias) ?? CircleDot;
}

/** 单次图标查找；未命中返回 undefined */
function lookupIcon(name?: string | null): LucideIcon | undefined {
  if (!name) return undefined;
  const raw = String(name).trim();
  if (!raw) return undefined;
  const compactRaw = raw.toLowerCase().replace(/[\s_-]+/g, '');
  const exact = MENU_ALIASES[compactRaw];
  if (exact) return exact;
  const tokens = raw
    .toLowerCase()
    .split(/[\s,]+/)
    .filter(Boolean);
  for (const token of tokens) {
    const key = token.replace(/^fa[a-z-]*-/, '').replace(/^fa-/, '').replace(/^icon-/, '').replace(/-o$/, '');
    const compact = key.replace(/-/g, '');
    if (MENU_ALIASES[compact]) return MENU_ALIASES[compact];
    const hit = ICONS[key] ?? ICONS[compact] ?? ICONS[compact.replace(/(outline|solid|regular)$/, '')];
    if (hit) return hit;
  }
  return undefined;
}
