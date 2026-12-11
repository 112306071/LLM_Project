import { DIFFICULTY_CONFIG } from './difficulty';
import type { Difficulty, PuzzleType } from './types';

/** 推理類型的中文名稱（揭曉畫面顯示，SPEC 6.9）。 */
export const PUZZLE_TYPE_LABEL: Record<PuzzleType, string> = {
  slip: '說溜嘴',
  alibi: '不在場證明的破綻',
  weapon: '凶器的去向',
  message: '死者的留言',
  fakeTime: '死亡時間被動手腳',
  blame: '互相指控',
  elimination: '排除法',
  frame: '嫁禍',
  method: '下毒的環節',
  division: '分工',
  route: '動線與捷徑',
  device: '機關製造的不在場證明',
};

/** 揭曉畫面上，類型名稱下方的一句說明。 */
export const PUZZLE_TYPE_SUMMARY: Record<PuzzleType, string> = {
  slip: '有人說出只有兇手才知道的細節。',
  alibi: '說在某處，被有時間的紀錄打臉。',
  weapon: '凶器原本在哪、被誰帶到現場、誰拿得到。',
  message: '解讀死者留下的訊息，再排除不可能的人。',
  fakeTime: '先推翻大家以為的死亡時間，不在場證明重新排過。',
  blame: '好幾個人互相懷疑，要判斷哪個指控有證據撐腰。',
  elimination: '從兇手留下的特徵拼出條件，只剩一人符合。',
  frame: '指向某人的證物是偽造的，找出偽造的破綻。',
  method: '找出毒是在哪個環節下的，誰碰得到那個環節。',
  division: '兩人各做一段，各自的不在場證明都是真的，拼起來才看得出手法。',
  route: '表面上來不及到現場，其實有一條捷徑。',
  device: '看似牢不可破的不在場證明，其實是裝置製造的。',
};

/**
 * AI 隨機生成時，各難度可以抽到的推理類型（SPEC 6.9）。
 * 普通、困難除了自己的類型，也可以抽到前一級的類型，由星等決定推理鏈的長度。
 */
export const PUZZLE_POOL: Record<Difficulty, readonly PuzzleType[]> = {
  easy: ['slip', 'alibi', 'weapon', 'message'],
  normal: ['fakeTime', 'blame', 'elimination', 'frame', 'slip', 'weapon'],
  hard: ['method', 'division', 'route', 'device', 'fakeTime', 'blame', 'elimination', 'frame'],
};

/** 推理類型對共犯的要求：required 一定有、none 一定沒有、either 隨機（只在可有共犯的難度）。 */
export const PUZZLE_ACCOMPLICE: Record<PuzzleType, 'required' | 'none' | 'either'> = {
  slip: 'either',
  alibi: 'either',
  weapon: 'either',
  message: 'either',
  fakeTime: 'either',
  blame: 'either',
  elimination: 'none',
  frame: 'either',
  method: 'none',
  division: 'required',
  route: 'none',
  device: 'required',
};

/**
 * 動機方向，由程式抽一個交給模型（模型自己選幾乎都寫「死者發現不法、要去報警」）。
 */
export const MOTIVE_THEMES = [
  '遺產或一筆錢的歸屬',
  '嫉妒（才華、地位或感情）',
  '多年前的舊仇或一樁舊事故',
  '為了保護家人或心愛的人',
  '掩蓋自己過去犯下的過失',
  '感情上被背叛',
  '被死者勒索或抓住把柄',
  '名聲、位子或作品即將被奪走',
] as const;

export interface PuzzleSpec {
  puzzleType: PuzzleType;
  /** 目標星等，在難度範圍內 */
  stars: number;
  hasAccomplice: boolean;
  /** 動機方向（MOTIVE_THEMES 之一） */
  motive?: string;
}

/** 這個難度能不能有共犯（簡單、普通不能；困難可有可無）。 */
export function accompliceAllowed(difficulty: Difficulty): boolean {
  const config = DIFFICULTY_CONFIG[difficulty];
  return config.hasAccomplice || config.accompliceOptional;
}

/**
 * AI 隨機生成：先由程式抽推理類型與目標星等，再請模型照這個規格寫（SPEC 6.9）。
 * 類型、星等、動機方向各自均勻抽；共犯依類型決定，either 時各半——和星等無關，
 * 所以 7～10 星每一級都可能有共犯、也可能沒有（有共犯時證物要求降一級，見 starRequirements）。
 */
