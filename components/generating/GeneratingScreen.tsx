'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  generateCase,
  GenerationStopped,
  MAX_ATTEMPTS,
  type GenProgress,
  type StopReason,
} from '@/lib/game/generateCase';
import { DIFFICULTY_LABEL } from '@/lib/game/labels';
import { useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';

const STEPS = [
  { key: 'outline', label: '構思案情大綱' },
  { key: 'suspects', label: '安排嫌疑人' },
  { key: 'clues', label: '佈置證物' },
  { key: 'verify', label: '檢查案件能不能破' },
] as const;

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

export function GeneratingScreen() {
  const router = useRouter();
  const difficulty = useGameStore((s) => s.difficulty) ?? 'easy';
  const { startCase, backToSelect } = useGameStore.getState();
  const [progress, setProgress] = useState<GenProgress | null>(null);
  const [stopped, setStopped] = useState<{ reason: StopReason; message: string } | null>(null);
  const [runKey, setRunKey] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    const startedAt = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);

    // 稍後才開始：開發模式的 StrictMode 會先掛載又立刻卸載一次，
    // 若直接送出請求，伺服器仍會跑完那次 outline，白白花掉 AI 額度
    const start = setTimeout(() => {
      generateCase({ difficulty, onProgress: setProgress, signal: controller.signal })
        .then(({ sealed, publicCase }) => startCase({ sealed, publicCase, source: 'ai' }))
        .catch((error: unknown) => {
          const stop =
            error instanceof GenerationStopped
              ? error
              : new GenerationStopped('error', '生成時發生錯誤，請再試一次');
          if (stop.reason !== 'cancelled') {
            setStopped({ reason: stop.reason, message: stop.message });
          }
        })
        .finally(() => clearInterval(timer));
    }, 50);

    return () => {
      clearTimeout(start);
      controller.abort();
      clearInterval(timer);
    };
  }, [difficulty, runKey, startCase]);

  function cancel() {
    controllerRef.current?.abort();
    backToSelect();
    router.push('/');
  }

  function retry() {
    setStopped(null);
    setProgress(null);
    setElapsed(0);
    setRunKey((k) => k + 1);
  }

  if (stopped) {
    const canRetry = stopped.reason !== 'quota';
    return (
      <div className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center gap-5 px-6 py-16 text-center">
        <h1 className="font-serif text-3xl font-bold">沒能生成案件</h1>
        <p role="alert" className="text-stone-300">
          {stopped.message}
        </p>
        <div className="flex gap-3">
          {canRetry && <Button onClick={retry}>再試一次</Button>}
          <Button variant={canRetry ? 'secondary' : 'primary'} onClick={cancel}>
            改選精選案件
          </Button>
        </div>
      </div>
    );
  }

  const currentIndex = progress ? STEPS.findIndex((s) => s.key === progress.step) : 0;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-8 px-6 py-16">
      <header className="text-center">
        <p className="text-sm text-amber-400">AI 隨機生成｜難度：{DIFFICULTY_LABEL[difficulty]}</p>
        <h1 className="mt-2 font-serif text-4xl font-black tracking-wide">正在撰寫命案…</h1>
        <p className="mt-2 text-sm text-stone-400">
          第 {progress?.attempt ?? 1} 次嘗試（最多 {MAX_ATTEMPTS} 次）・已經過{' '}
          {formatElapsed(elapsed)}
        </p>
      </header>

      <ol className="flex flex-col gap-3" aria-label="生成進度">
        {STEPS.map((step, i) => {
          const state = i < currentIndex ? 'done' : i === currentIndex ? 'active' : 'todo';
          const detail =
            step.key === 'suspects' && progress && state !== 'todo'
              ? `（${progress.suspectsDone} / ${progress.suspectsTotal}）`
              : '';
          return (
            <li
              key={step.key}
              aria-current={state === 'active' ? 'step' : undefined}
              className={`flex items-center gap-3 rounded-md border px-4 py-3 ${
                state === 'active'
                  ? 'border-amber-600 bg-amber-950/30'
                  : state === 'done'
                    ? 'border-stone-700 text-stone-400'
                    : 'border-stone-800 text-stone-500'
              }`}
            >
              <span aria-hidden className="w-5 text-center">
                {state === 'done' ? '✓' : state === 'active' ? '●' : '○'}
              </span>
              <span>
                {step.label}
                {detail}
              </span>
              {state === 'active' && !progress?.waitSec && (
                <span className="ml-auto animate-pulse text-xs text-amber-400">進行中</span>
              )}
            </li>
          );
        })}
      </ol>

      {progress?.waitSec ? (
        <p role="status" className="text-center text-amber-300">
          AI 休息中，請 {progress.waitSec} 秒後再試（會自動繼續）
        </p>
      ) : (
        <p className="text-center text-xs text-stone-500">
          AI 會先自己試著破案，確定案件推得出來、又不會太簡單才交給你。
        </p>
      )}

      <div className="text-center">
        <Button variant="ghost" onClick={cancel}>
          取消，回到選關卡
        </Button>
      </div>
    </div>
  );
}
