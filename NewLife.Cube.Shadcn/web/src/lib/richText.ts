/**
 * 富文本提交前清理
 *
 * 表单与配置页在保存前统一调用：把 HTML / RichText 字段按白名单重建，
 * 避免 contenteditable 或 HTML 源码模式带入脚本、事件属性与未知标签。
 */
import { asRecord, resolveModelKey, type FieldMapping } from '@newlifex/cube';
import { sanitizeRichTextHtml } from '@/lib/sanitize';

/**
 * 清理模型中的富文本字段。
 *
 * @param fields 表单字段映射
 * @param model 待提交模型
 * @returns 清理后的模型；无需清理时返回原对象（可用引用比较跳过无效更新）
 */
export function sanitizeRichFields(fields: FieldMapping[], model: Record<string, unknown>): Record<string, unknown> {
  let changed = false;
  const next = { ...model };
  for (const field of fields) {
    const meta = asRecord(field.field);
    const itemType = String(meta.itemType ?? '').toLowerCase();
    if (itemType !== 'html' && itemType !== 'richtext') continue;
    const key = resolveModelKey(field.field, model);
    const raw = next[key];
    if (raw === null || raw === undefined || raw === '') continue;
    const safe = sanitizeRichTextHtml(String(raw));
    if (safe !== String(raw)) {
      next[key] = safe;
      changed = true;
    }
  }
  return changed ? next : model;
}
