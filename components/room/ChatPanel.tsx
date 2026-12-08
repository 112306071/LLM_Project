'use client';

import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { PublicClue, PublicSuspect } from '@/lib/case/types';
import type { ChatMessage } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';

export const MAX_QUESTION_CHARS = 300;

/** 送出後、還沒收到回覆的那一問 */
export interface PendingAsk {
  question: string;
  presentedClueId?: string;
}

interface Props {
  suspect: PublicSuspect;
  messages: ChatMessage[];
  /** 已取得的證物（出示證物用） */
  clues: PublicClue[];
  pending: PendingAsk | null;
  waitSec: number | null;
  error: string | null;
  questionsLeft: number;
  onAsk: (ask: PendingAsk) => Promise<boolean>;
  onAccuse: () => void;
}

/** 中欄：與目前嫌疑人的對話＋輸入框＋出示證物。 */
export function ChatPanel(props: Props) {
  const { suspect, messages, clues, pending, waitSec, error, questionsLeft } = props;
  const [draft, setDraft] = useState('');
  const [presentedId, setPresentedId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const busy = pending !== null;
  const outOfQuestions = questionsLeft <= 0;
  const question = draft.trim();
  const presented = clues.find((c) => c.id === presentedId);
  const canSend = (question.length > 0 || presented !== undefined) && !busy;
  const clueName = (id?: string) => clues.find((c) => c.id === id)?.name;

  // 有新訊息就捲到最下面
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, pending, suspect.id]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (!canSend || outOfQuestions) return;
    const ok = await props.onAsk({ question, presentedClueId: presented?.id });
    if (ok) {
      setDraft('');
      setPresentedId(null);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // 注音／倉頡選字時按 Enter 不算送出
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  return (
    <section
      aria-label={`審問${suspect.name}`}
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-3"
    >
      <header className="rounded-md border border-stone-700 bg-stone-900/60 px-4 py-3">
        <h2 className="text-lg font-semibold">{suspect.name}</h2>
        <p className="text-sm text-stone-400">
          {suspect.age} 歲・{suspect.occupation}・與死者：{suspect.relationToVictim}
        </p>
      </header>

      <div
        ref={scrollRef}
        aria-live="polite"
        className="flex min-h-64 flex-1 flex-col gap-3 overflow-y-auto rounded-md border border-stone-800 p-4"
      >
        {messages.length === 0 && !busy && (
          <p className="m-auto text-sm text-stone-500">
            問{suspect.name}當晚的行蹤、和死者的關係，或拿出證物質問他。
          </p>
        )}
        {messages.map((m, i) => (
          <Bubble
            key={`${m.at}-${i}`}
            message={m}
            speaker={suspect.name}
            clueName={clueName(m.presentedClueId)}
          />
        ))}
        {pending && (
          <>
            <Bubble
              message={{ role: 'player', content: pending.question, at: 0 }}
              speaker=""
              clueName={clueName(pending.presentedClueId)}
            />
            <p className="text-sm text-stone-400">
              {waitSec !== null
                ? `AI 休息中，${waitSec} 秒後自動再試…`
                : `${suspect.name}正在思考…`}
            </p>
          </>
        )}
      </div>

      {error && (
        <p role="alert" className="rounded-md bg-red-950/50 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      {outOfQuestions ? (
        <div className="flex flex-col items-start gap-3 rounded-md border border-amber-700 bg-amber-950/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-amber-100">提問次數用完了，該說出你的推理了。</p>
          <Button onClick={props.onAccuse}>前往指認</Button>
        </div>
      ) : (
        <form onSubmit={send} className="flex flex-col gap-2">
          {picking && (
            <div
              role="dialog"
              aria-label="選擇要出示的證物"
              onKeyDown={(e) => e.key === 'Escape' && setPicking(false)}
              className="flex max-h-60 flex-col gap-1 overflow-y-auto rounded-md border border-amber-700/60 bg-stone-900 p-2"
            >
              <p className="px-2 py-1 text-xs text-stone-400">
                選一項證物拿給{suspect.name}看（Esc 關閉）
              </p>
              {clues.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  autoFocus={c.id === clues[0]?.id}
                  onClick={() => {
                    setPresentedId(c.id);
                    setPicking(false);
                  }}
                  className="rounded px-2 py-2 text-left hover:bg-stone-800 focus:bg-stone-800 focus:outline-none"
                >
                  <span className="font-medium text-amber-300">{c.name}</span>
                  <span className="ml-2 line-clamp-1 text-xs text-stone-400">{c.description}</span>
                </button>
              ))}
            </div>
          )}
          {presented && (
            <p className="flex items-center gap-2 text-sm">
              <span className="rounded bg-amber-900/60 px-2 py-1 text-amber-100">
                出示：{presented.name}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPresentedId(null)}
                className="text-stone-400 hover:text-stone-100"
                aria-label="取消出示證物"
              >
                ✕
              </button>
            </p>
          )}
          <label htmlFor="question" className="sr-only">
            向{suspect.name}提問
          </label>
          <textarea
            id="question"
            rows={2}
            value={draft}
            maxLength={MAX_QUESTION_CHARS}
            disabled={busy}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={
              presented
                ? `出示「${presented.name}」時要問什麼？（可留空）`
                : `向${suspect.name}提問（Enter 送出，Shift+Enter 換行）`
            }
            className="w-full resize-none rounded-md border border-stone-600 bg-stone-900 px-3 py-2 text-stone-100 placeholder:text-stone-500 focus:border-amber-500 focus:outline-none disabled:opacity-60"
          />
          <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
            <span>
              {draft.length} / {MAX_QUESTION_CHARS}・每問一次扣 1 次提問
            </span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                disabled={busy || clues.length === 0}
                aria-expanded={picking}
                onClick={() => setPicking((v) => !v)}
              >
                出示證物
              </Button>
              <Button type="submit" disabled={!canSend}>
                {busy ? '等待回答…' : '提問'}
              </Button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}

function Bubble({
  message,
  speaker,
  clueName,
}: {
  message: ChatMessage;
  speaker: string;
  clueName?: string;
}) {
  if (message.role === 'system') {
    return (
      <p className="self-center rounded-full bg-amber-950/60 px-3 py-1 text-xs text-amber-200">
        {message.content}
      </p>
    );
  }
  const mine = message.role === 'player';
  return (
    <div className={`flex flex-col gap-1 ${mine ? 'items-end' : 'items-start'}`}>
      <span className="text-xs text-stone-500">{mine ? '你' : speaker}</span>
      {mine && clueName && (
        <span className="rounded bg-amber-900/60 px-2 py-0.5 text-xs text-amber-100">
          出示證物「{clueName}」
        </span>
      )}
      {message.content && (
        <p
          className={`max-w-[85%] whitespace-pre-line rounded-lg px-3 py-2 leading-7 ${
            mine ? 'bg-amber-700/40 text-amber-50' : 'bg-stone-800 text-stone-100'
          }`}
        >
          {message.content}
        </p>
      )}
    </div>
  );
}
