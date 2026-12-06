import { APP_SUBTITLE, APP_TITLE } from '@/lib/constants';

export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-24 text-center">
      <h1 className="text-5xl font-bold tracking-widest">《{APP_TITLE}》</h1>
      <p className="text-lg text-stone-400">{APP_SUBTITLE}</p>
    </main>
  );
}
