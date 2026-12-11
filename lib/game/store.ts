/**
 * 前端遊戲狀態（SPEC 5.1），persist 到 localStorage，重新整理頁面後可以繼續。
 * 只放公開資料與加密的 sealed，前端看不到真相。
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import type {
  AccuseResult,
  CaseImages,
  Clue,
  Difficulty,
  PublicCase,
  PublicClue,
  SpotArea,
} from '@/lib/case/types';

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

/** 審問室中欄：調查現場或對話 */
export type RoomView = 'scene' | 'chat';

/** 調查過的地點（SPEC 6.8） */
export interface Investigation {
  description: string;
  clueId?: string;
}

export interface GameData {
  phase: Phase;
  difficulty?: Difficulty;
  caseSource?: CaseSource;
  sealed?: string;
  publicCase?: PublicCase;
  questionsLeft: number;
  hintsLeft: number;
  hintsUsed: number;
  /** 拿到的提示（新的在後） */
  hints: string[];
  unlockedClues: Pick<Clue, 'id' | 'name' | 'description'>[];
  /** 審問中新解鎖、玩家還沒點開看過的證物（顯示「新」） */
  newClueIds: string[];
  conversations: Record<string, ChatMessage[]>;
  notes: string;
  activeSuspectId?: string;
  /** 結案結果（揭曉畫面用） */
  result?: AccuseResult;
  /** data URL（即時生成，過大時不 persist）或精選案件的圖片路徑 */
  sceneImage?: string;
  /** 嫌疑人頭像（key 為 suspectId；縮小後的 data URL 或精選案件的圖片路徑） */
  portraits: Record<string, string>;
  /** 審問室中欄顯示調查現場或對話 */
  roomView: RoomView;
  /** 調查過的地點（key 為 spotId） */
  investigations: Record<string, Investigation>;
  /** 調查點在現場圖上的位置（key 為 spotId）；沒有位置的放在圖下方按鈕列 */
  spotAreas: Record<string, SpotArea>;
}

export interface GameActions {
  /** 首頁選了難度 → 選關卡 */
  chooseDifficulty: (difficulty: Difficulty) => void;
  /** 選關卡選了「AI 隨機生成」 */
  startGenerating: () => void;
  /** 載入精選案件或 AI 生成完成 → 案情簡報 */
  startCase: (input: {
    sealed: string;
    publicCase: PublicCase;
    source: CaseSource;
    /** 精選案件事先畫好的圖 */
    images?: CaseImages | null;
  }) => void;
  beginInvestigation: () => void;
  /** 回到選關卡（保留難度） */
  backToSelect: () => void;
  /** 回到首頁並清掉這一局 */
  goHome: () => void;
  /** 審問室左欄切換嫌疑人（中欄切回對話） */
  selectSuspect: (suspectId: string) => void;
  /** 審問室中欄切換調查現場／對話 */
  setRoomView: (view: RoomView) => void;
  /** 調查完一個地點：記下描述，找到的證物加入並標「新」 */
  recordInvestigation: (spotId: string, result: InvestigationResult) => void;
  /** 一次問答完成：記錄對話、扣提問次數、加入新解鎖的證物 */
  recordExchange: (exchange: Exchange) => void;
  /** 點開證物：拿掉「新」標記 */
  markClueSeen: (clueId: string) => void;
  /** 筆記區（自動保存） */
  setNotes: (notes: string) => void;
  /** 進入指認 */
  goAccuse: () => void;
  /** 從指認回到審問室（還有提問次數時） */
  backToRoom: () => void;
  /** 結案：存下結果並進入揭曉 */
  finishCase: (result: AccuseResult) => void;
  /** 拿到一則提示：扣提示次數 */
  addHint: (hint: string) => void;
  /** 現場圖生成完成 */
  setSceneImage: (caseId: string, image: string) => void;
  /** 嫌疑人頭像生成完成 */
  setPortrait: (caseId: string, suspectId: string, image: string) => void;
}

/** /api/investigate 的回應 */
export interface InvestigationResult {
  spot: { id: string; name: string; description: string };
  clue: PublicClue | null;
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
  result: undefined,
  sceneImage: undefined,
  portraits: {},
  roomView: 'chat',
  investigations: {},
  spotAreas: {},
  questionsLeft: 0,
  hintsLeft: 0,
  hintsUsed: 0,
  hints: [],
  unlockedClues: [],
  newClueIds: [],
  conversations: {},
  notes: '',
};

/** 開新的一局：提問與提示次數依難度設定，初始公開的證物先解鎖。 */
export function newCaseState(
  sealed: string,
  publicCase: PublicCase,
  source: CaseSource,
  images?: CaseImages | null,
): GameData {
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
    sceneImage: images?.scene,
    portraits: { ...images?.portraits },
    // 有調查點的案件從現場開始，玩家不必先猜要問什麼
    roomView: publicCase.spots.length > 0 ? 'scene' : 'chat',
    spotAreas: { ...images?.spots },
  };
}

type InvestigationState = Pick<GameData, 'investigations' | 'unlockedClues' | 'newClueIds'>;

