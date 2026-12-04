/**
 * 安全工具：HTML/Markdown 清理、链接白名单与上传限制
 *
 * 列表的 HTML 列、Markdown 列与富文本详情都来自后端数据，可能出现用户录入内容；
 * 统一在这里做白名单清理，避免把 `script`/`onerror`/`javascript:` 注入页面。
 */

/** HTML 转义 */
export function escapeHtml(text: string): string {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** 危险标签（连同内容一起移除） */
const DANGEROUS_TAGS = ['script', 'style', 'iframe', 'object', 'embed', 'form', 'link', 'meta', 'base'];

/**
 * 允许的链接协议
 *
 * 相对地址（`/`、`#`、`?`）、http(s)、mailto、tel 与 Blob/Data 图片；
 * `javascript:`/`vbscript:`/`data:text/html` 一律拒绝。
 */
export function sanitizeUrl(url: string): string {
  const text = String(url ?? '').trim();
  if (!text) return '';
  // 去掉控制字符，避免 `java\nscript:` 绕过
  const compact = text.replace(/[\u0000-\u001f\u007f]/g, '');
  if (/^(?:javascript|vbscript|data:text\/html)/i.test(compact)) return '';
  if (/^(?:https?:|mailto:|tel:|\/|#|\?|\.{1,2}\/)/i.test(compact)) return compact;
  if (/^[\w.-]+(?:[/:?#]|$)/.test(compact)) return compact;
  return '';
}

/** 是否图片链接 */
export function isImageUrl(url: string): boolean {
  return /^(?:data:image\/|blob:)/i.test(url) || /\.(?:png|jpe?g|gif|webp|bmp|svg|avif)(?:[?#]|$)/i.test(url);
}

/**
 * HTML 白名单清理
 *
 * 只做保守清理：移除危险标签、事件属性、`javascript:` 链接与内联 style 外的高危属性；
 * 保留常规排版标签（p/div/span/br/strong/em/ul/ol/li/table/tr/td/th/a/img/code/pre/blockquote/h1~h6）。
 *
 * @param html 原始 HTML
 * @returns 清理后的 HTML
 * @example sanitizeHtml('<img src=x onerror=alert(1)>') // '<img src=x>'
 */
export function sanitizeHtml(html: string): string {
  let text = String(html ?? '');
  if (!text) return '';

  for (const tag of DANGEROUS_TAGS) {
    text = text.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, 'gi'), '');
    text = text.replace(new RegExp(`<${tag}\\b[^>]*/?>`, 'gi'), '');
  }

  // 注释不参与渲染，直接去掉
  text = text.replace(/<!--[\s\S]*?-->/g, '');

  // 开标签属性白名单清理
  return text.replace(/<([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g, (_match, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    const attrs = rawAttrs.replace(
      /\s+([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g,
      (_attrMatch, rawName: string, dq?: string, sq?: string, bare?: string) => {        const name = rawName.toLowerCase();
        if (name.startsWith('on') || name === 'srcdoc' || name === 'formaction') return '';
        if (name === 'style' && /(?:expression|javascript|url\s*\(\s*['"]?\s*javascript)/i.test(dq ?? sq ?? bare ?? '')) return '';
        const value = dq ?? sq ?? bare ?? '';
        if (name === 'href' || name === 'src' || name === 'xlink:href') {
          if (!value) return '';
          const safe = sanitizeUrl(value);
          return safe ? ` ${name}="${escapeHtml(safe)}"` : '';
        }
        if (!value) return ` ${name}`;
        return ` ${name}="${escapeHtml(value)}"`;
      },
    );
    return `<${tag}${attrs}>`;
  });
}

/** 纯文本安全渲染（保留换行） */
export function toSafeText(text: string): string {
  return escapeHtml(String(text ?? '')).replace(/\r?\n/g, '<br>');
}

/** 富文本允许保留的标签（contenteditable 工具栏产出） */
const RICH_TEXT_TAGS = new Set([
  'p', 'div', 'br', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'ins',
  'ul', 'ol', 'li', 'a', 'blockquote', 'code', 'pre',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'sub', 'sup',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
]);

/** 富文本允许保留的属性 */
const RICH_TEXT_ATTRS = new Set(['href', 'title', 'target', 'rel']);

/**
 * 富文本 HTML 白名单清理
 *
 * 在 {@link sanitizeHtml} 的基础上按标签/属性白名单重建：
 * 只保留排版标签与链接属性，脚本、内联样式、图片与未知标签全部丢弃。
 *
 * @param html 富文本编辑器内容
 * @example sanitizeRichTextHtml('<p onclick="x()"><b>Hi</b><script>1</script></p>') // '<p><b>Hi</b></p>'
 */
export function sanitizeRichTextHtml(html: string): string {
  const cleaned = sanitizeHtml(html);
  if (!cleaned) return '';
  return cleaned.replace(/<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g, (_match, slash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!RICH_TEXT_TAGS.has(tag)) return '';
    if (slash) return `</${tag}>`;
    const attrs: string[] = [];
    const attrPattern = /\s+([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
    let hit: RegExpExecArray | null;
    while ((hit = attrPattern.exec(rawAttrs ?? ''))) {
      const name = (hit[1] ?? '').toLowerCase();
      if (!RICH_TEXT_ATTRS.has(name)) continue;
      const value = hit[2] ?? hit[3] ?? hit[4] ?? '';
      attrs.push(value ? ` ${name}="${value}"` : ` ${name}`);
    }
    return `<${tag}${attrs.join('')}>`;
  });
}

// ── 上传限制 ─────────────────────────────────────────────────────────

/** 上传限制 */
export interface UploadLimit {
  /** accept 串（如 `.png,.jpg,image/*`） */
  accept?: string;
  /** 单文件最大字节数 */
  maxSize?: number;
}

/** 上传校验结果 */
export interface UploadCheck {
  ok: boolean;
  /** 失败原因（已本地化前的原始中文） */
  message: string;
}

/** 默认单文件上限：50MB */
export const DEFAULT_MAX_UPLOAD = 50 * 1024 * 1024;

/** 人类可读容量（1.5 MB） */
export function humanSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

/**
 * 校验上传文件类型与大小
 *
 * `accept` 支持扩展名（`.png`）、通配（`image/*`）与精确 MIME（`application/pdf`）；
 * 留空表示不限制类型。超限/类型不符时返回可直接展示的原因。
 *
 * @param file 文件
 * @param limit 限制
 * @example validateUpload(file, { accept: 'image/*', maxSize: 2 * 1024 * 1024 })
 */
export function validateUpload(file: { name: string; size: number; type?: string }, limit: UploadLimit = {}): UploadCheck {
  const maxSize = limit.maxSize ?? DEFAULT_MAX_UPLOAD;
  if (file.size > maxSize) return { ok: false, message: `文件超过大小限制（最大 ${humanSize(maxSize)}）` };
  if (file.size <= 0) return { ok: false, message: '文件内容为空' };

  const accept = (limit.accept ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (!accept.length) return { ok: true, message: '' };

  const name = file.name.toLowerCase();
  const mime = (file.type ?? '').toLowerCase();
  const hit = accept.some((rule) => {
    if (rule === '*/*' || rule === '*') return true;
    if (rule.startsWith('.')) return name.endsWith(rule);
    if (rule.endsWith('/*')) return mime.startsWith(rule.slice(0, -1));
    return mime === rule;
  });
  return hit ? { ok: true, message: '' } : { ok: false, message: `不支持的文件类型：${file.name}` };
}

/** 图片扩展名 → 判断是否图片 Upload */
export function isImageFile(file: { name: string; type?: string }): boolean {
  if ((file.type ?? '').startsWith('image/')) return true;
  return /\.(?:png|jpe?g|gif|webp|bmp|svg|avif)$/i.test(file.name);
}
