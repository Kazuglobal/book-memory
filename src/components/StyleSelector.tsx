"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ILLUSTRATION_STYLES } from "@/lib/constants";
import { WatercolorPreview, StorybookPreview, ShowaRetroPreview } from "@/components/Icons";
import type { IllustrationStyle } from "@/types";

interface Props {
  interviewId: string;
}

const STYLE_PREVIEWS: Record<IllustrationStyle, { preview: React.ReactNode; gradient: string; border: string }> = {
  watercolor: {
    preview: <WatercolorPreview />,
    gradient: "from-sky/20 to-sky/5",
    border: "border-sky",
  },
  storybook: {
    preview: <StorybookPreview />,
    gradient: "from-sunshine/20 to-sunshine/5",
    border: "border-sunshine",
  },
  showa_retro: {
    preview: <ShowaRetroPreview />,
    gradient: "from-coral/20 to-coral/5",
    border: "border-coral",
  },
};

export default function StyleSelector({ interviewId }: Props) {
  const router = useRouter();
  const [selected, setSelected] = useState<IllustrationStyle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGenerate = async () => {
    if (!selected) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/books", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interviewId, illustrationStyle: selected }),
      });

      const json = await res.json();
      if (!json.success) {
        setError(json.error || "生成開始に失敗しました");
        setLoading(false);
        return;
      }

      router.push(`/generate/${json.data.bookId}`);
    } catch {
      setError("通信エラーが発生しました");
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {(Object.entries(ILLUSTRATION_STYLES) as [IllustrationStyle, typeof ILLUSTRATION_STYLES[IllustrationStyle]][]).map(
          ([key, style]) => {
            const preview = STYLE_PREVIEWS[key];
            const isSelected = selected === key;
            return (
              <button
                key={key}
                onClick={() => setSelected(key)}
                className={`flex flex-col items-center gap-3 p-6 rounded-3xl border-3 transition-all
                  bg-gradient-to-b ${preview.gradient}
                  ${isSelected
                    ? `${preview.border} shadow-book-hover scale-105`
                    : "border-transparent hover:border-lavender-light hover:shadow-book-hover hover:animate-wiggle"
                  }`}
              >
                <div className="w-16 h-16 flex items-center justify-center bg-white rounded-2xl shadow-sm">
                  {preview.preview}
                </div>
                <span className="text-xl font-bold text-charcoal">{style.label}</span>
                <span className="text-base text-charcoal-light text-center">
                  {style.description}
                </span>
              </button>
            );
          }
        )}
      </div>

      {error && (
        <div className="bg-candy/10 text-candy-dark px-4 py-3 rounded-2xl text-base border border-candy/20">
          {error}
        </div>
      )}

      <button
        onClick={handleGenerate}
        disabled={!selected || loading}
        className="btn-primary text-xl self-center disabled:opacity-50"
      >
        {loading ? "絵本を作っています..." : "この絵柄で絵本を作る"}
      </button>
    </div>
  );
}
