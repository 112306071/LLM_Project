import type { CaseReview, PublicSuspect } from '@/lib/case/types';

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className={ok ? 'text-emerald-300' : 'text-stone-500'}>
      {ok ? '✓' : '✗'} {label}
    </li>
  );
}

/** 推理回顧（SPEC 8-8）：關鍵矛盾的進度、漏掉的證物、誤導線索的真相、建議的破案順序。 */
export function ReviewSection({
  review,
  suspects,
}: {
  review: CaseReview;
  suspects: PublicSuspect[];
}) {
  const name = (id: string) => suspects.find((s) => s.id === id)?.name ?? id;

  return (
    <section aria-labelledby="review" className="flex flex-col gap-5">
      <h2 id="review" className="text-2xl font-semibold">
        推理回顧
      </h2>

      <div className="flex flex-col gap-3">
        <h3 className="font-semibold text-stone-300">關鍵矛盾</h3>
        {review.contradictions.map((c) => (
          <div key={c.id} className="rounded-md border border-stone-700 p-4">
            <p className="text-stone-100">{c.description}</p>
            <p className="mt-1 text-xs text-stone-500">說謊的人：{name(c.liarId)}</p>
            <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <Check ok={c.clueFound} label="找到證物" />
              <Check ok={c.presentedToLiar} label={`拿去質問${name(c.liarId)}`} />
              <Check ok={c.lieBroken} label="戳破謊言" />
            </ul>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="font-semibold text-stone-300">漏掉的證物</h3>
        {review.missedClues.length === 0 ? (
          <p className="text-sm text-emerald-300">全部證物都找到了！</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {review.missedClues.map((c) => (
              <li key={c.id} className="rounded-md bg-stone-900/60 p-3">
                <span className="font-medium text-amber-300">{c.name}</span>
                <span className="text-stone-400">——{c.howToGet}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {review.redHerrings.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold text-stone-300">誤導線索的真相</h3>
          <ul className="flex flex-col gap-2 text-sm">
            {review.redHerrings.map((r) => (
              <li key={r.id} className="rounded-md bg-stone-900/60 p-3">
                <span className="font-medium text-amber-300">{r.name}</span>
                <span className="text-stone-300">：{r.explanation}</span>
                {r.questionsSpentOnTarget > 0 && (
                  <span className="mt-1 block text-xs text-stone-500">
                    你問了{name(r.targetId)} {r.questionsSpentOnTarget} 次
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <h3 className="font-semibold text-stone-300">建議的破案順序</h3>
        <ol className="list-decimal space-y-1 pl-6 text-sm text-stone-200">
          {review.idealPath.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}
