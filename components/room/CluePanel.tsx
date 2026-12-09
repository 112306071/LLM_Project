'use client';

import type { PublicClue } from '@/lib/case/types';
import { MAX_NOTES_CHARS } from '@/lib/game/store';

interface Props {
  hints: string[];
  clues: PublicClue[];
  newClueIds: string[];
  notes: string;
  onSeen: (clueId: string) => void;
  onNotesChange: (notes: string) => void;
}

/** 右欄：拿到的提示、已取得的證物（新解鎖的標「新」，點一下表示看過）＋筆記區。 */
export function CluePanel({ hints, clues, newClueIds, notes, onSeen, onNotesChange }: Props) {
  return (
    <div className="flex flex-col gap-6">
      {hints.length > 0 && (
        <section aria-labelledby="hint-list" className="flex flex-col gap-2">
          <h2 id="hint-list" className="px-1 text-sm font-semibold text-stone-400">
            提示（{hints.length}）
          </h2>
          <ol className="flex flex-col gap-2">
            {hints.map((hint, i) => (
              <li
                key={`${i}-${hint}`}
                className="rounded-md border border-sky-900 bg-sky-950/30 p-3 text-sm leading-6 text-sky-100"
              >
                {hint}
              </li>
            ))}
          </ol>
        </section>
      )}
      <section aria-labelledby="clue-list" className="flex flex-col gap-2">
        <h2 id="clue-list" className="px-1 text-sm font-semibold text-stone-400">
          證物（{clues.length}）
        </h2>
        {clues.length === 0 ? (
          <p className="px-1 text-sm text-stone-500">還沒有證物，試著從審問中問出來。</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {clues.map((c) => {
              const isNew = newClueIds.includes(c.id);
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => isNew && onSeen(c.id)}
                    className={`w-full rounded-md border p-3 text-left ${
                      isNew
                        ? 'border-amber-500 bg-amber-950/30'
                        : 'cursor-default border-stone-700 bg-stone-900/60'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className="font-medium text-amber-300">{c.name}</span>
                      {isNew && (
                        <span className="rounded bg-amber-500 px-1.5 text-xs font-bold text-stone-950">
                          新
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-sm leading-6 text-stone-300">
                      {c.description}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="notes" className="flex flex-col gap-2">
        <h2 id="notes" className="px-1 text-sm font-semibold text-stone-400">
          筆記
        </h2>
        <textarea
          aria-labelledby="notes"
          rows={6}
          value={notes}
          maxLength={MAX_NOTES_CHARS}
          onChange={(e) => onNotesChange(e.target.value)}
          placeholder="記下時間、矛盾、可疑的地方…"
          className="w-full resize-y rounded-md border border-stone-700 bg-stone-900 px-3 py-2 text-sm leading-6 text-stone-100 placeholder:text-stone-500 focus:border-amber-500 focus:outline-none"
        />
        <p className="px-1 text-xs text-stone-500">自動保存</p>
      </section>
    </div>
  );
}