/** 把一次調查套用到狀態上（純函式）：記下結果，找到的證物加入（不重複）並標「新」。不扣提問次數。 */
export function applyInvestigation(
  state: InvestigationState,
  spotId: string,
  result: InvestigationResult,
): InvestigationState {
  const { clue } = result;
  const investigation: Investigation = { description: result.spot.description };
  if (clue) investigation.clueId = clue.id;
  const fresh = clue && !state.unlockedClues.some((c) => c.id === clue.id) ? clue : undefined;
  return {
    investigations: { ...state.investigations, [spotId]: investigation },
    unlockedClues: fresh
      ? [...state.unlockedClues, { id: fresh.id, name: fresh.name, description: fresh.description }]
      : state.unlockedClues,
    newClueIds: fresh ? [...state.newClueIds, fresh.id] : state.newClueIds,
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

/** 筆記長度上限（localStorage 空間有限） */
export const MAX_NOTES_CHARS = 5000;

type ExchangeState = Pick<
  GameData,
  'conversations' | 'questionsLeft' | 'unlockedClues' | 'newClueIds'
>;

/**
 * 把一次問答套用到狀態上（純函式，方便測試）：記錄對話、扣 1 次提問（不低於 0）、
 * 加入新解鎖的證物（不重複），並在對話中加一行系統訊息、標上「新」。
 */
export function applyExchange(state: ExchangeState, exchange: Exchange): ExchangeState {
  const { suspectId, question, presentedClueId, reply, brokeLie, at } = exchange;
  const player: ChatMessage = { role: 'player', content: question, at };
  if (presentedClueId) player.presentedClueId = presentedClueId;
  const suspect: ChatMessage = { role: 'suspect', content: reply, brokeLie, at };
  const known = new Set(state.unlockedClues.map((c) => c.id));
  const fresh = exchange.unlockedClues.filter((c) => !known.has(c.id));
  const notices: ChatMessage[] = fresh.map((c) => ({
    role: 'system',
    content: `取得新證物：${c.name}`,
    at,
  }));
  return {
    conversations: {
      ...state.conversations,
      [suspectId]: [...(state.conversations[suspectId] ?? []), player, suspect, ...notices],
    },
    questionsLeft: Math.max(0, state.questionsLeft - 1),
    unlockedClues: [...state.unlockedClues, ...fresh],
    newClueIds: [
      ...state.newClueIds.filter((id) => id !== presentedClueId),
      ...fresh.map((c) => c.id),
    ],
  };
}

/** 現場圖太大時不存（localStorage 約 5MB 上限）。 */
export const MAX_PERSISTED_IMAGE_CHARS = 1_500_000;
/** 頭像已在前端縮小（約 20KB）；異常大的不存 */
export const MAX_PERSISTED_PORTRAIT_CHARS = 200_000;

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
    hints: state.hints,
    unlockedClues: state.unlockedClues,
    newClueIds: state.newClueIds,
    conversations: state.conversations,
    notes: state.notes,
    activeSuspectId: state.activeSuspectId,
    result: state.result,
    sceneImage: state.sceneImage,
    roomView: state.roomView,
    investigations: state.investigations,
    spotAreas: state.spotAreas,
    portraits: Object.fromEntries(
      Object.entries(state.portraits).filter(
        ([, image]) => image.length <= MAX_PERSISTED_PORTRAIT_CHARS,
      ),
    ),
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
      startCase: ({ sealed, publicCase, source, images }) =>
        set(newCaseState(sealed, publicCase, source, images)),
      beginInvestigation: () => set({ phase: 'investigating' }),
      backToSelect: () =>
        set((s) => ({ ...INITIAL_GAME, phase: 'selecting', difficulty: s.difficulty })),
      goHome: () => set({ ...INITIAL_GAME }),
      selectSuspect: (suspectId) => set({ activeSuspectId: suspectId, roomView: 'chat' }),
      setRoomView: (roomView) => set({ roomView }),
      recordInvestigation: (spotId, result) => set((s) => applyInvestigation(s, spotId, result)),
      recordExchange: (exchange) => set((s) => applyExchange(s, exchange)),
      markClueSeen: (clueId) =>
        set((s) => ({ newClueIds: s.newClueIds.filter((id) => id !== clueId) })),
      setNotes: (notes) => set({ notes: notes.slice(0, MAX_NOTES_CHARS) }),
      goAccuse: () => set({ phase: 'accusing' }),
      backToRoom: () => set((s) => (s.questionsLeft > 0 ? { phase: 'investigating' } : {})),
      finishCase: (result) => set({ phase: 'revealed', result }),
      addHint: (hint) =>
        set((s) =>
          s.hintsLeft > 0
            ? { hints: [...s.hints, hint], hintsLeft: s.hintsLeft - 1, hintsUsed: s.hintsUsed + 1 }
            : {},
        ),
      // 圖回來時玩家可能已經換了案件，只存到同一個案件
      setSceneImage: (caseId, image) =>
        set((s) => (s.publicCase?.id === caseId ? { sceneImage: image } : {})),
      setPortrait: (caseId, suspectId, image) =>
        set((s) =>
          s.publicCase?.id === caseId ? { portraits: { ...s.portraits, [suspectId]: image } } : {},
        ),
    }),
    {
      name: 'interrogation-room:game',
      version: 3,
      storage: createJSONStorage(() => localStorage),
      partialize: persistedPart,
      migrate: migrateSave,
    },
  ),
);

/**
 * 舊存檔升級：
 * - v1（v1.11 之前）的 publicCase 沒有 spots，補成空陣列；
 * - v2（v1.16 之前）提問次數較多，剩餘次數超過新的上限就降到上限。
 * 缺少的新欄位由 persist 合併時用初始值補上。
 */
export function migrateSave(persisted: unknown, version: number): GameData {
  const data = { ...INITIAL_GAME, ...((persisted ?? {}) as Partial<GameData>) };
  if (version < 2 && data.publicCase && !Array.isArray(data.publicCase.spots)) {
    data.publicCase = { ...data.publicCase, spots: [] };
  }
  if (version < 3 && data.publicCase) {
    const max = DIFFICULTY_CONFIG[data.publicCase.difficulty]?.maxQuestions;
    if (max !== undefined) data.questionsLeft = Math.min(data.questionsLeft, max);
  }
  return data;
}
