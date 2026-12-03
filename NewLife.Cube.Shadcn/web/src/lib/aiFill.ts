/**
 * AI 表单智能填充桥
 *
 * AI 助手收到 `fill_form` 工具结果后，把字段值广播给当前页面的表单。
 * 列表/表单页通过 `subscribeAiFill` 注册处理器；处理器返回 true 表示已接管
 * （例如列表页会打开新增弹窗），避免误报“已填充”。
 */

export type AiFillHandler = (values: Record<string, unknown>) => boolean;

const handlers = new Set<AiFillHandler>();

/**
 * 订阅 AI 填充事件
 *
 * @param handler 处理器，返回是否已消费
 * @returns 取消订阅函数
 */
export function subscribeAiFill(handler: AiFillHandler): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

/**
 * 广播 AI 填充值
 *
 * @param values 字段值（键为实体字段名）
 * @returns 是否至少有一个处理器消费
 */
export function applyAiFillValues(values: Record<string, unknown>): boolean {
  if (!values) return false;
  let handled = false;
  for (const handler of handlers) {
    try {
      if (handler(values)) handled = true;
    } catch {
      /* 单个处理器异常不影响其它页面组件 */
    }
  }
  return handled;
}
