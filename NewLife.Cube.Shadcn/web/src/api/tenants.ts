/**
 * 我的租户接口（/Auth/Tenants、/Auth/SwitchTenant）
 *
 * 共享包 @newlifex/cube@0.2.0 的 switchTenant 把 tenantId 放进 JSON 体，而后端是简单参数、
 * 按查询字符串绑定，且共享包没有 tenants 方法；这里直连静默服务请求层，按真实契约下发。
 */
import { createRequest } from '@newlifex/cube';
import { silentServiceClient } from '@/api';
import { assertSwitchSucceeded, buildSwitchTenantRequest, parseTenantsResponse, type TenantMembershipResult } from '@/lib/tenants';

type RequestConfig = Parameters<ReturnType<typeof createRequest>>[0];

/** 惰性创建，避免仅引用 store 的场景（及其单测 mock）在模块加载时触及请求层 */
function request<T>(config: RequestConfig) {
  return createRequest(silentServiceClient)<T>(config);
}

/** 读取当前用户全部租户成员关系（含停用关系与停用租户）；响应不符合约定一律抛错 */
export async function fetchTenants(): Promise<TenantMembershipResult> {
  const res = await request<Partial<TenantMembershipResult>>({
    url: '/Auth/Tenants',
    method: 'get',
  });
  return parseTenantsResponse(res);
}

/**
 * 切换当前租户。成功后新租户由服务端写入 HttpOnly Cookie
 *
 * 仅 code===0 且 data===true 才算成功，其余（204、HTML、空体、data=false、code!=0）抛错。
 *
 * @param tenantId 租户编号。0=管理后台（仅系统管理员），大于 0=租户
 */
export async function switchTenantRequest(tenantId: number): Promise<void> {
  const res = await request<boolean>({
    url: '/Auth/SwitchTenant',
    method: 'post',
    ...buildSwitchTenantRequest(tenantId),
  });
  assertSwitchSucceeded(res);
}
