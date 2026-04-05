import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        candy: { DEFAULT: "#FF6B9D", light: "#FF8FB5", dark: "#E55A8A" },
        sunshine: { DEFAULT: "#FFD93D", light: "#FFE570", dark: "#F0C830" },
        mint: { DEFAULT: "#6BCB77", light: "#8DD98D", dark: "#56B266" },
        lavender: { DEFAULT: "#B983FF", light: "#D0A8FF", dark: "#A06EE6" },
        sky: { DEFAULT: "#4FC3F7", light: "#81D4FA", dark: "#39AED9" },
        coral: { DEFAULT: "#FF8A65", light: "#FFAB91", dark: "#E57653" },
        cloud: "#FFF5F5",
        snow: "#FAFAFE",
        charcoal: { DEFAULT: "#4A4A5A", light: "#7A7A8A" },
      },
      boxShadow: {
        book: "0 4px 24px rgba(255, 107, 157, 0.12)",
        "book-hover": "0 8px 32px rgba(255, 107, 157, 0.22)",
      },
      fontFamily: {
        sans: ["var(--font-noto-sans-jp)", "Hiragino Kaku Gothic ProN", "Meiryo", "sans-serif"],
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
        "rainbow-bg": {
          "0%": { backgroundPosition: "0% 50%" },
          "50%": { backgroundPosition: "100% 50%" },
          "100%": { backgroundPosition: "0% 50%" },
        },
      },
      animation: {
        "bounce-gentle": "bounce-gentle 2s ease-in-out infinite",
        float: "float 3s ease-in-out infinite",
        wiggle: "wiggle 0.4s ease-in-out",
        "spin-slow": "spin-slow 2s linear infinite",
        "rainbow-bg": "rainbow-bg 3s ease infinite",
      },
    },
  },
  plugins: [],
};
export default config;
