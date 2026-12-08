/**
 * 专用配置安全校验测试：不需要浏览器与后端，只验证 tenant-mock-guard.ts。
 */
import { expect, test } from '@playwright/test';
import { assertNoCliOutput, validateMockBaseUrl } from '../tenant-mock-guard';

test.describe('E2E_MOCK_BASE_URL（只接受纯 origin）', () => {
  test('localhost / 127.0.0.1 的 http 纯 origin 通过，允许末尾单个 /', () => {
    expect(validateMockBaseUrl('http://127.0.0.1:1234')).toBe('http://127.0.0.1:1234');
    expect(validateMockBaseUrl('http://127.0.0.1:1234/')).toBe('http://127.0.0.1:1234');
    expect(validateMockBaseUrl('http://localhost:5173')).toBe('http://localhost:5173');
  });

  test('缺失或无法解析被拒绝', () => {
    expect(() => validateMockBaseUrl(undefined)).toThrow(/required/);
    expect(() => validateMockBaseUrl('')).toThrow(/required/);
    expect(() => validateMockBaseUrl('not a url')).toThrow(/not a valid URL/);
  });

  test('其它协议、主机与凭据被拒绝', () => {
    expect(() => validateMockBaseUrl('https://127.0.0.1:1')).toThrow(/http:/);
    expect(() => validateMockBaseUrl('http://example.com:1')).toThrow(/localhost or 127\.0\.0\.1/);
    expect(() => validateMockBaseUrl('http://localhost.evil.com:1')).toThrow(/localhost or 127\.0\.0\.1/);
    expect(() => validateMockBaseUrl('http://127.0.0.2:1')).toThrow(/localhost or 127\.0\.0\.1/);
    expect(() => validateMockBaseUrl('http://user:pw@127.0.0.1:1')).toThrow(/credentials/);
  });

  test('必须带端口（含默认端口 80 被省略的写法）', () => {
    expect(() => validateMockBaseUrl('http://127.0.0.1')).toThrow(/port/);
    expect(() => validateMockBaseUrl('http://localhost:80')).toThrow(/port/);
  });

  test('任何路径、查询、片段都被拒绝（含 /x、/app/..）', () => {
    expect(() => validateMockBaseUrl('http://127.0.0.1:1234/x')).toThrow(/bare origin/);
    expect(() => validateMockBaseUrl('http://127.0.0.1:1234/app/..')).toThrow(/bare origin|exactly an origin/);
    expect(() => validateMockBaseUrl('http://127.0.0.1:1234/app/../')).toThrow(/bare origin|exactly an origin/);
    expect(() => validateMockBaseUrl('http://127.0.0.1:1234?x=1')).toThrow(/bare origin/);
    expect(() => validateMockBaseUrl('http://127.0.0.1:1234/#a')).toThrow(/bare origin/);
  });

  test('origin 必须与输入逐字相等：拒绝大小写变形、多余斜杠、前导零端口', () => {
    expect(() => validateMockBaseUrl('http://LOCALHOST:1234')).toThrow(/exactly an origin/);
    expect(() => validateMockBaseUrl('HTTP://127.0.0.1:1234')).toThrow(/exactly an origin/);
    expect(() => validateMockBaseUrl('http://127.0.0.1:1234//')).toThrow(/bare origin|exactly an origin/);
    expect(() => validateMockBaseUrl('http://127.0.0.1:01234')).toThrow(/exactly an origin/);
  });
});

test.describe('命令行 --output', () => {
  test('只要出现 --output（任何形式）就拒绝', () => {
    expect(() => assertNoCliOutput(['node', 'cli', 'test', '--config', 'x'])).not.toThrow();
    expect(() => assertNoCliOutput(['test', '--output', 'x'])).toThrow(/--output/);
    expect(() => assertNoCliOutput(['test', '--output=x'])).toThrow(/--output/);
    expect(() => assertNoCliOutput(['test', '--output'])).toThrow(/--output/);
    expect(() => assertNoCliOutput(['--output=', 'test'])).toThrow(/--output/);
  });
});
