'use client';

import { useRouter } from 'next/navigation';
import { DIFFICULTY_LABEL, difficultyRules } from '@/lib/game/labels';
import { Stars } from '@/components/ui/Stars';
import { useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';
import { Portrait } from '@/components/ui/Portrait';
import { SceneImage } from './SceneImage';

export function BriefingScreen() {
  const router = useRouter();
  const publicCase = useGameStore((s) => s.publicCase);
  const caseSource = useGameStore((s) => s.caseSource);
  const beginInvestigation = useGameStore((s) => s.beginInvestigation);
  if (!publicCase) return null;
  const { publicInfo, suspects, initialClues, difficulty } = publicCase;

  return (
    <article className="mx-auto flex w-full max-w-5xl flex-1 animate-fade-in flex-col gap-8 px-6 py-10">
      <SceneImage setting={publicInfo.setting} />

      <header>
        <p className="text-sm text-amber-400">
          {caseSource === 'ai' ? 'AI 生成案件' : '精選案件'}｜難度：{DIFFICULTY_LABEL[difficulty]}
          {publicCase.stars !== undefined && (
            <Stars count={publicCase.stars} className="ml-2 align-middle text-sm" />
          )}
        </p>
        <h1 className="mt-1 font-serif text-4xl font-black tracking-wide sm:text-5xl">
          {publicInfo.title}
        </h1>
        <p className="mt-2 text-stone-400">{publicInfo.setting}</p>
      </header>

      <section aria-labelledby="briefing" className="flex flex-col gap-3">
        <h2 id="briefing" className="font-serif text-2xl font-bold tracking-wide">
          案情簡報
        </h2>
        <p className="whitespace-pre-line leading-8 text-stone-200">{publicInfo.briefing}</p>
      </section>

      <section
        aria-labelledby="victim"
        className="grid gap-4 rounded-lg border border-stone-700 bg-stone-900/60 p-5 sm:grid-cols-2"
      >
        <h2 id="victim" className="font-serif text-2xl font-bold tracking-wide sm:col-span-2">
          死者
        </h2>
        <div>
          <p className="text-lg font-medium">
            {publicInfo.victim.name}（{publicInfo.victim.age} 歲）
          </p>
          <p className="mt-1 text-sm text-stone-300">{publicInfo.victim.description}</p>
        </div>
        <dl className="space-y-2 text-sm">
          <div>
            <dt className="text-stone-500">發現經過</dt>
            <dd className="text-stone-200">{publicInfo.discovery}</dd>
          </div>
          <div>
            <dt className="text-stone-500">死因</dt>
            <dd className="text-stone-200">{publicInfo.causeOfDeath}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="suspects" className="flex flex-col gap-3">
        <h2 id="suspects" className="font-serif text-2xl font-bold tracking-wide">
          嫌疑人（{suspects.length} 位）
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {suspects.map((s) => (
            <li
              key={s.id}
              className="flex items-center gap-4 rounded-md border border-folder-edge bg-folder p-4"
            >
              <Portrait suspect={s} size="xl" />
              <div className="min-w-0">
                <p className="font-serif text-lg font-bold">
                  {s.name}
                  <span className="ml-2 font-sans text-sm font-normal text-stone-400">
                    {s.age} 歲・{s.occupation}
                  </span>
                </p>
                <p className="mt-1 text-sm text-stone-300">與死者：{s.relationToVictim}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {initialClues.length > 0 && (
        <section aria-labelledby="clues" className="flex flex-col gap-3">
          <h2 id="clues" className="font-serif text-2xl font-bold tracking-wide">
            現場證物
          </h2>
          <ul className="flex flex-col gap-2">
            {initialClues.map((c) => (
              <li key={c.id} className="rounded-md bg-stone-900/60 p-3 text-sm">
                <span className="font-medium text-amber-300">{c.name}</span>
                <span className="text-stone-300">：{c.description}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-stone-500">
            {publicCase.spots?.length
              ? '其他證物要調查現場或在審問中問出來才會出現。'
              : '其他證物要在審問中問出來才會出現。'}
          </p>
        </section>
      )}

      <section className="flex flex-col gap-4 rounded-lg border border-amber-800/60 bg-amber-950/20 p-5 sm:flex-row sm:items-center sm:justify-between">
        <ul className="text-sm text-stone-300">
          {difficultyRules(difficulty, publicCase.hasAccomplice).map((rule) => (
            <li key={rule}>・{rule}</li>
          ))}
        </ul>
        <div className="flex gap-3">
          <Button variant="ghost" onClick={() => router.push('/')}>
            回首頁
          </Button>
          <Button onClick={beginInvestigation}>開始調查</Button>
        </div>
      </section>
    </article>
  );
}
