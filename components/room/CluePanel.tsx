'use client';

import type { PublicClue } from '@/lib/case/types';

/** 右欄：已取得的證物。（「新」標記、出示證物、筆記區在 M6 加上） */
export function CluePanel({ clues }: { clues: PublicClue[] }) {
  return (
    <section aria-labelledby="clue-list" className="flex flex-col gap-2">
      <h2 id="clue-list" className="px-1 text-sm font-semibold text-stone-400">
        證物（{clues.length}）
      </h2>
      {clues.length === 0 ? (
        <p className="px-1 text-sm text-stone-500">還沒有證物，試著從審問中問出來。</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {clues.map((c) => (
            <li key={c.id} className="rounded-md border border-stone-700 bg-stone-900/60 p-3">
              <p className="font-medium text-amber-300">{c.name}</p>
              <p className="mt-1 text-sm leading-6 text-stone-300">{c.description}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
