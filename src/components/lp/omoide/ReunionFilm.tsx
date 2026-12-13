"use client";

import { useRef, useState } from "react";
import type { Locale } from "./copy";

const film = "/lp/film/omoidana.mp4";

export function ReunionFilm({ lang }: { lang: Locale }) {
  const ja = lang === "ja";
  const video = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);
  const [failed, setFailed] = useState(false);
  const title = ja ? "同じ教室から、違う人生へ。" : "One classroom, five lives.";

  function play() {
    const player = video.current;
    if (!player) return;
    setStarted(true);
    player.focus({ preventScroll: true });
    void player.play().catch(() => {
      // If inline playback is blocked, leave the native controls available.
      if (player.error) setFailed(true);
    });
  }

  return (
    <section className="reunion-film" id="film" aria-labelledby="film-title">
      <h2 id="film-title">{title}</h2>
      <div className="reunion-screen">
        <video
          ref={video}
          aria-label={title}
          width={1280}
          height={720}
          preload="none"
          poster="/lp/film/poster.webp"
          src={film}
          playsInline
          controls={started || failed}
          tabIndex={started ? 0 : -1}
          onError={() => setFailed(true)}
        >
          <track kind="captions" src="/lp/film/ja.vtt" srcLang="ja" label="日本語" />
          <track kind="subtitles" src="/lp/film/en.vtt" srcLang="en" label="English" default={!ja} />
        </video>
        {!started && !failed && (
          <button type="button" onClick={play} className="reunion-play">
            <span aria-hidden="true">▶</span>
            {ja ? "動画を再生" : "Play film"}
            <time dateTime="PT45S">0:45</time>
          </button>
        )}
      </div>
      {failed && (
        <p role="status">
          <a href={film}>{ja ? "動画を直接開く（MP4）" : "Open the video (MP4)"}</a>
        </p>
      )}
    </section>
  );
}
