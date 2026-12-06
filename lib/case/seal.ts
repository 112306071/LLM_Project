import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import type { z } from 'zod';
import { AppError } from '@/lib/errors';
import { CaseDraftSchema, type CaseDraft } from './pipeline/draft';
import { CaseFileSchema } from './schemas';
import type { CaseFile } from './types';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const MIN_SECRET_LENGTH = 32;

/** 由 CASE_SECRET 推出 32 bytes 金鑰。缺少金鑰是伺服器設定錯誤，不是玩家的錯。 */
function getKey(): Buffer {
  const secret = process.env.CASE_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(`環境變數 CASE_SECRET 未設定或少於 ${MIN_SECRET_LENGTH} 個字元`);
  }
  return createHash('sha256').update(secret, 'utf8').digest();
}

/**
 * 把任意 JSON 值加密成 base64url 字串。
 * 格式：base64url( iv[12] | authTag[16] | ciphertext )
 */
export function sealJson(value: unknown): string {
  const key = getKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString('base64url');
}

/** 解密並用 schema 驗證；解密失敗或格式不符時丟出 INVALID_SEALED。 */
export function unsealJson<T>(sealed: string, schema: z.ZodType<T>): T {
  const key = getKey();

  let json: unknown;
  try {
    if (typeof sealed !== 'string' || !/^[A-Za-z0-9_-]+$/.test(sealed)) {
      throw new Error('不是 base64url 字串');
    }
    const data = Buffer.from(sealed, 'base64url');
    if (data.length <= IV_LENGTH + TAG_LENGTH) {
      throw new Error('長度不足');
    }
    const iv = data.subarray(0, IV_LENGTH);
    const tag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
    const ciphertext = data.subarray(IV_LENGTH + TAG_LENGTH);
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    json = JSON.parse(plaintext.toString('utf8'));
  } catch (cause) {
    throw new AppError('INVALID_SEALED', '案件資料無法解讀，可能已損毀或被竄改', { cause });
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new AppError('INVALID_SEALED', '案件資料格式不符', { cause: parsed.error });
  }
  return parsed.data;
}

export function seal(caseFile: CaseFile): string {
  return sealJson(caseFile);
}

export function unseal(sealed: string): CaseFile {
  return unsealJson(sealed, CaseFileSchema);
}

/** 劇本管線的草稿也一樣加密，前端只負責在步驟之間轉交。 */
export function sealDraft(draft: CaseDraft): string {
  return sealJson(draft);
}

export function unsealDraft(sealed: string): CaseDraft {
  return unsealJson(sealed, CaseDraftSchema);
}
