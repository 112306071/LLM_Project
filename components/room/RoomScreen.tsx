'use client';

import { useEffect, useRef, useState } from 'react';
import { DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import { ApiError, isAbortError } from '@/lib/game/api';
import { askSuspect } from '@/lib/game/interrogate';
import { RateLimitStop } from '@/lib/game/retry';
import { useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';
import { ChatPanel, type PendingAsk } from './ChatPanel';
import { CluePanel } from './CluePanel';
import { SuspectList } from './SuspectList';

const EMPTY: never[] = [];

function errorMessage(error: unknown): string {
  if (error instanceof RateLimitStop) {
    return error.reason === 'quota'
      ? 'AI 今日額度用完了。進度已經保存，之後可以回來繼續這一局。'
      : 'AI 一直很忙，請稍後再問一次。';
  }
  if (error instanceof ApiError) return error.message;
  return '發生錯誤，請再問一次。';
}

/** 審問室（SPEC 8-5）：上方列＋左欄嫌疑人／中欄對話／右欄證物與筆記。 */
export function RoomScreen() {
  const publicCase = useGameStore((s) => s.publicCase);
  const sealed = useGameStore((s) => s.sealed);
  const questionsLeft = useGameStore((s) => s.questionsLeft);
  const hintsLeft = useGameStore((s) => s.hintsLeft);
  const conversations = useGameStore((s) => s.conversations);
  const unlockedClues = useGameStore((s) => s.unlockedClues);
  const newClueIds = useGameStore((s) => s.newClueIds);
  const notes = useGameStore((s) => s.notes);
  const storedActiveId = useGameStore((s) => s.activeSuspectId);
  const { selectSuspect, recordExchange, goAccuse, markClueSeen, setNotes } =
    useGameStore.getState();

  const [pending, setPending] = useState<PendingAsk | null>(null);
  const [waitSec, setWaitSec] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // 從簡報捲到底按「開始調查」進來時，回到頁首；離開畫面時取消進行中的請求
  useEffect(() => {
    window.scrollTo(0, 0);
    return () => abortRef.current?.abort();
  }, []);

  if (!publicCase || !sealed) return null;
  const { suspects, publicInfo, difficulty } = publicCase;
  const config = DIFFICULTY_CONFIG[difficulty];
  const active = suspects.find((s) => s.id === storedActiveId) ?? suspects[0];
  const messages = conversations[active.id] ?? EMPTY;

  async function ask({ question, presentedClueId }: PendingAsk): Promise<boolean> {
    if (!sealed) return false;
    const controller = new AbortController();
    abortRef.current = controller;
    const suspectId = active.id;
    setPending({ question, presentedClueId });
    setError(null);
    try {
      const result = await askSuspect(
        {
          sealed,
          suspectId,
          history: messages,
          question,
          presentedClueId,
          unlockedClueIds: unlockedClues.map((c) => c.id),
        },
        { signal: controller.signal, onWait: setWaitSec },
      );
      recordExchange({
        suspectId,
        question,
        presentedClueId,
        reply: result.reply,
        brokeLie: result.brokeLie,
        unlockedClues: result.unlockedClues,
        at: Date.now(),
      });
      return true;
    } catch (caught) {
      if (!isAbortError(caught)) setError(errorMessage(caught));
      return false;
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setPending(null);
      setWaitSec(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 lg:h-dvh">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 pb-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold">{publicInfo.title}</h1>
          <p className="text-sm text-stone-400">
            剩餘提問{' '}
            <span
              className={questionsLeft <= 5 ? 'font-semibold text-amber-300' : 'text-stone-200'}
            >
              {questionsLeft} / {config.maxQuestions}
            </span>
            ・剩餘提示 {hintsLeft}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            disabled={pending !== null}
            onClick={() => useGameStore.setState({ phase: 'briefing' })}
          >
            案情簡報
          </Button>
          <Button variant="secondary" disabled={pending !== null} onClick={goAccuse}>
            指認兇手
          </Button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[15rem_minmax(0,1fr)_18rem]">
        <aside className="min-h-0 min-w-0 lg:overflow-y-auto">
          <SuspectList
            suspects={suspects}
            conversations={conversations}
            activeId={active.id}
            disabled={pending !== null}
            onSelect={(id) => {
              selectSuspect(id);
              setError(null);
            }}
          />
        </aside>
        <ChatPanel
          suspect={active}
          messages={messages}
          clues={unlockedClues}
          pending={pending}
          waitSec={waitSec}
          error={error}
          questionsLeft={questionsLeft}
          onAsk={ask}
          onAccuse={goAccuse}
        />
        <aside className="min-h-0 min-w-0 lg:overflow-y-auto">
          <CluePanel
            clues={unlockedClues}
            newClueIds={newClueIds}
            notes={notes}
            onSeen={markClueSeen}
            onNotesChange={setNotes}
          />
        </aside>
      </div>
    </div>
  );
}
