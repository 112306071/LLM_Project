'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { CaseSummary, PublicCase } from '@/lib/case/types';
import { ApiError, isAbortError, postJson } from '@/lib/game/api';
import { DIFFICULTY_LABEL } from '@/lib/game/labels';
import { useGameStore } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; cases: CaseSummary[] };

export function SelectScreen() {
  const router = useRouter();
  const difficulty = useGameStore((s) => s.difficulty) ?? 'easy';
  const { goHome, startCase, startGenerating } = useGameStore.getState();
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [loadingCaseId, setLoadingCaseId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    postJson<{ cases: CaseSummary[] }>('/api/case/list', { difficulty }, controller.signal)
      .then(({ cases }) => setList({ status: 'ready', cases }))
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        const message = error instanceof ApiError ? error.message : '讀取案件清單失敗';
        setList({ status: 'error', message });
      });
    return () => controller.abort();
  }, [difficulty, reloadKey]);

  async function openCase(caseId: string) {
    setLoadingCaseId(caseId);
    setLoadError(null);
    try {
      const { sealed, publicCase } = await postJson<{ sealed: string; publicCase: PublicCase }>(
        '/api/case/load',
        { caseId },
      );
      startCase({ sealed, publicCase, source: 'curated' });
      router.push('/play');
    } catch (error) {
      setLoadError(error instanceof ApiError ? error.message : '載入案件失敗，請再試一次');
      setLoadingCaseId(null);
    }
  }

  function generate() {
    startGenerating();
    router.push('/play');
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-6 py-12">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-amber-400">難度：{DIFFICULTY_LABEL[difficulty]}</p>
          <h1 className="text-3xl font-bold">選擇案件</h1>
        </div>
        <Button variant="secondary" onClick={goHome}>
          ← 改選難度
        </Button>
      </header>

      {loadError && (
        <p role="alert" className="rounded-md border border-red-800 bg-red-950/40 p-3 text-red-200">
          {loadError}
        </p>
      )}

      <section aria-label="精選案件" className="grid gap-4 sm:grid-cols-2">
        {list.status === 'loading' &&
          [0, 1, 2, 3].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-lg bg-stone-800/60" />
          ))}
        {list.status === 'error' && (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-red-800 p-5 sm:col-span-2">
            <p className="text-red-200">{list.message}</p>
            <Button
              variant="secondary"
              onClick={() => {
                setList({ status: 'loading' });
                setReloadKey((k) => k + 1);
              }}
            >
              重新讀取
            </Button>
          </div>
        )}
        {list.status === 'ready' &&
          list.cases.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={loadingCaseId !== null}
              onClick={() => openCase(c.id)}
              className="flex flex-col gap-2 rounded-lg border border-stone-700 bg-stone-900/60 p-5 text-left transition-colors hover:border-amber-500 disabled:opacity-60"
            >
              <span className="text-xs text-stone-500">精選案件</span>
              <span className="text-xl font-semibold">{c.title}</span>
              <span className="text-sm text-stone-300">{c.setting}</span>
              <span className="mt-auto text-sm text-stone-400">
                死者：{c.victimName}
                {loadingCaseId === c.id && <span className="ml-2 text-amber-400">載入中…</span>}
              </span>
            </button>
          ))}

        <button
          type="button"
          disabled={loadingCaseId !== null}
          onClick={generate}
          className="flex flex-col gap-2 rounded-lg border border-dashed border-amber-700 bg-amber-950/20 p-5 text-left transition-colors hover:border-amber-400 disabled:opacity-60 sm:col-span-2"
        >
          <span className="text-xl font-semibold text-amber-300">AI 隨機生成</span>
          <span className="text-sm text-stone-300">
            由 AI 寫一宗全新的命案，主題隨機（舊時代與現代都有可能），約需 3～10 分鐘。
          </span>
          <span className="text-xs text-stone-500">
            AI 每天的免費額度有限，用完時請改選上面的精選案件。
          </span>
        </button>
      </section>
    </div>
  );
}
