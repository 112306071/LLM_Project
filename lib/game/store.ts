/**
 * 前端遊戲狀態（SPEC 5.1），persist 到 localStorage，重新整理頁面後可以繼續。
 * 只放公開資料與加密的 sealed，前端看不到真相。
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import type { Clue, Difficulty, PublicCase } from '@/lib/case/types';

export type Phase =
  'home' | 'selecting' | 'generating' | 'briefing' | 'investigating' | 'accusing' | 'revealed';

export interface ChatMessage {
  role: 'player' | 'suspect' | 'system';
  content: string;
  presentedClueId?: string;
  /** 嫌疑人回覆時記錄，供推理回顧使用 */
  brokeLie?: boolean;
  at: number;
}

export type CaseSource = 'curated' | 'ai';

export interface GameData {
  phase: Phase;
  difficulty?: Difficulty;
  caseSource?: CaseSource;
  sealed?: string;
  publicCase?: PublicCase;
  questionsLeft: number;
  hintsLeft: number;
  hintsUsed: number;
  unlockedClues: Pick<Clue, 'id' | 'name' | 'description'>[];
  conversations: Record<string, ChatMessage[]>;
  notes: string;
  activeSuspectId?: string;
  /** data URL；過大時不 persist */
  sceneImage?: string;
}

export interface GameActions {
  /** 首頁選了難度 → 選關卡 */
  chooseDifficulty: (difficulty: Difficulty) => void;
  /** 選關卡選了「AI 隨機生成」 */
  startGenerating: () => void;
  /** 載入精選案件或 AI 生成完成 → 案情簡報 */
  startCase: (input: { sealed: string; publicCase: PublicCase; source: CaseSource }) => void;
  beginInvestigation: () => void;
  /** 回到選關卡（保留難度） */
  backToSelect: () => void;
  /** 回到首頁並清掉這一局 */
  goHome: () => void;
  /** 審問室左欄切換嫌疑人 */
  selectSuspect: (suspectId: string) => void;
  /** 一次問答完成：記錄對話、扣提問次數、加入新解鎖的證物 */
  recordExchange: (exchange: Exchange) => void;
  /** 進入指認 */
  goAccuse: () => void;
  /** 從指認回到審問室（還有提問次數時） */
  backToRoom: () => void;
}

/** 一次問答（偵探發問＋嫌疑人回覆）。 */
export interface Exchange {
  suspectId: string;
  question: string;
  presentedClueId?: string;
  reply: string;
  brokeLie: boolean;
  unlockedClues: Pick<Clue, 'id' | 'name' | 'description'>[];
  at: number;
}

export type GameStore = GameData & GameActions;

/** zustand 的 set 是合併，所以選填欄位也要明確設成 undefined，換局時才會清掉。 */
export const INITIAL_GAME: GameData = {
  phase: 'home',
  difficulty: undefined,
  caseSource: undefined,
  sealed: undefined,
  publicCase: undefined,
  activeSuspectId: undefined,
  sceneImage: undefined,
  questionsLeft: 0,
  hintsLeft: 0,
  hintsUsed: 0,
  unlockedClues: [],
  conversations: {},
  notes: '',
};

/** 開新的一局：提問與提示次數依難度設定，初始公開的證物先解鎖。 */
export function newCaseState(sealed: string, publicCase: PublicCase, source: CaseSource): GameData {
  const config = DIFFICULTY_CONFIG[publicCase.difficulty];
  return {
    ...INITIAL_GAME,
    phase: 'briefing',
    difficulty: publicCase.difficulty,
    caseSource: source,
    sealed,
    publicCase,
    questionsLeft: config.maxQuestions,
    hintsLeft: config.hints,
    unlockedClues: publicCase.initialClues.map(({ id, name, description }) => ({
      id,
      name,
      description,
    })),
  };
}

/** 有進行中的案件，首頁就顯示「繼續上一局」。 */
export function hasSavedGame(state: GameData): boolean {
  return Boolean(state.sealed && state.publicCase) && state.phase !== 'revealed';
}

/** 這些階段要在 /play 顯示；其他階段（首頁、選關卡）在 / */
export function isPlayPhase(phase: Phase): boolean {
  return phase !== 'home' && phase !== 'selecting';
}

/** 把一次問答套用到狀態上（純函式，方便測試）。提問次數不會低於 0；已解鎖的證物不重複加入。 */
export function applyExchange(
  state: Pick<GameData, 'conversations' | 'questionsLeft' | 'unlockedClues'>,
  exchange: Exchange,
): Pick<GameData, 'conversations' | 'questionsLeft' | 'unlockedClues'> {
  const { suspectId, question, presentedClueId, reply, brokeLie, at } = exchange;
  const player: ChatMessage = { role: 'player', content: question, at };
  if (presentedClueId) player.presentedClueId = presentedClueId;
  const suspect: ChatMessage = { role: 'suspect', content: reply, brokeLie, at };
  const known = new Set(state.unlockedClues.map((c) => c.id));
  const fresh = exchange.unlockedClues.filter((c) => !known.has(c.id));
  return {
    conversations: {
      ...state.conversations,
      [suspectId]: [...(state.conversations[suspectId] ?? []), player, suspect],
    },
    questionsLeft: Math.max(0, state.questionsLeft - 1),
    unlockedClues: [...state.unlockedClues, ...fresh],
  };
}

/** 現場圖太大時不存（localStorage 約 5MB 上限）。 */
export const MAX_PERSISTED_IMAGE_CHARS = 1_500_000;

export function persistedPart(state: GameStore): GameData {
  const data: GameData = {
    phase: state.phase,
    difficulty: state.difficulty,
    caseSource: state.caseSource,
    sealed: state.sealed,
    publicCase: state.publicCase,
    questionsLeft: state.questionsLeft,
    hintsLeft: state.hintsLeft,
    hintsUsed: state.hintsUsed,
    unlockedClues: state.unlockedClues,
    conversations: state.conversations,
    notes: state.notes,
    activeSuspectId: state.activeSuspectId,
    sceneImage: state.sceneImage,
  };
  if (data.sceneImage && data.sceneImage.length > MAX_PERSISTED_IMAGE_CHARS) {
    data.sceneImage = undefined;
  }
  return data;
}

export const useGameStore = create<GameStore>()(
  persist(
    (set) => ({
      ...INITIAL_GAME,
      chooseDifficulty: (difficulty) => set({ ...INITIAL_GAME, phase: 'selecting', difficulty }),
      startGenerating: () =>
        set((s) => ({
          ...INITIAL_GAME,
          phase: 'generating',
          difficulty: s.difficulty,
          caseSource: 'ai',
        })),
      startCase: ({ sealed, publicCase, source }) => set(newCaseState(sealed, publicCase, source)),
      beginInvestigation: () => set({ phase: 'investigating' }),
      backToSelect: () =>
        set((s) => ({ ...INITIAL_GAME, phase: 'selecting', difficulty: s.difficulty })),
      goHome: () => set({ ...INITIAL_GAME }),
      selectSuspect: (suspectId) => set({ activeSuspectId: suspectId }),
      recordExchange: (exchange) => set((s) => applyExchange(s, exchange)),
      goAccuse: () => set({ phase: 'accusing' }),
      backToRoom: () => set((s) => (s.questionsLeft > 0 ? { phase: 'investigating' } : {})),
    }),
    {
      name: 'interrogation-room:game',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: persistedPart,
    },
  ),
);
