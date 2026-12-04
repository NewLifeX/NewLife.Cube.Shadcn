/**
 * Mermaid 渲染（AI 回复）
 *
 * 站点通过 `Site.features.ai.mermaidUrl` 下发脚本地址；未配置时保持代码块原文。
 * 只在 AI 消息容器内查找 `code.language-mermaid`，渲染成功替换为 SVG，失败保留代码块。
 */
declare global {
  interface Window {
    mermaid?: {
      initialize?: (options: Record<string, unknown>) => void;
      render: (id: string, code: string) => Promise<{ svg: string }>;
    };
  }
}

let loader: Promise<Window['mermaid']> | null = null;
let loadingUrl = '';

/** 动态加载 Mermaid 脚本 */
function loadMermaid(url: string): Promise<Window['mermaid']> {
  if (window.mermaid) return Promise.resolve(window.mermaid);
  if (loader && loadingUrl === url) return loader;
  loadingUrl = url;
  loader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    script.onload = () => {
      if (window.mermaid) {
        window.mermaid.initialize?.({ startOnLoad: false, securityLevel: 'strict' });
        resolve(window.mermaid);
      } else {
        reject(new Error('Mermaid 加载失败'));
      }
    };
    script.onerror = () => reject(new Error('Mermaid 加载失败'));
    document.head.appendChild(script);
  });
  return loader;
}

/**
 * 渲染容器内的 Mermaid 代码块
 *
 * @param container 已挂载的 DOM 容器
 * @param url Mermaid 脚本地址
 */
export async function renderMermaidBlocks(container: HTMLElement | null, url?: string): Promise<void> {
  if (!container || !url) return;
  const blocks = Array.from(container.querySelectorAll('code.language-mermaid'));
  if (!blocks.length) return;
  let mermaid: NonNullable<Window['mermaid']>;
  try {
    const loaded = await loadMermaid(url);
    if (!loaded) return;
    mermaid = loaded;
  } catch {
    return;
  }
  for (const [index, block] of blocks.entries()) {
    const code = block.textContent ?? '';
    if (!code.trim()) continue;
    try {
      const { svg } = await mermaid.render(`mermaid-${Date.now()}-${index}`, code);
      const host = block.closest('pre') ?? block;
      host.outerHTML = `<div class="mermaid-chart my-2 overflow-x-auto">${svg}</div>`;
    } catch {
      /* 语法错误时保留代码块 */
    }
  }
}
