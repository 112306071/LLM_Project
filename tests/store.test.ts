import { describe, expect, it } from 'vitest';
import { toPublicCase } from '@/lib/case/toPublicCase';
import {
  hasSavedGame,
  INITIAL_GAME,
  isPlayPhase,
  MAX_PERSISTED_IMAGE_CHARS,
  MAX_PERSISTED_PORTRAIT_CHARS,
  newCaseState,
  persistedPart,
  useGameStore,
} from '@/lib/game/store';
import { difficultyRules } from '@/lib/game/labels';
import { easyCase } from './fixtures/easyCase';

const publicCase = toPublicCase(easyCase);

describe('遊戲狀態（store.ts）', () => {
  it('開新局：依難度設定提問與提示次數，初始證物先解鎖', () => {
    const state = newCaseState('SEALED', publicCase, 'curated');
    expect(state).toMatchObject({
      phase: 'briefing',
      difficulty: 'easy',
      caseSource: 'curated',
      questionsLeft: 20,
      hintsLeft: 3,
      hintsUsed: 0,
      conversations: {},
    });
    expect(state.unlockedClues.map((c) => c.id)).toEqual(publicCase.initialClues.map((c) => c.id));
  });

  it('精選案件有事先畫好的圖時直接用', () => {
    const images = {
      scene: '/cases/x/scene.jpg',
      portraits: { wife: '/cases/x/portrait-wife.jpg' },
    };
    const state = newCaseState('SEALED', publicCase, 'curated', images);
    expect(state.sceneImage).toBe('/cases/x/scene.jpg');
    expect(state.portraits).toEqual({ wife: '/cases/x/portrait-wife.jpg' });
    expect(state.portraits).not.toBe(images.portraits);
    expect(newCaseState('SEALED', publicCase, 'ai', null)).toMatchObject({
      sceneImage: undefined,
      portraits: {},
    });
  });

  it('有案件且還沒揭曉才算有存檔', () => {
    const state = newCaseState('SEALED', publicCase, 'ai');
    expect(hasSavedGame(INITIAL_GAME)).toBe(false);
    expect(hasSavedGame(state)).toBe(true);
    expect(hasSavedGame({ ...state, phase: 'investigating' })).toBe(true);
    expect(hasSavedGame({ ...state, phase: 'revealed' })).toBe(false);
  });

  it('首頁與選關卡以外的階段都在 /play', () => {
    expect(isPlayPhase('home')).toBe(false);
    expect(isPlayPhase('selecting')).toBe(false);
    expect(isPlayPhase('generating')).toBe(true);
    expect(isPlayPhase('briefing')).toBe(true);
  });

  it('存檔不含函式，現場圖太大時不存', () => {
    const store = useGameStore.getState();
    const big = 'x'.repeat(MAX_PERSISTED_IMAGE_CHARS + 1);
    const saved = persistedPart({ ...store, sceneImage: big });
    expect(Object.values(saved).some((v) => typeof v === 'function')).toBe(false);
    expect(saved.sceneImage).toBeUndefined();
    expect(persistedPart({ ...store, sceneImage: 'data:small' }).sceneImage).toBe('data:small');
  });

  it('頭像只存到同一個案件；異常大的頭像不存', () => {
    const { startCase, setPortrait } = useGameStore.getState();
    startCase({ sealed: 'S', publicCase, source: 'curated' });
    setPortrait(publicCase.id, 'wife', 'data:wife');
    setPortrait('another-case', 'butler', 'data:butler');
    expect(useGameStore.getState().portraits).toEqual({ wife: 'data:wife' });

    const big = 'x'.repeat(MAX_PERSISTED_PORTRAIT_CHARS + 1);
    const saved = persistedPart({
      ...useGameStore.getState(),
      portraits: { wife: 'data:wife', maid: big },
    });
    expect(saved.portraits).toEqual({ wife: 'data:wife' });

    startCase({ sealed: 'S2', publicCase, source: 'curated' });
    expect(useGameStore.getState().portraits).toEqual({});
  });

  it('切換流程：選難度 → 生成 → 開局 → 調查 → 回選關卡', () => {
    const { chooseDifficulty, startGenerating, startCase, beginInvestigation, backToSelect } =
      useGameStore.getState();
    chooseDifficulty('hard');
    expect(useGameStore.getState()).toMatchObject({ phase: 'selecting', difficulty: 'hard' });
    startGenerating();
    expect(useGameStore.getState()).toMatchObject({
      phase: 'generating',
      difficulty: 'hard',
      caseSource: 'ai',
    });
    startCase({ sealed: 'S', publicCase, source: 'ai' });
    expect(useGameStore.getState()).toMatchObject({ phase: 'briefing', sealed: 'S' });
    beginInvestigation();
    expect(useGameStore.getState().phase).toBe('investigating');
    backToSelect();
    expect(useGameStore.getState()).toMatchObject({
      phase: 'selecting',
      difficulty: 'easy',
      sealed: undefined,
    });
  });
});

describe('難度規則摘要（labels.ts）', () => {
  it('依難度列出嫌疑人數、提問、提示與結案要求', () => {
    expect(difficultyRules('easy')).toEqual([
      '4 位嫌疑人',
      '提問 20 次',
      '提示 3 次',
      '結案要答：兇手＋關鍵證物',
    ]);
    expect(difficultyRules('normal')).toContain('提示 3 次（每次 −5 分）');
    expect(difficultyRules('hard')).toEqual([
      '5 位嫌疑人（可能有 1 名共犯）',
      '提問 15 次',
      '提示 1 次（每次 −10 分）',
      '結案要答：兇手＋動機＋手法',
      '共犯的謊言全被證物戳破後，可能會為了自保交出供詞',
    ]);
    // 簡報時依案件：有共犯／沒有共犯
    expect(difficultyRules('hard', true)[0]).toBe('5 位嫌疑人（含 1 名共犯）');
    expect(difficultyRules('hard', false)).toEqual([
      '5 位嫌疑人',
      '提問 15 次',
      '提示 1 次（每次 −10 分）',
      '結案要答：兇手＋動機＋手法',
    ]);
  });
});