export function pickPuzzleSpec(
  difficulty: Difficulty,
  random: () => number = Math.random,
): PuzzleSpec {
  const pool = PUZZLE_POOL[difficulty];
  const puzzleType = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
  const [min, max] = DIFFICULTY_CONFIG[difficulty].stars;
  const stars = Math.min(max, min + Math.floor(random() * (max - min + 1)));
  const rule = PUZZLE_ACCOMPLICE[puzzleType];
  const hasAccomplice =
    accompliceAllowed(difficulty) && (rule === 'required' || (rule === 'either' && random() < 0.5));
  const motive =
    MOTIVE_THEMES[Math.min(MOTIVE_THEMES.length - 1, Math.floor(random() * MOTIVE_THEMES.length))];
  return { puzzleType, stars, hasAccomplice, motive };
}

/** 沒有指定規格時的預設（舊草稿、測試）：難度的第一個類型、最低星等、照難度設定的共犯。 */
export function defaultPuzzleSpec(difficulty: Difficulty): PuzzleSpec {
  const config = DIFFICULTY_CONFIG[difficulty];
  return {
    puzzleType: PUZZLE_POOL[difficulty][0],
    stars: config.stars[0],
    hasAccomplice: config.hasAccomplice,
  };
}

export interface StarRequirements {
  /** 至少幾個關鍵矛盾要把 2 項以上證物合起來才看得出來 */
  combinedContradictions: number;
  /** 至少幾項關鍵證物要審問才拿得到 */
  hiddenKeyClues: number;
}

/**
 * 星等換算成大綱的硬性要求（outline schema 會檢查）：
 * 同一難度裡，星等越高，要合併證物才看得出的矛盾越多、要審問才拿得到的關鍵證物越多。
 */
const STAR_REQUIREMENTS: Record<number, StarRequirements> = {
  1: { combinedContradictions: 0, hiddenKeyClues: 1 },
  2: { combinedContradictions: 1, hiddenKeyClues: 1 },
  3: { combinedContradictions: 1, hiddenKeyClues: 2 },
  4: { combinedContradictions: 0, hiddenKeyClues: 1 },
  5: { combinedContradictions: 1, hiddenKeyClues: 2 },
  6: { combinedContradictions: 2, hiddenKeyClues: 2 },
  7: { combinedContradictions: 0, hiddenKeyClues: 2 },
  8: { combinedContradictions: 1, hiddenKeyClues: 2 },
  9: { combinedContradictions: 2, hiddenKeyClues: 3 },
  10: { combinedContradictions: 3, hiddenKeyClues: 3 },
};

/**
 * 星等是整體難度：有共犯本身就多了一個要識破的說謊者，所以證物推理的要求降一級
 * （用低一星的要求；已是最低星時各減 1），讓 7～10 星都可能有共犯、也都可能沒有（SPEC 6.9）。
 */
export function starRequirements(
  difficulty: Difficulty,
  stars: number,
  hasAccomplice = false,
): StarRequirements {
  const [min, max] = DIFFICULTY_CONFIG[difficulty].stars;
  const clamped = Math.max(min, Math.min(max, Math.round(stars)));
  if (!hasAccomplice) return STAR_REQUIREMENTS[clamped];
  if (clamped > min) return STAR_REQUIREMENTS[clamped - 1];
  const base = STAR_REQUIREMENTS[min];
  return {
    combinedContradictions: Math.max(0, base.combinedContradictions - 1),
    hiddenKeyClues: Math.max(1, base.hiddenKeyClues - 1),
  };
}

/**
 * CLI 指定類型或星等時用：沒指定的部分照 pickPuzzleSpec 隨機抽。
 * 星等超出難度範圍、或這個難度不能用此類型（例：簡單版的分工需要共犯）時丟錯。
 */
export function buildPuzzleSpec(
  difficulty: Difficulty,
  wanted: { puzzleType?: PuzzleType; stars?: number },
  random: () => number = Math.random,
): PuzzleSpec {
  const spec = pickPuzzleSpec(difficulty, random);
  const [min, max] = DIFFICULTY_CONFIG[difficulty].stars;
  if (wanted.stars !== undefined) {
    if (!Number.isInteger(wanted.stars) || wanted.stars < min || wanted.stars > max) {
      throw new Error(`此難度的星等要在 ${min}～${max}`);
    }
    spec.stars = wanted.stars;
  }
  if (wanted.puzzleType) {
    const rule = PUZZLE_ACCOMPLICE[wanted.puzzleType];
    if (rule === 'required' && !accompliceAllowed(difficulty)) {
      throw new Error(`「${PUZZLE_TYPE_LABEL[wanted.puzzleType]}」需要共犯，只能用在困難版`);
    }
    spec.puzzleType = wanted.puzzleType;
    spec.hasAccomplice =
      accompliceAllowed(difficulty) &&
      (rule === 'required' || (rule === 'either' && random() < 0.5));
  }
  return spec;
}
