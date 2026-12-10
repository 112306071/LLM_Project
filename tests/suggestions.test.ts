import { describe, expect, it } from 'vitest';
import {
  basicQuestions,
  clueQuestion,
  MAX_SUGGESTIONS,
  suggestQuestions,
} from '@/lib/game/suggestions';

const clues = [
  { id: 'c2', name: '書房現場' },
  { id: 'c1', name: '配電箱紀錄' },
  { id: 'c4', name: '私人帳本' },
];

describe('建議問題（suggestions.ts）', () => {
  it('還沒有證物時給基本問題，帶入死者名字', () => {
    const list = suggestQuestions({ victimName: '林振邦', clues: [], askedQuestions: [] });
    expect(list).toEqual(basicQuestions('林振邦').slice(0, MAX_SUGGESTIONS));
    expect(list[1]).toBe('你最後一次見到林振邦是什麼時候？');
  });

  it('最新拿到的證物排最前面，最多 2 個證物問題', () => {
    const list = suggestQuestions({ victimName: '林振邦', clues, askedQuestions: [] });
    expect(list.slice(0, 2)).toEqual([clueQuestion(clues[2]), clueQuestion(clues[1])]);
    expect(list).toHaveLength(MAX_SUGGESTIONS);
    expect(list[2]).toBe(basicQuestions('林振邦')[0]);
  });

  it('問過這位嫌疑人的問題不再出現', () => {
    const asked = [clueQuestion(clues[2]), ` ${basicQuestions('林振邦')[0]} `];
    const list = suggestQuestions({ victimName: '林振邦', clues, askedQuestions: asked });
    expect(list).not.toContain(clueQuestion(clues[2]));
    expect(list).not.toContain(basicQuestions('林振邦')[0]);
    expect(list[0]).toBe(clueQuestion(clues[1]));
  });

  it('全部問過就沒有建議', () => {
    const asked = [...basicQuestions('甲'), ...clues.map(clueQuestion)];
    expect(suggestQuestions({ victimName: '甲', clues, askedQuestions: asked })).toEqual([]);
  });
});
