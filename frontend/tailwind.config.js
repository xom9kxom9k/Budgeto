/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Display",
          "SF Pro Text",
          "Inter",
          "Segoe UI",
          "system-ui",
          "sans-serif",
        ],
      },
      colors: {
        accent: {
          50: "#eef6ff",
          100: "#d9ebff",
          300: "#7ab8ff",
          400: "#409cff",
          500: "#0a84ff",
          600: "#0071e3",
          700: "#005bb8",
        },
        positive: "#2fb85a",
        negative: "#f0454b",
        caution: "#f5a524",
      },
      borderRadius: {
        "4xl": "1.75rem",
      },
      transitionTimingFunction: {
        spring: "cubic-bezier(0.32, 0.72, 0, 1)",
      },
      keyframes: {
        "page-in": {
          from: { opacity: "0.5" },
          to: { opacity: "1" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "translateY(10px) scale(0.97)" },
          to: { opacity: "1", transform: "none" },
        },
      },
      animation: {
        "page-in": "page-in 0.24s cubic-bezier(0.32, 0.72, 0, 1)",
        "fade-in": "fade-in 0.18s ease-out",
        "scale-in": "scale-in 0.28s cubic-bezier(0.32, 0.72, 0, 1)",
      },
    },
  },
  plugins: [],
};
