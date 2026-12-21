/**
 * 单对象配置接口响应解包
 *
 * 后端 `ControllerBaseX` 把配置对象包在统一响应 `{ code, message, data, traceId }` 的 `data` 中；
 * 兼容直接返回配置对象的形态，统一取出配置对象供 ConfigPage 读取与回写。
 */

/**
 * 取出配置接口响应中的配置对象
 *
 * @param raw 响应体（统一响应包或直接的配置对象）
 * @returns 配置对象；非法输入返回空对象
 */
export function unwrapConfigPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const record = raw as Record<string, unknown>;
  const data = record.data;
  if (typeof record.code === 'number' && data && typeof data === 'object' && !Array.isArray(data)) {
    return data as Record<string, unknown>;
  }
  return record;
}
