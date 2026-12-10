import type { Difficulty } from './types';

export type AccuseField = 'culprit' | 'evidence' | 'motive' | 'method';

export interface DifficultyConfig {
  /** 嫌疑人數 */
  suspectCount: number;
  /** 關鍵矛盾數 */
  keyContradictions: number;
  /** 關鍵矛盾的說明（注入生成 prompt） */
  contradictionStyle: string;
  /** 關鍵矛盾是否必須分散在不同嫌疑人的證詞 */
  contradictionsSpread: boolean;
  /** 誤導線索數 */
  redHerrings: number;
  /** 誤導線索是否必須集中指向同一位無辜者 */
  redHerringsSameTarget: boolean;
  /** 有秘密會隱瞞的無辜者人數；'allInnocents' = 全部無辜者 */
  secretHolders: number | 'allInnocents';
  /** 兇手說謊方式（注入生成 prompt） */
  culpritStyle: string;
  /** 是否有共犯 */
  hasAccomplice: boolean;
  /** 至少幾項關鍵證物不必審問就拿得到（初始公開或現場找得到） */
  freeKeyClues: number;
  /** 動機等補充證物（非關鍵、非誤導）是否都要在現場找得到 */
  supportCluesInScene: boolean;
  /** 提問次數 */
  maxQuestions: number;
  /** 提示次數 */
  hints: number;
  /** 每次使用提示扣的分數 */
  hintPenalty: number;
  /** 結案時必須回答的項目 */
  accuseRequires: AccuseField[];
}

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'normal', 'hard'];

export const DIFFICULTY_CONFIG: Record<Difficulty, DifficultyConfig> = {
  easy: {
    suspectCount: 4,
    keyContradictions: 1,
    contradictionStyle: '要把證物和證詞對照才看得出來',
    contradictionsSpread: false,
    redHerrings: 1,
    redHerringsSameTarget: false,
    secretHolders: 1,
    culpritStyle: '不在場證明有一處漏洞',
    hasAccomplice: false,
    freeKeyClues: 0,
    supportCluesInScene: true,
    maxQuestions: 30,
    hints: 3,
    hintPenalty: 0,
    accuseRequires: ['culprit', 'evidence'],
  },
  normal: {
    suspectCount: 4,
    keyContradictions: 2,
    contradictionStyle: '要把證物和證詞對照才看得出來',
    contradictionsSpread: false,
    redHerrings: 2,
    redHerringsSameTarget: false,
    secretHolders: 2,
    culpritStyle: '說謊，並把嫌疑推給別人',
    hasAccomplice: false,
    freeKeyClues: 1,
    supportCluesInScene: false,
    maxQuestions: 25,
    hints: 3,
    hintPenalty: 5,
    accuseRequires: ['culprit', 'motive'],
  },
  hard: {
    suspectCount: 5,
    keyContradictions: 3,
    contradictionStyle: '分散在兇手與共犯兩人的證詞',
    contradictionsSpread: true,
    redHerrings: 3,
    redHerringsSameTarget: true,
    secretHolders: 'allInnocents',
    culpritStyle: '有共犯，兩人互相作證的假時間線',
    hasAccomplice: true,
    freeKeyClues: 1,
    supportCluesInScene: false,
    maxQuestions: 16,
    hints: 1,
    hintPenalty: 10,
    accuseRequires: ['culprit', 'motive', 'method'],
  },
};

/** 無辜者人數（扣掉兇手與共犯）。 */
export function innocentCount(config: DifficultyConfig): number {
  return config.suspectCount - 1 - (config.hasAccomplice ? 1 : 0);
}

/** 換算成實際需要的「有秘密的無辜者」人數。 */
export function requiredSecretHolders(config: DifficultyConfig): number {
  return config.secretHolders === 'allInnocents' ? innocentCount(config) : config.secretHolders;
}
