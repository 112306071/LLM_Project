export type Difficulty = 'easy' | 'normal' | 'hard';

/** 完整真相檔：只存在後端（或加密後的 sealed）。 */
export interface CaseFile {
  id: string;
  difficulty: Difficulty;
  /** 例：'1930 年代上海洋房' */
  theme: string;
  publicInfo: PublicInfo;
  truth: Truth;
  suspects: Suspect[];
  clues: Clue[];
  /** 英文描述，給生圖模型使用；portraits 的 key 為 suspectId。 */
  imagePrompts: { scene: string; portraits: Record<string, string> };
  meta: {
    createdAt: string;
    models: { big: string; small: string };
    attempts: number;
    verification?: VerificationResult;
  };
}

export interface PublicInfo {
  title: string;
  /** 地點與年代 */
  setting: string;
  victim: { name: string; age: number; description: string };
  /** 何時、何處、被誰發現 */
  discovery: string;
  /** 公開的死因（可以不完整） */
  causeOfDeath: string;
  /** 給玩家的案情簡報，150～300 字 */
  briefing: string;
}

export interface TimelineEvent {
  /** HH:MM */
  time: string;
  event: string;
  actorIds: string[];
}

export interface KeyContradiction {
  id: string;
  /** 例：管家說燈一直開著，但 20:50 廚房跳電 */
  description: string;
  /** 說謊的人 */
  suspectId: string;
  /** 戳破這個謊需要的證物 */
  clueIds: string[];
}

export interface Truth {
  culpritId: string;
  /** 只有 hard */
  accompliceId?: string;
  motive: string;
  method: string;
  /** 依時間排序 */
  timeline: TimelineEvent[];
  keyContradictions: KeyContradiction[];
}

export interface Lie {
  /** 他會說的謊 */
  claim: string;
  /** 實際情況 */
  truth: string;
  /** 出示哪些證物會戳破 */
  breaksOnClueIds: string[];
  /** 被戳破時的反應，例：改口說記錯時間 */
  reactionWhenBroken: string;
}

export interface Suspect {
  /** 英文 slug，例：'butler' */
  id: string;
  name: string;
  age: number;
  occupation: string;
  relationToVictim: string;
  personality: string;
  /** 例：拘謹、用敬語、被逼問會轉移話題 */
  speechStyle: string;
  /** 他對外的說法（含不在場證明） */
  publicStory: string;
  /** 他當晚實際做了什麼（只有他自己知道） */
  actualActions: string[];
  /** 他目擊或知道的、關於別人的事實 */
  knows: string[];
  /** 無辜者也可能有秘密 */
  secret?: { content: string; revealWhen: string };
  lies: Lie[];
  isCulprit: boolean;
  isAccomplice: boolean;
}

export interface Clue {
  /** 'c1', 'c2'… */
  id: string;
  /** 例：'配電箱紀錄' */
  name: string;
  description: string;
  initiallyAvailable: boolean;
  /** 例：問女傭當晚是否停電 */
  unlock?: { suspectId: string; condition: string };
  isRedHerring: boolean;
  /** 誤導線索指向誰 */
  pointsToSuspectId?: string;
}

export type PublicSuspect = Pick<
  Suspect,
  'id' | 'name' | 'age' | 'occupation' | 'relationToVictim'
>;
export type PublicClue = Pick<Clue, 'id' | 'name' | 'description'>;

/** 前端看得到的部分，由 toPublicCase(caseFile) 產生。 */
export interface PublicCase {
  id: string;
  difficulty: Difficulty;
  publicInfo: PublicInfo;
  suspects: PublicSuspect[];
  initialClues: PublicClue[];
}

/** 精選案件事先畫好的圖（網站上的路徑，例如 /cases/easy-01/scene.jpg）；portraits 的 key 為 suspectId。 */
export interface CaseImages {
  scene?: string;
  portraits: Record<string, string>;
}

/** 選關卡畫面用的摘要，不得含任何劇透（只取 publicInfo 的欄位）。 */
export interface CaseSummary {
  id: string;
  difficulty: Difficulty;
  title: string;
  setting: string;
  victimName: string;
}

export interface StructuralResult {
  passed: boolean;
  errors: string[];
}

export interface VerificationResult {
  solvable: { passed: boolean; answer: string; reasoning: string };
  notTrivial: { passed: boolean; guessedCulpritId: string; confidence: number };
  structural: StructuralResult;
}

/* ---------- 結案（SPEC 6.6）：只有在玩家指認之後才會把真相送到前端 ---------- */

/** 推理回顧用的審問紀錄，由前端從對話整理。 */
export interface AccuseProgress {
  unlockedClueIds: string[];
  questionsBySuspect: Record<string, number>;
  presentations: { suspectId: string; clueId: string; brokeLie: boolean }[];
}

export interface CaseReview {
  contradictions: {
    id: string;
    description: string;
    liarId: string;
    clueFound: boolean;
    presentedToLiar: boolean;
    lieBroken: boolean;
  }[];
  /** 沒解鎖的證物：問誰、什麼話題 */
  missedClues: { id: string; name: string; howToGet: string }[];
  /** 誤導線索的真相（取自目標的秘密） */
  redHerrings: {
    id: string;
    name: string;
    targetId: string;
    explanation: string;
    questionsSpentOnTarget: number;
  }[];
  /** 建議的破案順序 */
  idealPath: string[];
}

export type Grade = 'S' | 'A' | 'B' | 'C';

export interface AccuseParts {
  culprit: boolean;
  evidence?: boolean;
  motive?: boolean;
  method?: boolean;
  accomplice?: boolean;
}

export interface ScoreItem {
  label: string;
  points: number;
}

export interface AccuseResult {
  /** 兇手是否正確 */
  correct: boolean;
  parts: AccuseParts;
  score: number;
  grade: Grade;
  /** 得分明細，加總等於 score */
  scoreBreakdown: ScoreItem[];
  reveal: {
    truth: Truth;
    suspectsReveal: { id: string; secret?: string; lies: string[] }[];
  };
  review: CaseReview;
  judgeComment: string;
}
