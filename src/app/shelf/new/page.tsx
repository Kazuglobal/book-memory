import ShelfCreateForm from "@/components/ShelfCreateForm";

export default function NewShelfPage() {
  return (
    <div className="flex flex-col gap-8 py-4">
      <section className="space-y-3">
        <p className="text-sm font-bold text-lavender-dark">共有本棚</p>
        <h1 className="text-3xl font-bold text-charcoal">みんなで見る本棚をつくる</h1>
        <p className="text-base text-charcoal-light max-w-2xl">
          幹事用の本棚を作ると、参加 URL と閲覧 URL を発行できます。参加者は絵本を作るだけで自動的に本棚へ追加されます。
        </p>
      </section>

      <ShelfCreateForm />
    </div>
  );
}
