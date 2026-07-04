import ShelfCreateForm from "@/components/ShelfCreateForm";

export default function NewShelfPage() {
  return (
    <div className="flex flex-col gap-8 py-4">
      <section className="relative border-l-[3px] border-ink pl-[18px] space-y-2">
        <span aria-hidden className="absolute -left-[3px] top-0 h-8 w-[3px] bg-accent" />
        <p className="text-xs font-bold text-ink-3">共有本棚</p>
        <h1 className="app-display text-[2.05rem] leading-[1.32] text-ink [text-wrap:balance]">
          みんなの絵本が集まる、本棚をつくる
        </h1>
        <p className="text-base text-ink-2 max-w-2xl leading-loose">
          本棚は無料で作れます。参加URLを配ると、答えた人の絵本が自動でここに並びます。
        </p>
      </section>

      <ShelfCreateForm />
    </div>
  );
}
