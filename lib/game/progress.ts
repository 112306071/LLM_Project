/** 從對話紀錄整理出推理回顧需要的審問紀錄（SPEC 6.6 的 progress）。 */
import type { AccuseProgress, PublicClue } from '@/lib/case/types';
import type { ChatMessage } from './store';

export function buildProgress(
  conversations: Record<string, ChatMessage[]>,
  unlockedClues: Pick<PublicClue, 'id'>[],
): AccuseProgress {
  const questionsBySuspect: Record<string, number> = {};
  const presentations: AccuseProgress['presentations'] = [];
  for (const [suspectId, messages] of Object.entries(conversations)) {
    questionsBySuspect[suspectId] = messages.filter((m) => m.role === 'player').length;
    messages.forEach((m, i) => {
      if (m.role !== 'player' || !m.presentedClueId) return;
      const reply = messages.slice(i + 1).find((r) => r.role === 'suspect');
      presentations.push({
        suspectId,
        clueId: m.presentedClueId,
        brokeLie: reply?.brokeLie ?? false,
      });
    });
  }
  return { unlockedClueIds: unlockedClues.map((c) => c.id), questionsBySuspect, presentations };
}
