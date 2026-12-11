'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import type { AccuseParts, Grade } from '@/lib/case/types';
import { useGameStore } from '@/lib/game/store';
import { PUZZLE_TYPE_LABEL, PUZZLE_TYPE_SUMMARY } from '@/lib/case/puzzleTypes';
import { Button } from '@/components/ui/Button';
import { Stars } from '@/components/ui/Stars';
import { ReviewSection } from './ReviewSection';

const PART_LABEL: Record<keyof AccuseParts, string> = {
  culprit: '兇手',
  evidence: '關鍵證物',
  motive: '動機',
  method: '手法',
  accomplice: '共犯',
};
const PART_ORDER: (keyof AccuseParts)[] = ['culprit', 'evidence', 'motive', 'method', 'accomplice'];

/** 真相揭曉（SPEC 8-7）：對錯、分數與等級、講評、時間線、秘密與謊言、推理回顧。 */
export function RevealScreen() {
  const router = useRouter();
  const publicCase = useGameStore((s) => s.publicCase);
  const result = useGameStore((s) => s.result);
  const backToSelect = useGameStore((s) => s.backToSelect);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  if (!publicCase || !result) return null;
  const { truth, suspectsReveal, puzzleType, stars } = result.reveal;
  const name = (id?: string) => publicCase.suspects.find((s) => s.id === id)?.name ?? id ?? '';
  const guilty = new Set([truth.culpritId, truth.accompliceId].filter(Boolean));

  return (
    <article className="mx-auto flex w-full max-w-3xl flex-1 animate-fade-in flex-col gap-10 px-6 py-10">
      <header
        className={`flex flex-col gap-4 rounded-lg border p-6 sm:flex-row sm:items-center sm:justify-between ${
          result.correct ? 'border-emerald-700 bg-emerald-950/30' : 'border-red-800 bg-red-950/30'
        }`}
      >
        <div>
          <p className="text-sm text-stone-400">{publicCase.publicInfo.title}</p>
          <h1 className="mt-1 font-serif text-4xl font-black tracking-wide">
            {result.correct ? '破案了！' : '真兇另有其人'}
          </h1>
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {PART_ORDER.filter((p) => result.parts[p] !== undefined).map((p) => (
              <li key={p} className={result.parts[p] ? 'text-emerald-300' : 'text-red-300'}>
                {result.parts[p] ? '✓' : '✗'} {PART_LABEL[p]}
              </li>
            ))}
          </ul>
        </div>
        <GradeStamp grade={result.grade} score={result.score} correct={result.correct} />
      </header>

      {(result.scoreBreakdown ?? []).length > 0 && (
        <section aria-labelledby="breakdown" className="flex flex-col gap-2">
          <h2 id="breakdown" className="font-serif text-2xl font-bold tracking-wide">
            得分明細
          </h2>
          <table className="w-full text-sm">
            <tbody>
              {result.scoreBreakdown.map((item, i) => (
                <tr key={`${item.label}-${i}`} className="border-b border-stone-800">
                  <td className="py-1.5 text-stone-300">{item.label}</td>
                  <td
                    className={`py-1.5 text-right font-mono ${
                      item.points > 0
                        ? 'text-emerald-300'
                        : item.points < 0
                          ? 'text-red-300'
                          : 'text-stone-500'
                    }`}
                  >
                    {item.points > 0 ? `+${item.points}` : item.points}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td className="pt-2 font-semibold">總分</td>
                <td className="pt-2 text-right font-mono font-semibold text-amber-300">
                  {result.score}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}

      <section aria-labelledby="comment" className="flex flex-col gap-2">
        <h2 id="comment" className="font-serif text-2xl font-bold tracking-wide">
          講評
        </h2>
        <p className="leading-8 text-stone-200">{result.judgeComment}</p>
      </section>

      <section aria-labelledby="truth" className="flex flex-col gap-3">
        <h2 id="truth" className="text-2xl font-semibold">
          真相
        </h2>
        <dl className="grid gap-3 rounded-lg border border-stone-700 p-5 sm:grid-cols-[6rem_1fr]">
          <dt className="text-stone-500">兇手</dt>
          <dd className="font-semibold text-red-300">{name(truth.culpritId)}</dd>
          {(truth.accompliceId || result.parts.accomplice !== undefined) && (
            <>
              <dt className="text-stone-500">共犯</dt>
              <dd className={`font-semibold ${truth.accompliceId ? 'text-red-300' : 'text-stone-300'}`}>
                {truth.accompliceId ? name(truth.accompliceId) : '無（這一案沒有共犯）'}
              </dd>
            </>
          )}
          <dt className="text-stone-500">動機</dt>
          <dd className="text-stone-200">{truth.motive}</dd>
          <dt className="text-stone-500">手法</dt>
          <dd className="text-stone-200">{truth.method}</dd>
          {puzzleType && (
            <>
              <dt className="text-stone-500">推理類型</dt>
              <dd className="text-stone-200">
                <span className="font-semibold text-amber-300">
                  {PUZZLE_TYPE_LABEL[puzzleType]}
                </span>
                {stars !== undefined && <Stars count={stars} className="ml-3 text-sm" />}
                <span className="mt-1 block text-sm text-stone-400">
                  {PUZZLE_TYPE_SUMMARY[puzzleType]}
                </span>
              </dd>
            </>
          )}
        </dl>
      </section>

      <section aria-labelledby="timeline" className="flex flex-col gap-3">
        <h2 id="timeline" className="text-2xl font-semibold">
          完整時間線
        </h2>
        <ol className="flex flex-col border-l border-stone-700">
          {truth.timeline.map((e, i) => {
            const byGuilty = e.actorIds.some((id) => guilty.has(id));
            return (
              <li key={`${e.time}-${i}`} className="relative py-2 pl-6">
                <span
                  aria-hidden
                  className={`absolute top-4 -left-1.5 size-3 rounded-full ${byGuilty ? 'bg-red-500' : 'bg-stone-600'}`}
                />
                <span className="font-mono text-sm text-amber-300">{e.time}</span>
                <p className={byGuilty ? 'text-red-200' : 'text-stone-300'}>
                  {byGuilty && <span className="sr-only">（兇手行動）</span>}
                  {e.event}
                </p>
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-stone-500">
          紅點是兇手{truth.accompliceId ? '或共犯' : ''}的行動。
        </p>
      </section>

      <section aria-labelledby="secrets" className="flex flex-col gap-3">
        <h2 id="secrets" className="text-2xl font-semibold">
          每個人隱瞞的事
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {suspectsReveal.map((s) => (
            <li key={s.id} className="rounded-md border border-stone-700 p-4 text-sm">
              <p className="text-base font-medium">
                {name(s.id)}
                {guilty.has(s.id) && (
                  <span className="ml-2 rounded bg-red-900 px-1.5 text-xs text-red-100">
                    {s.id === truth.culpritId ? '兇手' : '共犯'}
                  </span>
                )}
              </p>
              {s.secret && <p className="mt-2 text-stone-300">秘密：{s.secret}</p>}
              {s.lies.map((lie) => (
                <p key={lie} className="mt-2 text-stone-400">
                  說謊：{lie}
                </p>
              ))}
              {!s.secret && s.lies.length === 0 && (
                <p className="mt-2 text-stone-500">沒有隱瞞什麼。</p>
              )}
            </li>
          ))}
        </ul>
      </section>

      <ReviewSection review={result.review} suspects={publicCase.suspects} />

      <footer className="flex flex-wrap items-center gap-3 border-t border-stone-800 pt-6">
        <Button
          onClick={() => {
            backToSelect();
            router.push('/');
          }}
        >
          再玩一局
        </Button>
      </footer>
    </article>
  );
}

/** 等級印章：結案時「蓋」下來（減少動態效果時直接顯示）。 */
function GradeStamp({ grade, score, correct }: { grade: Grade; score: number; correct: boolean }) {
  const color = correct ? 'border-red-600 text-red-500' : 'border-stone-500 text-stone-400';
  return (
    <div className="flex flex-col items-center gap-2 self-center px-4">
      <div
        role="img"
        aria-label={`等級 ${grade}，${score} 分`}
        className={`flex size-28 animate-stamp flex-col items-center justify-center rounded-full border-4 border-double bg-black/20 font-serif mix-blend-screen ${color}`}
      >
        <span className="text-[0.65rem] tracking-[0.4em]">{correct ? '結案' : '誤判'}</span>
        <span className="text-6xl leading-none font-black">{grade}</span>
      </div>
      <p className="animate-fade-in text-stone-300 [animation-delay:900ms]">{score} 分</p>
    </div>
  );
}
