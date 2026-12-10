'use client';

import { useId, useState } from 'react';
import type { PublicSuspect } from '@/lib/case/types';
import { Portrait } from '@/components/ui/Portrait';

interface Props {
  suspects: PublicSuspect[];
  /** 證物名稱（無障礙標籤用） */
  clueName: string;
  disabled?: boolean;
  onPick: (suspectId: string) => void;
}

/** 「拿給…看」：展開嫌疑人清單，選一位就切到他的對話並帶上這項證物。 */
export function PresentMenu({ suspects, clueName, disabled, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="self-start rounded border border-amber-700/70 px-2 py-1 text-xs text-amber-200 hover:border-amber-400 hover:text-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        拿給…看 {open ? '▴' : '▾'}
      </button>
      {open && (
        <ul
          id={listId}
          aria-label={`把「${clueName}」拿給誰看`}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          className="flex flex-wrap gap-1"
        >
          {suspects.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onPick(s.id);
                }}
                className="flex items-center gap-1.5 rounded-full border border-stone-700 bg-stone-900 py-0.5 pr-2.5 pl-0.5 text-xs text-stone-200 hover:border-amber-500 hover:text-amber-200"
              >
                <Portrait suspect={s} size="sm" />
                {s.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
