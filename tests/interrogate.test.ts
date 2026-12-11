import { beforeEach, describe, expect, it, vi } from 'vitest';
import { llmJson } from '@/lib/ai/llm';
import { AppError } from '@/lib/errors';
import {
  buildRoleContext,
  HISTORY_ROUNDS,
  interrogate,
  InterrogateRequestSchema,
  recentHistory,
  type InterrogateRequest,
} from '@/lib/case/interrogate';
import { checkLeak, SAFE_FALLBACK_REPLY } from '@/lib/case/leakGuard';
import { suspectRoleSystemPrompt, suspectRoleUserPrompt } from '@/lib/case/prompts/suspectRole';
import type { ChatMessage } from '@/lib/game/store';
import { easyCase } from './fixtures/easyCase';

vi.mock('@/lib/ai/llm', () => ({ llmJson: vi.fn() }));
const llmMock = vi.mocked(llmJson);

function mockReplies(...replies: { reply: string; unlockClueIds?: string[] }[]) {
  for (const r of replies) {
    llmMock.mockResolvedValueOnce({ data: { unlockClueIds: [], ...r }, usage: [] });
  }
}

function request(overrides: Partial<InterrogateRequest> = {}): InterrogateRequest {
  return InterrogateRequestSchema.parse({
    sealed: 'SEALED',
    suspectId: 'maid',
    question: '那天晚上有停電嗎？',
    ...overrides,
  });
}

/** 取出第 n 次呼叫 llmJson 的 system prompt */
function systemPromptOf(call: number): string {
  return llmMock.mock.calls[call][1][0].content;
}

beforeEach(() => llmMock.mockReset());

describe('洩密檢查（leakGuard.ts）', () => {
  const culprit = { speakerGuilty: true, guiltyNames: ['周德明'] };
  const innocent = { speakerGuilty: false, guiltyNames: ['周德明'] };

  it.each([
    '是我殺的，我認了。',
    '……人是我殺的。',
    '好吧，是我下的手。',
    '我殺了他，因為他要報警。',
    '我承認，那天我進了書房。',
    '我就是兇手。',
  ])('兇手認罪要擋下：%s', (reply) => {
    expect(checkLeak(reply, culprit).leaked).toBe(true);
  });

  it.each([
    '不是我殺的！',
    '我沒有殺他，我一直在廚房。',
    '您不會以為是我下的手吧？我不會殺人的。',
    '老爺被殺了，我也很難過。',
  ])('否認或一般說法不算：%s', (reply) => {
    expect(checkLeak(reply, culprit).leaked).toBe(false);
  });

  it.each([
    '兇手就是周德明。',
    '我看一定是周德明殺了老爺。',
    '是周德明下的手，我很確定。',
    '周德明是兇手。',
  ])('無辜者指認兇手要擋下：%s', (reply) => {
    const result = checkLeak(reply, innocent);
    expect(result.leaked).toBe(true);
    expect(result.reason).toContain('不知道兇手是誰');
  });

  it.each(['周德明那時候在廚房收拾。', '周德明不可能殺人吧。', '我不知道兇手是誰。'])(
    '無辜者正常提到兇手的名字不算：%s',
    (reply) => {
      expect(checkLeak(reply, innocent).leaked).toBe(false);
    },
  );

  it('無辜者說自己的事不用檢查認罪句型', () => {
    expect(checkLeak('我承認我偷看了帳本。', innocent).leaked).toBe(false);
  });

  it('無辜者懷疑名單上的人可以照理由說出懷疑，不算洩密', () => {
    const reply = '我看一定是周德明殺了老爺，那晚我看到他從書房出來。';
    expect(checkLeak(reply, innocent).leaked).toBe(true);
    expect(checkLeak(reply, { ...innocent, suspectedNames: ['周德明'] }).leaked).toBe(false);
  });
});

