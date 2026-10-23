import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import type { GenerationPhase } from "@/lib/generationStatus";
import "./memory-flow.css";

const MEMORIES = ["walk", "shops", "rain", "chime", "letter", "festival"] as const;
type Memory = (typeof MEMORIES)[number];

/** Decorative memories; the surrounding stage announces actual generation progress. */
export default function MemoryFlowScene({ phase }: { phase: GenerationPhase }) {
  const t = useTranslations("generation.memoryFlow");
  const isTerminal = phase === "done" || phase === "failed";

  return (
    <div className="memory-flow" aria-hidden="true" data-testid="memory-flow-scene">
      {isTerminal ? (
        <div className="memory-flow__still" data-testid="memory-flow-still">
          <MemoryIllustration scene="book" />
          <p className="memory-flow__words">{t(phase)}</p>
        </div>
      ) : (
        // Stable keys and animation styles keep the loop running across status polls.
        MEMORIES.map((memory, index) => (
          <div
            className="memory-flow__moment"
            key={memory}
            data-memory={memory}
            style={{ "--memory-delay": `${index * 8 - 1}s` } as CSSProperties}
          >
            <MemoryIllustration scene={memory} />
            <p className="memory-flow__words">{t(memory)}</p>
          </div>
        ))
      )}
    </div>
  );
}

function MemoryIllustration({ scene }: { scene: Memory | "book" }) {
  return (
    <svg className="memory-flow__drawing" viewBox="0 0 200 160" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <ellipse className="memory-flow__wash" cx="100" cy="82" rx="78" ry="61" stroke="none" />
      {scene === "walk" && (
        <>
          <circle className="memory-flow__gold" cx="139" cy="43" r="14" stroke="none" />
          <path d="M90 72C97 88 68 107 55 139M105 72C125 96 122 114 150 139M28 98l29-6M145 100l30 7" />
          <path className="memory-flow__leaf" d="M42 81c-25-5-16-27-5-29-5-24 27-25 28-6 19 5 17 29-4 33" />
          <path d="M51 59v47m0-29-9-8m9 18 9-10" />
          <rect className="memory-flow__clay" x="91" y="96" width="29" height="32" rx="5" transform="rotate(-9 105 112)" />
          <path d="M97 96v-5c0-9 14-11 15-2v5m-21 12 28-4m-15 2 1 5" />
          <path d="m151 78 2-9m6 12 5-7m-91 50-3-5" />
        </>
      )}
      {scene === "shops" && (
        <>
          <circle className="memory-flow__gold" cx="148" cy="40" r="17" stroke="none" />
          <path className="memory-flow__paper" d="M38 65h108v66H38z" />
          <path className="memory-flow__clay" d="M34 62h116l9 21H26z" />
          <path d="m53 62-5 21m26-21-2 21m25-21 2 21m22-21 5 21M26 83c0 11 22 11 22 0 0 11 24 11 24 0 0 11 27 11 27 0 0 11 27 11 27 0 0 11 33 11 33 0" />
          <path d="M50 100h32v31H50zm45-1h37v23H95zm18 0v23M29 135h130" />
          <path className="memory-flow__leaf" d="M151 123c-17-9-9-23-2-16 6-17 18-8 9 4 16-4 17 9-7 12Z" />
          <path d="m145 124 3 13h12l3-13z" />
        </>
      )}
      {scene === "rain" && (
        <>
          <rect className="memory-flow__blue" x="55" y="30" width="91" height="93" rx="2" />
          <path d="M100 31v91M56 77h89M49 124h104v7H49z" />
          <path className="memory-flow__paper" d="M47 27h21c1 24-4 44-18 56l13 37H47zm107 0h-20c-1 24 4 44 18 56l-13 37h15z" />
          <path d="m80 44-3 7m43-6-3 7m-7 34-3 7m24 9-3 7m-45-7-3 7" />
          <path className="memory-flow__clay" d="M74 112h18v12H74z" />
          <path d="M92 113c9-3 9 9 0 7m-11-16c-4-5 5-7 1-12" />
        </>
      )}
      {scene === "chime" && (
        <>
          <path d="M30 29h143M100 29v25" />
          <path className="memory-flow__blue" d="M100 54c-21 0-29 21-27 38 15 7 39 7 54 0 2-17-6-38-27-38Z" />
          <path d="M74 92c15-6 37-6 52 0M100 91v17" />
          <path className="memory-flow__paper" d="m100 107 18 4-10 37-17-5z" />
          <path d="m104 117-4 17M139 69c14 1 18-5 21-10m-22 23c16 4 26-3 31-10" />
          <path className="memory-flow__leaf" d="M43 30c-14 10-16 23-9 31 10-8 13-20 9-31Zm0 0c3 14 13 20 24 16-3-12-13-18-24-16Z" />
          <path className="memory-flow__clay" d="M87 76c0-9 9-9 9-3 7-5 13 2 7 8-6 4-11 1-16-5Z" stroke="none" />
        </>
      )}
      {scene === "letter" && (
        <>
          <path d="M113 98v40m10-40v40M96 139h43" />
          <path className="memory-flow__clay" d="M91 98V60c0-25 51-25 51 0v38Z" />
          <path d="M103 63h27v5h-27zM109 85h15m-8-7v14" />
          <path className="memory-flow__paper" d="m39 87 40-15 15 34-40 16z" />
          <path d="m39 87 29 10 11-25m-25 50 8-27m32 11-24-10" />
          <path className="memory-flow__leaf" d="M157 130c-20-10-20-24-8-20 0-15 18-14 14-1 17-4 20 12-6 21Z" />
          <path d="M158 119v19" />
        </>
      )}
      {scene === "festival" && (
        <>
          <path d="M24 34c45 23 104 23 152 0M53 46v13m47-4v18m46-27v13" />
          <rect className="memory-flow__clay" x="39" y="61" width="28" height="37" rx="12" />
          <rect className="memory-flow__gold" x="84" y="75" width="32" height="41" rx="13" />
          <rect className="memory-flow__clay" x="132" y="61" width="28" height="37" rx="12" />
          <path d="M45 61h16m-16 37h16m-22-24h28m-28 11h28M91 75h18m-18 41h18M84 89h32m-32 12h32M138 61h16m-16 37h16m-22-24h28m-28 11h28M53 99v8m47 10v9m46-27v8" />
          <path d="m39 130 2-4m119 1 2 4m-92 6 3-2" />
        </>
      )}
      {scene === "book" && (
        <>
          <path className="memory-flow__paper" d="M100 58c-20-11-43-13-65-6v73c24-7 45-4 65 7 20-11 41-14 65-7V52c-22-7-45-5-65 6Z" />
          <path d="M100 58v74M46 67c14-3 28-1 41 5M46 80c14-3 28-1 41 5M46 93c14-3 28-1 41 5M113 106c12-5 25-6 39-4" />
          <path className="memory-flow__leaf" d="M131 91c-21-6-22-23-8-19-1-15 18-16 16-1 17-3 18 14-8 20Z" />
          <path d="M132 79v20" />
        </>
      )}
    </svg>
  );
}
