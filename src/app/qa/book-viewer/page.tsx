import { notFound } from "next/navigation";
import BookViewer from "@/components/BookViewer";
import type { PageData } from "@/types";

const samplePages: PageData[] = [
  {
    id: "qa-page-1",
    pageIndex: 0,
    text: "同窓会の夜、久しぶりに集まったみんなの笑い声が、会場いっぱいに広がりました。",
    imagePath: "/lp/generated/reunion-party-wide.png",
    imageStatus: "completed",
  },
  {
    id: "qa-page-2",
    pageIndex: 1,
    text: "写真を見返すたびに、あの日の会話や懐かしい表情が、絵本のページからよみがえります。",
    imagePath: "/lp/reunion-party-crop.png",
    imageStatus: "completed",
  },
  {
    id: "qa-page-3",
    pageIndex: 2,
    text: "それぞれの近況が一冊にまとまり、離れていても同じ本棚でつながっている気持ちになれました。",
    imagePath: "/lp/generated/cover-turning-point-v6.png",
    imageStatus: "completed",
  },
];

export default function BookViewerQaPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <main className="min-h-screen bg-washi px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <BookViewer
          title="同期会 2026 の思い出"
          pages={samplePages}
          showShareButton={false}
        />
      </div>
    </main>
  );
}
