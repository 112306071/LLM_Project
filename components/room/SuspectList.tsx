'use client';

import type { PublicSuspect } from '@/lib/case/types';
import type { ChatMessage } from '@/lib/game/store';

interface Props {
  suspects: PublicSuspect[];
  conversations: Record<string, ChatMessage[]>;
  activeId: string;
  /** 等待回覆時不能切換，避免回覆記到別人身上 */
  disabled: boolean;
  onSelect: (id: string) => void;
}

/** 左欄：嫌疑人卡片（頭像、名字、已問次數），點選切換。 */
export function SuspectList({ suspects, conversations, activeId, disabled, onSelect }: Props) {
  return (
    <nav aria-label="嫌疑人" className="flex flex-col gap-2">
      <h2 className="px-1 text-sm font-semibold text-stone-400">嫌疑人</h2>
      <ul className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
        {suspects.map((s) => {
          const asked = (conversations[s.id] ?? []).filter((m) => m.role === 'player').length;
          const active = s.id === activeId;
          return (
            <li key={s.id} className="shrink-0">
              <button
                type="button"
                aria-pressed={active}
                disabled={disabled && !active}
                onClick={() => onSelect(s.id)}
                className={`flex w-full items-center gap-3 rounded-md border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? 'border-amber-500 bg-amber-950/30'
                    : 'border-stone-700 hover:border-stone-500'
                }`}
              >
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-stone-700 text-lg font-bold text-amber-200"
                >
                  {s.name.slice(0, 1)}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">{s.name}</span>
                  <span className="block truncate text-xs text-stone-400">
                    {s.occupation}・已問 {asked} 次
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
