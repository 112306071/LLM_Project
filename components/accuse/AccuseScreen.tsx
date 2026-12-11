'use client';

import { type FormEvent, useEffect, useRef, useState } from 'react';
import { DIFFICULTY_CONFIG } from '@/lib/case/difficulty';
import { accompliceAllowed } from '@/lib/case/puzzleTypes';
import { NO_ACCOMPLICE } from '@/lib/case/types';
import { submitAccusation } from '@/lib/game/accuse';
import { isAbortError } from '@/lib/game/api';
import { friendlyError } from '@/lib/game/messages';
import { buildProgress } from '@/lib/game/progress';
import { useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';

const FIELD_CLASS =
  'w-full rounded-md border border-stone-600 bg-stone-900 px-3 py-2 text-stone-100 focus:border-amber-500 focus:outline-none disabled:opacity-60';
const MAX_ANSWER_CHARS = 300;

/** 指認（SPEC 8-6）：依難度顯示必填欄位，送出後揭曉。 */
export function AccuseScreen() {
  const publicCase = useGameStore((s) => s.publicCase);
  const sealed = useGameStore((s) => s.sealed);
  const questionsLeft = useGameStore((s) => s.questionsLeft);
  const unlockedClues = useGameStore((s) => s.unlockedClues);
  const { backToRoom, finishCase } = useGameStore.getState();

  const [culpritId, setCulpritId] = useState('');
  const [evidenceClueId, setEvidenceClueId] = useState('');
  const [motive, setMotive] = useState('');
  const [method, setMethod] = useState('');
  const [accompliceId, setAccompliceId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [waitSec, setWaitSec] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
    return () => abortRef.current?.abort();
  }, []);

  if (!publicCase || !sealed) return null;
  const config = DIFFICULTY_CONFIG[publicCase.difficulty];
  // 困難版一律要回答共犯（可以選「無」）；前端不知道這一案有沒有共犯
  const asksAccomplice = accompliceAllowed(publicCase.difficulty);
  const needs = (field: 'evidence' | 'motive' | 'method') => config.accuseRequires.includes(field);
  const complete =
    culpritId !== '' &&
    (!needs('evidence') || evidenceClueId !== '') &&
    (!needs('motive') || motive.trim() !== '') &&
    (!needs('method') || method.trim() !== '') &&
    (!asksAccomplice || accompliceId !== '');
  const usesJudge = needs('motive') || needs('method');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!complete || submitting || !sealed) return;
    const { conversations, hintsUsed } = useGameStore.getState();
    const controller = new AbortController();
    abortRef.current = controller;
    setSubmitting(true);
    setError(null);
    try {
      const result = await submitAccusation(
        {
          sealed,
          culpritId,
          evidenceClueId: needs('evidence') ? evidenceClueId : undefined,
          motive: needs('motive') ? motive.trim() : undefined,
          method: needs('method') ? method.trim() : undefined,
          accompliceId: asksAccomplice ? accompliceId : undefined,
          stats: { questionsLeft, hintsUsed },
          progress: buildProgress(conversations, unlockedClues),
        },
        { signal: controller.signal, onWait: setWaitSec },
      );
      finishCase(result);
    } catch (caught) {
      if (!isAbortError(caught)) setError(friendlyError(caught));
    } finally {
      setSubmitting(false);
      setWaitSec(null);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-6 py-10"
    >
      <header>
        <p className="text-sm text-amber-400">{publicCase.publicInfo.title}</p>
        <h1 className="mt-1 font-serif text-4xl font-black tracking-widest">指認兇手</h1>
        <p className="mt-2 text-stone-400">說出你的推理。提交後就會揭曉真相，不能再修改。</p>
      </header>

      <label className="flex flex-col gap-2">
        <span className="font-medium">兇手是誰？</span>
        <select
          className={FIELD_CLASS}
          value={culpritId}
          disabled={submitting}
          onChange={(e) => {
            setCulpritId(e.target.value);
            if (e.target.value === accompliceId) setAccompliceId('');
          }}
        >
          <option value="">請選擇</option>
          {publicCase.suspects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}（{s.occupation}）
            </option>
          ))}
        </select>
      </label>

      {needs('evidence') && (
        <label className="flex flex-col gap-2">
          <span className="font-medium">哪一項證物能定他的罪？</span>
          <select
            className={FIELD_CLASS}
            value={evidenceClueId}
            disabled={submitting}
            onChange={(e) => setEvidenceClueId(e.target.value)}
          >
            <option value="">請選擇</option>
            {unlockedClues.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {needs('motive') && (
        <label className="flex flex-col gap-2">
          <span className="font-medium">動機是什麼？</span>
          <textarea
            rows={3}
            className={FIELD_CLASS}
            value={motive}
            maxLength={MAX_ANSWER_CHARS}
            disabled={submitting}
            onChange={(e) => setMotive(e.target.value)}
            placeholder="他為什麼要殺人？"
          />
        </label>
      )}

      {needs('method') && (
        <label className="flex flex-col gap-2">
          <span className="font-medium">怎麼下手的？</span>
          <textarea
            rows={3}
            className={FIELD_CLASS}
            value={method}
            maxLength={MAX_ANSWER_CHARS}
            disabled={submitting}
            onChange={(e) => setMethod(e.target.value)}
            placeholder="用什麼方法、怎麼避開別人的耳目？"
          />
        </label>
      )}

      {asksAccomplice && (
        <label className="flex flex-col gap-2">
          <span className="font-medium">
            共犯是誰？
            <span className="ml-2 text-sm text-stone-400">
              （不一定有共犯；認為沒有就選「無」。答對 +10 分）
            </span>
          </span>
          <select
            className={FIELD_CLASS}
            value={accompliceId}
            disabled={submitting}
            onChange={(e) => setAccompliceId(e.target.value)}
          >
            <option value="">請選擇</option>
            <option value={NO_ACCOMPLICE}>無（沒有共犯）</option>
            {publicCase.suspects
              .filter((s) => s.id !== culpritId)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}（{s.occupation}）
                </option>
              ))}
          </select>
        </label>
      )}

      {error && (
        <p role="alert" className="rounded-md bg-red-950/50 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}
      {submitting && (
        <p aria-live="polite" className="text-sm text-stone-400">
          {waitSec !== null
            ? `AI 休息中，${waitSec} 秒後自動再試…`
            : usesJudge
              ? '判官正在審理你的推理…（約需 10～30 秒）'
              : '正在核對你的推理…'}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={!complete || submitting}>
          {submitting ? '審理中…' : '提交推理'}
        </Button>
        {questionsLeft > 0 && (
          <Button variant="ghost" disabled={submitting} onClick={backToRoom}>
            回到審問室（剩 {questionsLeft} 次提問）
          </Button>
        )}
      </div>
    </form>
  );
}
