import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { seal, sealJson, unseal, unsealJson } from '@/lib/case/seal';
import { AppError } from '@/lib/errors';
import { easyCase } from './fixtures/easyCase';

const TEST_SECRET = 'test-secret-0123456789abcdef0123456789abcdef';

function expectInvalidSealed(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('INVALID_SEALED');
    return;
  }
  throw new Error('預期會丟出 INVALID_SEALED，但沒有丟錯');
}

/** 把 base64url 字串中間某個字元換掉，模擬竄改。 */
function tamper(sealed: string, position: number): string {
  const original = sealed[position];
  const replacement = original === 'A' ? 'B' : 'A';
  return sealed.slice(0, position) + replacement + sealed.slice(position + 1);
}

describe('seal / unseal', () => {
  beforeEach(() => {
    vi.stubEnv('CASE_SECRET', TEST_SECRET);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('加解密往返後內容完全相同', () => {
    const sealed = seal(easyCase);
    expect(unseal(sealed)).toEqual(easyCase);
  });

  it('輸出是 base64url，且看不到明文', () => {
    const sealed = seal(easyCase);
    expect(sealed).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain('butler');
    expect(Buffer.from(sealed, 'base64url').toString('utf8')).not.toContain('周德明');
  });

  it('同一份資料每次加密結果不同（隨機 IV）', () => {
    expect(seal(easyCase)).not.toBe(seal(easyCase));
  });

  it('竄改 IV、驗證標籤、密文任一處都會解密失敗', () => {
    const sealed = seal(easyCase);
    // base64url 每 4 字元 = 3 bytes：位置 2 落在 IV、位置 20 落在 auth tag、位置 60 落在密文
    for (const position of [2, 20, 60, sealed.length - 10]) {
      expectInvalidSealed(() => unseal(tamper(sealed, position)));
    }
  });

  it('截斷或接上多餘資料會解密失敗', () => {
    const sealed = seal(easyCase);
    expectInvalidSealed(() => unseal(sealed.slice(0, -4)));
    expectInvalidSealed(() => unseal(`${sealed}AAAA`));
  });

  it('換了金鑰就無法解密', () => {
    const sealed = seal(easyCase);
    vi.stubEnv('CASE_SECRET', 'another-secret-0123456789abcdef0123456789');
    expectInvalidSealed(() => unseal(sealed));
  });

  it('亂碼、空字串、非 base64url 字串都回 INVALID_SEALED', () => {
    expectInvalidSealed(() => unseal(''));
    expectInvalidSealed(() => unseal('abc'));
    expectInvalidSealed(() => unseal('not base64!!'));
    expectInvalidSealed(() => unseal('A'.repeat(200)));
  });

  it('解密成功但內容不是 CaseFile 時回 INVALID_SEALED', () => {
    const sealed = sealJson({ hello: 'world' });
    expectInvalidSealed(() => unseal(sealed));
  });

  it('sealJson / unsealJson 可用自訂 schema（給草稿用）', () => {
    const DraftSchema = z.object({ step: z.literal('outline'), n: z.number() });
    const sealed = sealJson({ step: 'outline', n: 3 });
    expect(unsealJson(sealed, DraftSchema)).toEqual({ step: 'outline', n: 3 });
  });

  it('沒有設定 CASE_SECRET 時丟出設定錯誤（不是 INVALID_SEALED）', () => {
    vi.stubEnv('CASE_SECRET', '');
    expect(() => seal(easyCase)).toThrow(/CASE_SECRET/);
    vi.stubEnv('CASE_SECRET', 'too-short');
    expect(() => seal(easyCase)).toThrow(/CASE_SECRET/);
  });
});
