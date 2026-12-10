'use client';

import { useState } from 'react';
import type { PublicClue, PublicSpot, PublicSuspect, SpotArea } from '@/lib/case/types';
import type { Investigation } from '@/lib/game/store';
import { Button } from '@/components/ui/Button';
import { ScenePlaceholder } from '@/components/briefing/ScenePlaceholder';
import { PresentMenu } from './PresentMenu';

interface Props {
  setting: string;
  /** 現場圖（data URL 或精選案件的圖片路徑）；還沒畫好時是 undefined */
  image?: string;
  spots: PublicSpot[];
  spotAreas: Record<string, SpotArea>;
  investigations: Record<string, Investigation>;
  /** 已取得的證物（調查卡顯示找到的證物用） */
  clues: PublicClue[];
  suspects: PublicSuspect[];
  /** 調查一個地點；已調查過的不會再呼叫 */
  onInvestigate: (spotId: string) => Promise<boolean>;
  onPresent: (suspectId: string, clueId: string) => void;
}

/**
 * 調查現場（SPEC 8-5）：現場圖上發亮的點＋圖下方「附近」按鈕列，點下去跳出調查卡。
 * 調查不扣提問次數；描述與證物由後端回傳。
 */
export function ScenePanel(props: Props) {
  const { setting, image, spots, spotAreas, investigations } = props;
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const done = spots.filter((s) => investigations[s.id]).length;
  const onImage = image ? spots.filter((s) => spotAreas[s.id]) : [];
  const nearby = spots.filter((s) => !onImage.includes(s));
  const openSpot = spots.find((s) => s.id === openId);

  async function inspect(spotId: string) {
    if (loadingId) return;
    setError(null);
    if (investigations[spotId]) {
      setOpenId(spotId);
      return;
    }
    setLoadingId(spotId);
    const ok = await props.onInvestigate(spotId);
    setLoadingId(null);
    if (ok) setOpenId(spotId);
    else setError('調查時連線出了問題，請再點一次。');
  }

  return (
    <section
      aria-labelledby="scene-title"
      className="flex min-h-0 flex-1 flex-col gap-3 lg:overflow-y-auto"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2 rounded-md border border-stone-700 bg-stone-900/60 px-4 py-3">
        <div>
          <h2 id="scene-title" className="font-serif text-xl font-bold tracking-wide">
            調查現場
          </h2>
          <p className="text-sm text-stone-400">
            點畫面中發亮的地方調查，看看能找到什麼。調查不會扣提問次數。
          </p>
        </div>
        <p className="text-sm text-stone-300">
          已調查{' '}
          <span className={done === spots.length ? 'text-emerald-300' : 'text-amber-300'}>
            {done} / {spots.length}
          </span>{' '}
          處
        </p>
      </header>

      {image ? (
        <div className="relative w-full overflow-hidden rounded-lg border border-stone-800 shadow-2xl shadow-black/60">
          {/* data URL 或精選案件的靜態圖，不需要 next/image 的最佳化 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            alt={`案發現場：${setting}`}
            className="block h-auto w-full animate-fade-in"
          />
          {onImage.map((spot) => (
            <HotSpot
              key={spot.id}
              spot={spot}
              area={spotAreas[spot.id]}
              done={Boolean(investigations[spot.id])}
              loading={loadingId === spot.id}
              onClick={() => void inspect(spot.id)}
            />
          ))}
        </div>
      ) : (
        <ScenePlaceholder setting={setting} />
      )}

      {error && (
        <p role="alert" className="rounded-md bg-red-950/50 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}

      {nearby.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="px-1 text-sm font-semibold text-stone-400">
            {onImage.length > 0 ? '附近還可以查看' : '可以調查的地方'}
          </h3>
          <ul className="flex flex-wrap gap-2">
            {nearby.map((spot) => {
              const spotDone = Boolean(investigations[spot.id]);
              return (
                <li key={spot.id}>
                  <button
                    type="button"
                    disabled={loadingId !== null && loadingId !== spot.id}
                    onClick={() => void inspect(spot.id)}
                    className={`rounded-full border px-3 py-1.5 text-sm transition-colors disabled:opacity-50 ${
                      spotDone
                        ? 'border-stone-700 text-stone-400 hover:border-stone-500'
                        : 'border-amber-600/80 bg-amber-950/30 text-amber-100 hover:border-amber-400'
                    }`}
                  >
                    {spotDone ? '✓ ' : '🔍 '}
                    {spot.name}
                    {loadingId === spot.id && '…'}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {openSpot && investigations[openSpot.id] && (
        <InvestigationCard
          name={openSpot.name}
          investigation={investigations[openSpot.id]}
          clue={props.clues.find((c) => c.id === investigations[openSpot.id].clueId)}
          suspects={props.suspects}
          onPresent={props.onPresent}
          onClose={() => setOpenId(null)}
        />
      )}
    </section>
  );
}

function HotSpot({
  spot,
  area,
  done,
  loading,
  onClick,
}: {
  spot: PublicSpot;
  area: SpotArea;
  done: boolean;
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${done ? '已調查：' : '調查'}${spot.name}`}
      style={{ left: `${area.x}%`, top: `${area.y}%`, width: `${area.w}%`, height: `${area.h}%` }}
      className="group absolute rounded-md outline-none hover:bg-amber-200/10 hover:ring-1 hover:ring-amber-300/60 focus-visible:bg-amber-200/10 focus-visible:ring-2 focus-visible:ring-amber-300"
    >
      <span
        aria-hidden
        className={`absolute top-1/2 left-1/2 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-xs font-bold ${
          done
            ? 'border-stone-400/80 bg-stone-950/70 text-stone-300'
            : 'animate-glow border-amber-300 bg-amber-300/25 text-amber-100'
        } ${loading ? 'animate-pulse' : ''}`}
      >
        {done ? '✓' : ''}
      </span>
      <span
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 mt-5 -translate-x-1/2 rounded bg-stone-950/90 px-2 py-0.5 text-xs whitespace-nowrap text-stone-100 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        {spot.name}
      </span>
    </button>
  );
}

function InvestigationCard({
  name,
  investigation,
  clue,
  suspects,
  onPresent,
  onClose,
}: {
  name: string;
  investigation: Investigation;
  clue?: PublicClue;
  suspects: PublicSuspect[];
  onPresent: (suspectId: string, clueId: string) => void;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="investigation-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-lg border border-stone-700 bg-stone-900 p-5 shadow-2xl shadow-black"
      >
        <h2 id="investigation-title" className="font-serif text-xl font-bold tracking-wide">
          {name}
        </h2>
        <p className="leading-7 text-stone-200">{investigation.description}</p>

        {clue ? (
          <div className="flex flex-col gap-3">
            <p
              aria-hidden
              className="animate-stamp self-start rounded border-2 border-double border-red-600 px-3 py-1 font-serif text-lg font-bold tracking-widest text-red-500"
            >
              發現證物！
            </p>
            <div className="rounded-md border border-amber-600 bg-amber-950/30 p-3">
              <p className="font-medium text-amber-300">
                <span className="sr-only">發現證物：</span>
                {clue.name}
              </p>
              <p className="mt-1 text-sm leading-6 text-stone-300">{clue.description}</p>
              <p className="mt-2 text-xs text-stone-500">已放進右邊的證物清單</p>
            </div>
            <PresentMenu
              suspects={suspects}
              clueName={clue.name}
              onPick={(suspectId) => {
                onClose();
                onPresent(suspectId, clue.id);
              }}
            />
          </div>
        ) : (
          <p className="text-sm text-stone-500">這裡沒有找到可以當證物的東西。</p>
        )}

        <div className="flex justify-end">
          <Button autoFocus variant="secondary" onClick={onClose}>
            繼續調查
          </Button>
        </div>
      </div>
    </div>
  );
}
