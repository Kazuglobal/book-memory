"use client";

import { useState, useEffect, useCallback } from "react";
import { SpeakerIcon, StopIcon } from "@/components/Icons";

interface Props {
  text: string;
  autoPlay?: boolean;
}

export default function NarrationPlayer({ text, autoPlay = false }: Props) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isSupported, setIsSupported] = useState(true);
  const [rate, setRate] = useState(0.8);

  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) {
      setIsSupported(false);
    }
  }, []);

  const stop = useCallback(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
  }, []);

  const play = useCallback(() => {
    if (!window.speechSynthesis) return;
    stop();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ja-JP";
    utterance.rate = rate;
    utterance.pitch = 1.0;

    // Try to find a Japanese voice
    const voices = window.speechSynthesis.getVoices();
    const jaVoice = voices.find((v) => v.lang.startsWith("ja"));
    if (jaVoice) utterance.voice = jaVoice;

    utterance.onend = () => setIsPlaying(false);
    utterance.onerror = () => setIsPlaying(false);

    setIsPlaying(true);
    window.speechSynthesis.speak(utterance);
  }, [text, rate, stop]);

  // Stop on unmount or text change
  useEffect(() => {
    return () => stop();
  }, [text, stop]);

  // Auto play
  useEffect(() => {
    if (autoPlay && isSupported && text) {
      // Delay to allow page transition
      const timer = setTimeout(play, 500);
      return () => clearTimeout(timer);
    }
  }, [autoPlay, isSupported, text, play]);

  if (!isSupported) {
    // Fallback: show text prominently
    return (
      <div className="bg-rokusho/5 border border-rokusho/20 rounded-2xl px-5 py-4">
        <p className="text-lg leading-relaxed text-sumi narration-active">
          {text}
        </p>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={isPlaying ? stop : play}
        className="btn-secondary text-base"
      >
        {isPlaying ? (
          <>
            <StopIcon className="w-5 h-5" />
            とめる
          </>
        ) : (
          <>
            <SpeakerIcon className="w-5 h-5" />
            読み上げる
          </>
        )}
      </button>

      <div className="flex items-center gap-2 text-sm text-sumi-light">
        <span>速さ</span>
        <input
          type="range"
          min="0.5"
          max="1.2"
          step="0.1"
          value={rate}
          onChange={(e) => setRate(parseFloat(e.target.value))}
          className="w-28 accent-rokusho"
        />
      </div>
    </div>
  );
}