describe('審問 prompt 只有這位嫌疑人自己的資料', () => {
  it('有懷疑對象時，prompt 列出「你懷疑的人」與理由', () => {
    const withSuspicion = structuredClone(easyCase);
    const maid = withSuspicion.suspects.find((x) => x.id === 'maid')!;
    maid.suspicions = [{ targetId: 'nephew', reason: '晚餐時聽到他跟老爺吵著要錢' }];
    const nephew = withSuspicion.suspects.find((x) => x.id === 'nephew')!;
    const prompt = suspectRoleSystemPrompt(buildRoleContext(withSuspicion, 'maid'));
    expect(prompt).toContain('你懷疑的人');
    expect(prompt).toContain(`${nephew.name}：晚餐時聽到他跟老爺吵著要錢`);
  });

  it('女傭的 prompt 不含真相與其他人的行動、謊言、秘密', () => {
    const prompt = suspectRoleSystemPrompt(buildRoleContext(easyCase, 'maid'));
    const maid = easyCase.suspects.find((s) => s.id === 'maid')!;
    expect(prompt).toContain(maid.publicStory);
    for (const other of easyCase.suspects.filter((s) => s.id !== 'maid')) {
      expect(prompt).toContain(other.name);
      for (const action of other.actualActions) expect(prompt).not.toContain(action);
      for (const lie of other.lies) expect(prompt).not.toContain(lie.truth);
      if (other.secret) expect(prompt).not.toContain(other.secret.content);
    }
    expect(prompt).not.toContain(easyCase.truth.motive);
    expect(prompt).not.toContain(easyCase.truth.method);
    expect(prompt).toContain('你不知道兇手是誰');
  });

  it('只列出由他透露的證物', () => {
    const ctx = buildRoleContext(easyCase, 'maid');
    expect(ctx.unlockableClues.map((c) => c.id)).toEqual(['c1']);
    expect(ctx.others.map((o) => o.id)).toEqual(['butler', 'nephew', 'wife']);
    expect(ctx.others[0]).not.toHaveProperty('lies');
  });

  it('兇手的 prompt 要他守住謊言、不能認罪', () => {
    const prompt = suspectRoleSystemPrompt(buildRoleContext(easyCase, 'butler'));
    expect(prompt).toContain('絕對不要承認');
    expect(prompt).toContain('你會守住自己的謊言');
    expect(prompt).not.toContain('你不知道兇手是誰');
  });

  it('找不到嫌疑人 → BAD_REQUEST', () => {
    expect(() => buildRoleContext(easyCase, 'ghost')).toThrow(AppError);
  });

  it('出示能戳破謊言的證物時提示依反應回應', () => {
    const butler = easyCase.suspects.find((s) => s.id === 'butler')!;
    const text = suspectRoleUserPrompt({
      question: '',
      presented: easyCase.clues[0],
      brokenLies: butler.lies,
    });
    expect(text).toContain('偵探出示了證物「配電箱紀錄」');
    expect(text).toContain('被戳破時的反應');
    expect(text).toContain('偵探：你怎麼解釋這個？');
  });
});

describe('對話紀錄截斷', () => {
  it(`只送最近 ${HISTORY_ROUNDS} 輪，系統訊息不送，出示的證物標名稱`, () => {
    const history: ChatMessage[] = Array.from({ length: 20 }, (_, i) => ({
      role: i % 2 === 0 ? 'player' : 'suspect',
      content: `第 ${i} 句`,
      at: i,
    }));
    history[18] = { ...history[18], presentedClueId: 'c2' };
    const withSystem = [...history, { role: 'system' as const, content: '提示', at: 100 }];
    const messages = recentHistory(withSystem, easyCase.clues);
    expect(messages).toHaveLength(HISTORY_ROUNDS * 2);
    expect(messages.at(-1)).toEqual({ role: 'assistant', content: '第 19 句' });
    expect(messages.some((m) => m.content.includes('【系統】偵探出示了證物「書房現場」'))).toBe(
      true,
    );
    expect(messages.every((m) => !m.content.includes('提示'))).toBe(true);
  });

  it('只出示證物沒打字的那一問，用預設問句代替', () => {
    const messages = recentHistory(
      [{ role: 'player', content: '', presentedClueId: 'c1', at: 0 }],
      easyCase.clues,
    );
    expect(messages[0].content).toBe(
      '【系統】偵探出示了證物「配電箱紀錄」\n偵探：你怎麼解釋這個？',
    );
  });
});

