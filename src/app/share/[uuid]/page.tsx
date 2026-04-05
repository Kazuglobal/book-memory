"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import BookViewer from "@/components/BookViewer";
import { SpinnerIcon, AlertCircleIcon } from "@/components/Icons";
import type { PageData, BookWithPages } from "@/types";

export default function SharePage() {
  const params = useParams();
  const uuid = params.uuid as string;
  const [book, setBook] = useState<BookWithPages | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchBook() {
      try {
        const res = await fetch(`/api/share/${uuid}`);
        const json = await res.json();
        if (!json.success) {
          setError(json.error || "絵本の取得に失敗しました");
        } else {
          setBook(json.data.book);
        }
      } catch {
        setError("通信エラーが発生しました");
      } finally {
        setLoading(false);
      }
    }
    fetchBook();
  }, [uuid]);

  if (loading) {
    return (
      <div className="flex flex-col items-center gap-4 py-16">
        <SpinnerIcon className="w-12 h-12 text-shu animate-spin-slow" />
        <p className="text-sumi-light text-lg">絵本を開いています...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-4 py-16">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-shu/10">
          <AlertCircleIcon className="w-8 h-8 text-shu" />
        </div>
        <p className="text-sumi text-xl font-bold">{error}</p>
        <a href="/" className="btn-secondary">
          トップページへ
        </a>
      </div>
    );
  }

  if (!book) return null;

  const pages: PageData[] = book.pages.map((p) => ({
    id: p.id,
    pageIndex: p.pageIndex,
    text: p.text,
    narration: p.narration,
    imagePath: p.imagePath,
    imageStatus: p.imageStatus as PageData["imageStatus"],
  }));

  return (
    <div className="py-4">
      <p className="text-center text-sumi-light text-sm mb-4">
        共有された絵本
      </p>
      <BookViewer
        title={book.title}
        pages={pages}
        showShareButton={false}
      />
    </div>
  );
}
