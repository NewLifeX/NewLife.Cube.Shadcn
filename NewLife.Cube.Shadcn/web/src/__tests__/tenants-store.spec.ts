// 用户 Store 租户切换：走租户专用请求，成功后整页刷新，失败不刷新并向上抛出；全局只接受一次切换
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { switchMock, clearCacheMock } = vi.hoisted(() => ({ switchMock: vi.fn(), clearCacheMock: vi.fn() }));

vi.mock('@/api', () => ({
  default: { tokenManager: { getToken: () => 'T', setToken: () => {}, clearToken: () => {} }, user: {}, menu: {} },
}));
vi.mock('@/api/tenants', () => ({ switchTenantRequest: switchMock }));
vi.mock('@newlifex/cube', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@newlifex/cube')>()),
  clearPageMetaCache: clearCacheMock,
}));

import { isTenantSwitchBusy, TenantInvalidResponseError } from '@/lib/tenants';
import { useUserStore } from '@/stores/user';

/** 受控放行：返回可手动完成的请求 */
function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('用户 Store 租户切换', () => {
  const reload = vi.fn();

  beforeEach(() => {
    switchMock.mockReset();
    clearCacheMock.mockReset();
    reload.mockReset();
    useUserStore.setState({ switchingTenantId: null });
    vi.stubGlobal('window', { location: { reload } });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('切换成功后整页刷新，tenantId=0 原样下发', async () => {
    switchMock.mockResolvedValue(undefined);

    await useUserStore.getState().switchTenant(0);

    expect(switchMock).toHaveBeenCalledWith(0);
    expect(clearCacheMock).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('响应不符合约定（如 204/HTML/data=false）按失败：不清缓存、不刷新、释放锁', async () => {
    switchMock.mockRejectedValue(new TenantInvalidResponseError());

    await expect(useUserStore.getState().switchTenant(2)).rejects.toBeInstanceOf(TenantInvalidResponseError);

    expect(clearCacheMock).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(useUserStore.getState().switchingTenantId).toBeNull();
  });

  it('切换失败时不刷新页面、释放锁并向上抛出，由调用方提示一次', async () => {
    switchMock.mockRejectedValue(new Error('租户已停用'));

    await expect(useUserStore.getState().switchTenant(3)).rejects.toThrow('租户已停用');
    expect(reload).not.toHaveBeenCalled();
    expect(useUserStore.getState().switchingTenantId).toBeNull();

    // 失败后可再次切换
    switchMock.mockResolvedValue(undefined);
    await useUserStore.getState().switchTenant(4);
    expect(switchMock).toHaveBeenLastCalledWith(4);
  });

  it('并发切换：进行中的第二次被拒绝且不发请求，以最先被接受的为准', async () => {
    const first = deferred();
    switchMock.mockReturnValueOnce(first.promise);

    const accepted = useUserStore.getState().switchTenant(2);
    expect(useUserStore.getState().switchingTenantId).toBe(2);

    const rejected = await useUserStore.getState().switchTenant(5).catch((err: unknown) => err);
    expect(isTenantSwitchBusy(rejected)).toBe(true);
    expect(switchMock).toHaveBeenCalledTimes(1);
    expect(switchMock).toHaveBeenCalledWith(2);

    first.resolve();
    await accepted;

    expect(reload).toHaveBeenCalledTimes(1);
    // 成功后保持锁定直到页面刷新，期间仍拒绝新的切换
    expect(useUserStore.getState().switchingTenantId).toBe(2);
    await expect(useUserStore.getState().switchTenant(0)).rejects.toThrow('already in progress');
    expect(switchMock).toHaveBeenCalledTimes(1);
  });

  it('进行中的切换失败后释放锁，随后一次切换被接受', async () => {
    const first = deferred();
    switchMock.mockReturnValueOnce(first.promise);

    const failing = useUserStore.getState().switchTenant(2).catch((err: unknown) => err);
    await expect(useUserStore.getState().switchTenant(3)).rejects.toThrow('already in progress');

    first.reject(new Error('boom'));
    expect(await failing).toBeInstanceOf(Error);
    expect(useUserStore.getState().switchingTenantId).toBeNull();

    switchMock.mockResolvedValue(undefined);
    await useUserStore.getState().switchTenant(3);
    expect(switchMock).toHaveBeenCalledTimes(2);
    expect(switchMock).toHaveBeenLastCalledWith(3);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