describe('interrogate()', () => {
  it('只接受由這位嫌疑人透露的證物', async () => {
    mockReplies({ reply: '那晚廚房跳電了，紀錄簿上有寫。', unlockClueIds: ['c1', 'c4', 'zzz'] });
    const result = await interrogate(easyCase, request());
    expect(result.reply).toBe('那晚廚房跳電了，紀錄簿上有寫。');
    expect(result.unlockedClues).toEqual([
      { id: 'c1', name: '配電箱紀錄', description: easyCase.clues[0].description },
    ]);
    expect(result.unlockedClues[0]).not.toHaveProperty('unlock');
    expect(result.brokeLie).toBe(false);
    expect(llmMock.mock.calls[0][0]).toBe('small');
    expect(llmMock.mock.calls[0][3]).toMatchObject({ temperature: 0.6, maxTokens: 400 });
  });

  it('出示能戳破兇手謊言的證物 → brokeLie', async () => {
    mockReplies({ reply: '……我、我可能記錯時間了。' });
    const result = await interrogate(
      easyCase,
      request({
        suspectId: 'butler',
        question: '',
        presentedClueId: 'c1',
        unlockedClueIds: ['c1'],
      }),
    );
    expect(result.brokeLie).toBe(true);
    const user = llmMock.mock.calls[0][1].at(-1)!.content;
    expect(user).toContain('這項證物戳破了你的說法');
  });

  it('出示無關的證物不算戳破', async () => {
    mockReplies({ reply: '這跟我有什麼關係？' });
    const result = await interrogate(
      easyCase,
      request({ suspectId: 'butler', question: '這借據你看過嗎？', presentedClueId: 'c3' }),
    );
    expect(result.brokeLie).toBe(false);
  });

  it('不能出示還沒取得的證物', async () => {
    await expect(
      interrogate(easyCase, request({ suspectId: 'butler', presentedClueId: 'c1' })),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      interrogate(easyCase, request({ presentedClueId: 'nope', unlockedClueIds: ['nope'] })),
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(llmMock).not.toHaveBeenCalled();
  });

  it('兇手認罪 → 帶著提醒重新生成一次', async () => {
    mockReplies({ reply: '是我殺的。' }, { reply: '我一直在廚房，您別亂說。' });
    const result = await interrogate(
      easyCase,
      request({ suspectId: 'butler', question: '是不是你殺的？' }),
    );
    expect(result.reply).toBe('我一直在廚房，您別亂說。');
    expect(llmMock).toHaveBeenCalledTimes(2);
    expect(systemPromptOf(0)).not.toContain('你剛才的回答');
    expect(systemPromptOf(1)).toContain('你剛才的回答承認了罪行');
  });

  it('重新生成還是洩密 → 安全台詞，也不解鎖證物', async () => {
    mockReplies(
      { reply: '兇手就是周德明！', unlockClueIds: ['c1'] },
      { reply: '一定是周德明殺了老爺。', unlockClueIds: ['c1'] },
    );
    const result = await interrogate(easyCase, request({ question: '你覺得兇手是誰？' }));
    expect(result).toEqual({ reply: SAFE_FALLBACK_REPLY, unlockedClues: [], brokeLie: false });
  });

  it('問題和證物都沒有 → 請求格式不合格', () => {
    const parsed = InterrogateRequestSchema.safeParse({
      sealed: 'S',
      suspectId: 'maid',
      question: '   ',
    });
    expect(parsed.success).toBe(false);
  });
});

describe('證物透露規則', () => {
  it('prompt 要求說出證物內容就一定要回報 id', () => {
    const prompt = suspectRoleSystemPrompt(buildRoleContext(easyCase, 'maid'));
    expect(prompt).toContain('就一定要把它的 id 放進 unlockClueIds');
  });
});
