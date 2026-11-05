import type { Config } from "tailwindcss";

/*
 * Palette note: every token maps into the LP ("Storybook Shelf") warm-paper
 * system so app screens and the landing page read as one product.
 * Legacy names (candy / mint / lavender / sky ...) are kept as aliases so
 * existing utility classes pick up the warm equivalents automatically.
 */
const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        paper: { DEFAULT: "#faf7f2", deep: "#f5efe3", card: "#fdfaf3" },
        // ink-3 / accent-strong mirror --app-ink-3 / --app-accent-strong
        // (globals.css); design-token-contrast.test.ts keeps them in step.
        ink: { DEFAULT: "#1f1b16", 2: "#4a4239", 3: "#6f6557" },
        accent: {
          DEFAULT: "#c0704f",
          strong: "#ad5d3c",
          deep: "#a2552f",
          soft: "#f4e4da",
        },
        leaf: { DEFAULT: "#5f9a78", soft: "#e9f1ea" },
        gold: { DEFAULT: "#c8a25f", soft: "#f4ead4" },
        line: "rgba(31, 27, 22, 0.10)",
        // --- legacy aliases (warm remap) ---
        candy: { DEFAULT: "#c0704f", light: "#d8a08a", dark: "#a2552f" },
        sunshine: { DEFAULT: "#c8a25f", light: "#e0c391", dark: "#a8823f" },
        mint: { DEFAULT: "#5f9a78", light: "#93bda6", dark: "#47795c" },
        lavender: { DEFAULT: "#b08968", light: "#d0b39a", dark: "#7f5c41" },
        sky: { DEFAULT: "#7b958f", light: "#a9c0ba", dark: "#5d7a74" },
        coral: { DEFAULT: "#c0704f", light: "#d8a08a", dark: "#a2552f" },
        cloud: "#f5efe3",
        snow: "#faf7f2",
        charcoal: { DEFAULT: "#1f1b16", light: "#6f6557" },
      },
      boxShadow: {
        book: "0 1px 2px rgba(31, 27, 22, 0.04), 0 4px 16px rgba(31, 27, 22, 0.05)",
        "book-hover": "0 10px 40px rgba(31, 27, 22, 0.10), 0 2px 6px rgba(31, 27, 22, 0.05)",
      },
      fontFamily: {
        sans: [
          "var(--font-zen-kaku-gothic)",
          "Hiragino Sans",
          "Hiragino Kaku Gothic ProN",
          "Meiryo",
          "sans-serif",
        ],
        serif: [
          "var(--font-zen-old-mincho)",
          "Hiragino Mincho ProN",
          "YuMincho",
          "serif",
        ],
      },
      keyframes: {
        "bounce-gentle": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-6px)" },
        },
        float: {
          "0%, 100%": { transform: "translateY(0) rotate(0deg)" },
          "33%": { transform: "translateY(-8px) rotate(1deg)" },
          "66%": { transform: "translateY(-4px) rotate(-1deg)" },
        },
        wiggle: {
          "0%, 100%": { transform: "rotate(0deg)" },
          "25%": { transform: "rotate(-3deg)" },
          "75%": { transform: "rotate(3deg)" },
        },
        "spin-slow": {
          from: { transform: "rotate(0deg)" },
          to: { transform: "rotate(360deg)" },
        },
        "fade-up": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "bounce-gentle": "bounce-gentle 2s ease-in-out infinite",
        float: "float 3s ease-in-out infinite",
        wiggle: "wiggle 0.4s ease-in-out",
        "spin-slow": "spin-slow 2s linear infinite",
        "fade-up": "fade-up 480ms cubic-bezier(0.22, 1, 0.36, 1) both",
      },
    },
  },
  plugins: [],
};
export default config;
