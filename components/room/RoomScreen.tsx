'use client';

import { useEffect, useRef, useState } from 'react';
import { DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import { isAbortError } from '@/lib/game/api';
import { requestHint } from '@/lib/game/hint';
import { askSuspect } from '@/lib/game/interrogate';
import { isOutdatedCuratedSave, loadCuratedCase } from '@/lib/game/curated';
import { investigateSpot } from '@/lib/game/investigate';
import { friendlyError } from '@/lib/game/messages';
import { useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';
import { ChatPanel, type PendingAsk } from './ChatPanel';
import { CluePanel } from './CluePanel';
import { ScenePanel } from './ScenePanel';
import { SuspectList } from './SuspectList';

const EMPTY: never[] = [];

/** 對話時間戳（放在元件外：只在事件處理中呼叫） */
const now = () => Date.now();

type Tab = 'scene' | 'suspects' | 'chat' | 'clues';
const TABS: { id: Tab; label: string }[] = [
  { id: 'scene', label: '現場' },
  { id: 'suspects', label: '嫌疑人' },
  { id: 'chat', label: '對話' },
  { id: 'clues', label: '證物' },
];

/**
 * 審問室（SPEC 8-5）：上方列＋左欄（調查現場、嫌疑人）／中欄（現場或對話）／右欄證物與筆記。
 * 手機版（lg 以下）改成分頁。
 */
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
  const hints = useGameStore((s) => s.hints);
  const roomView = useGameStore((s) => s.roomView);
  const sceneImage = useGameStore((s) => s.sceneImage);
  const spotAreas = useGameStore((s) => s.spotAreas);
  const investigations = useGameStore((s) => s.investigations);
  const caseSource = useGameStore((s) => s.caseSource);
  const {
    selectSuspect,
    setRoomView,
    recordExchange,
    recordInvestigation,
    goAccuse,
    markClueSeen,
    setNotes,
    addHint,
  } = useGameStore.getState();

  const [tab, setTab] = useState<Tab>(roomView === 'scene' ? 'scene' : 'chat');
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  /** 準備出示的證物（對話框的「出示證物」或證物卡的「拿給…看」） */
  const [presentedId, setPresentedId] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintWaitSec, setHintWaitSec] = useState<number | null>(null);
  const [hintError, setHintError] = useState<string | null>(null);
  /** 剛拿到、還沒關掉的提示 */
  const [freshHint, setFreshHint] = useState<string | null>(null);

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
  // 舊存檔（v1.11 之前）沒有調查點
  const spots = publicCase.spots ?? EMPTY;
  const hasScene = spots.length > 0;
  const view = hasScene ? roomView : 'chat';
  const config = DIFFICULTY_CONFIG[difficulty];
  const active = suspects.find((s) => s.id === storedActiveId) ?? suspects[0];
  const messages = conversations[active.id] ?? EMPTY;
  const investigatedCount = spots.filter((s) => investigations[s.id]).length;

  function showTab(next: Tab) {
    setTab(next);
    if (next === 'scene') setRoomView('scene');
    if (next === 'chat') setRoomView('chat');
  }

  async function inspect(spotId: string): Promise<boolean> {
    if (!sealed) return false;
    try {
      const result = await investigateSpot({ sealed, spotId });
      recordInvestigation(spotId, result);
      return true;
    } catch {
      return false;
    }
  }

  /** 舊存檔：重新載入同一份精選案件（新版有調查點），目前進度清掉 */
  async function restartCase() {
    if (!publicCase) return;
    setRestarting(true);
    setRestartError(null);
    try {
      const loaded = await loadCuratedCase(publicCase.id);
      useGameStore.getState().startCase({ ...loaded, source: 'curated' });
    } catch {
      setRestartError('重新載入失敗，請再試一次。');
      setRestarting(false);
    }
  }

  /** 「拿給…看」：切到那位嫌疑人的對話，帶上要出示的證物 */
  function present(suspectId: string, clueId: string) {
    if (pending !== null) return;
    selectSuspect(suspectId);
    setPresentedId(clueId);
    setError(null);
    setTab('chat');
  }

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
        at: now(),
      });
      return true;
    } catch (caught) {
      if (!isAbortError(caught)) setError(friendlyError(caught));
      return false;
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setPending(null);
      setWaitSec(null);
    }
  }

  async function hint() {
    if (hintsLeft <= 0 || hintLoading) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setHintLoading(true);
    setHintError(null);
    try {
      const { hint: text } = await requestHint(useGameStore.getState(), {
        signal: controller.signal,
        onWait: setHintWaitSec,
      });
      addHint(text);
      setFreshHint(text);
    } catch (caught) {
      if (!isAbortError(caught)) setHintError(friendlyError(caught));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setHintLoading(false);
      setHintWaitSec(null);
    }
  }

  const busy = pending !== null || hintLoading;
  /** 手機版只顯示目前分頁；桌機三欄都顯示 */
  const shown = (id: Tab) => `${tab === id ? 'flex' : 'hidden'} lg:flex`;

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 py-4 lg:h-dvh">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 pb-3">
        <div className="min-w-0">
          <h1 className="truncate font-serif text-xl font-bold tracking-wide">
            {publicInfo.title}
          </h1>
          <p className="text-sm text-stone-400">
            剩餘提問{' '}
            <span
              className={questionsLeft <= 5 ? 'font-semibold text-amber-300' : 'text-stone-200'}
            >
              {questionsLeft} / {config.maxQuestions}
            </span>
            {config.hints > 0 && <>・剩餘提示 {hintsLeft}</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {config.hints > 0 && (
            <Button
              variant="ghost"
              disabled={busy || hintsLeft <= 0}
              onClick={() => void hint()}
              title={config.hintPenalty > 0 ? `每次扣 ${config.hintPenalty} 分` : '不扣分'}
            >
              {hintLoading
                ? hintWaitSec !== null
                  ? `AI 休息中（${hintWaitSec}）`
                  : '想提示中…'
                : `提示${config.hintPenalty > 0 ? `（−${config.hintPenalty} 分）` : ''}`}
            </Button>
          )}
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => useGameStore.setState({ phase: 'briefing' })}
          >
            案情簡報
          </Button>
          <Button variant="secondary" disabled={busy} onClick={goAccuse}>
            指認兇手
          </Button>
        </div>
      </header>

      {isOutdatedCuratedSave(caseSource, publicCase) && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-md border border-amber-700 bg-amber-950/40 px-4 py-3 text-sm text-amber-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <p>
            這一局是改版前開始的，沒有「調查現場」，提問與提示次數也是舊的。重新開始這個案件就能在現場圖上找證物。
            {restartError && <span className="ml-1 text-red-300">{restartError}</span>}
          </p>
          <Button
            className="shrink-0"
            disabled={restarting || busy}
            onClick={() => void restartCase()}
          >
            {restarting ? '載入中…' : '重新開始這個案件'}
          </Button>
        </div>
      )}

      {(freshHint || hintError) && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-sm ${
            hintError
              ? 'border-red-800 bg-red-950/40 text-red-200'
              : 'border-sky-800 bg-sky-950/40 text-sky-100'
          }`}
        >
          <p>{hintError ?? `💡 ${freshHint}`}</p>
          <button
            type="button"
            aria-label="關閉提示"
            className="text-stone-400 hover:text-stone-100"
            onClick={() => {
              setFreshHint(null);
              setHintError(null);
            }}
          >
            ✕
          </button>
        </div>
      )}

      <nav
        aria-label="審問室分頁"
        className={`grid gap-1 lg:hidden ${hasScene ? 'grid-cols-4' : 'grid-cols-3'}`}
      >
        {TABS.filter((t) => hasScene || t.id !== 'scene').map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => showTab(t.id)}
            className={`rounded-md py-2 text-sm ${
              tab === t.id ? 'bg-stone-800 text-amber-300' : 'text-stone-400'
            }`}
          >
            {t.label}
            {t.id === 'clues' && newClueIds.length > 0 && (
              <span className="ml-1 rounded bg-amber-500 px-1 text-xs font-bold text-stone-950">
                新
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[15rem_minmax(0,1fr)_18rem]">
        <aside className={`${shown('suspects')} min-h-0 min-w-0 flex-col gap-4 lg:overflow-y-auto`}>
          {hasScene && (
            <button
              type="button"
              aria-pressed={view === 'scene'}
              disabled={pending !== null}
              onClick={() => showTab('scene')}
              className={`hidden w-full items-center gap-3 rounded-md border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 lg:flex ${
                view === 'scene'
                  ? 'border-amber-500 bg-amber-950/30'
                  : 'border-stone-700 hover:border-stone-500'
              }`}
            >
              <span
                aria-hidden
                className="flex size-14 shrink-0 items-center justify-center rounded-full bg-stone-800 text-2xl ring-1 ring-stone-600"
              >
                🔍
              </span>
              <span className="min-w-0">
                <span className="block font-medium">調查現場</span>
                <span className="block text-xs text-stone-400">
                  已調查 {investigatedCount} / {spots.length} 處・不扣提問
                </span>
              </span>
            </button>
          )}
          <SuspectList
            suspects={suspects}
            conversations={conversations}
            activeId={view === 'chat' ? active.id : ''}
            disabled={pending !== null}
            onSelect={(id) => {
              selectSuspect(id);
              setError(null);
              setTab('chat');
            }}
          />
        </aside>
        <div
          className={`${tab === 'scene' || tab === 'chat' ? 'flex' : 'hidden'} min-h-0 min-w-0 flex-col lg:flex`}
        >
          {view === 'scene' ? (
            <ScenePanel
              setting={publicInfo.setting}
              image={sceneImage}
              spots={spots}
              spotAreas={spotAreas}
              investigations={investigations}
              clues={unlockedClues}
              suspects={suspects}
              onInvestigate={inspect}
              onPresent={present}
            />
          ) : (
            <ChatPanel
              suspect={active}
              messages={messages}
              clues={unlockedClues}
              pending={pending}
              waitSec={waitSec}
              error={error}
              questionsLeft={questionsLeft}
              victimName={publicInfo.victim.name}
              presentedId={presentedId}
              onPresentedChange={setPresentedId}
              onAsk={ask}
              onAccuse={goAccuse}
            />
          )}
        </div>
        <aside className={`${shown('clues')} min-h-0 min-w-0 flex-col lg:overflow-y-auto`}>
          <CluePanel
            hints={hints}
            clues={unlockedClues}
            newClueIds={newClueIds}
            notes={notes}
            suspects={suspects}
            presentDisabled={pending !== null}
            onSeen={markClueSeen}
            onPresent={present}
            onNotesChange={setNotes}
          />
        </aside>
      </div>
    </div>
  );
}
