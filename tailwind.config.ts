import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Palette sombre "studio"
        ink: "#0b0e14",
        panel: "#141925",
        line: "#222a3a",
        tiktok: "#25f4ee",
        insta: "#e1306c",
      },
    },
  },
  plugins: [],
};

export default config;
