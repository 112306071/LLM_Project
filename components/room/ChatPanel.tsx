'use client';

import { type FormEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { PublicSuspect } from '@/lib/case/types';
import type { ChatMessage } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';

export const MAX_QUESTION_CHARS = 300;

interface Props {
  suspect: PublicSuspect;
  messages: ChatMessage[];
  /** 送出後、還沒收到回覆的問題 */
  pendingQuestion: string | null;
  waitSec: number | null;
  error: string | null;
  questionsLeft: number;
  onAsk: (question: string) => Promise<boolean>;
  onAccuse: () => void;
}

/** 中欄：與目前嫌疑人的對話＋輸入框。 */
export function ChatPanel(props: Props) {
  const { suspect, messages, pendingQuestion, waitSec, error, questionsLeft } = props;
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const busy = pendingQuestion !== null;
  const outOfQuestions = questionsLeft <= 0;
  const question = draft.trim();

  // 有新訊息就捲到最下面
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, pendingQuestion, suspect.id]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (!question || busy || outOfQuestions) return;
    if (await props.onAsk(question)) setDraft('');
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
            問{suspect.name}當晚的行蹤、和死者的關係，或任何你在意的事。
          </p>
        )}
        {messages.map((m, i) => (
          <Bubble key={`${m.at}-${i}`} message={m} speaker={suspect.name} />
        ))}
        {pendingQuestion !== null && (
          <>
            <Bubble message={{ role: 'player', content: pendingQuestion, at: 0 }} speaker="" />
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
            placeholder={`向${suspect.name}提問（Enter 送出，Shift+Enter 換行）`}
            className="w-full resize-none rounded-md border border-stone-600 bg-stone-900 px-3 py-2 text-stone-100 placeholder:text-stone-500 focus:border-amber-500 focus:outline-none disabled:opacity-60"
          />
          <div className="flex items-center justify-between text-xs text-stone-500">
            <span>
              {draft.length} / {MAX_QUESTION_CHARS}・每問一次扣 1 次提問
            </span>
            <Button type="submit" disabled={!question || busy}>
              {busy ? '等待回答…' : '提問'}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

function Bubble({ message, speaker }: { message: ChatMessage; speaker: string }) {
  if (message.role === 'system') {
    return <p className="text-center text-xs text-stone-500">{message.content}</p>;
  }
  const mine = message.role === 'player';
  return (
    <div className={`flex flex-col gap-1 ${mine ? 'items-end' : 'items-start'}`}>
      <span className="text-xs text-stone-500">{mine ? '你' : speaker}</span>
      <p
        className={`max-w-[85%] whitespace-pre-line rounded-lg px-3 py-2 leading-7 ${
          mine ? 'bg-amber-700/40 text-amber-50' : 'bg-stone-800 text-stone-100'
        }`}
      >
        {message.content}
      </p>
    </div>
  );
}
