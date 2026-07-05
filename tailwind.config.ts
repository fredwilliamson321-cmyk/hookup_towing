import type { Config } from "tailwindcss";

// Brand tokens — Hook Up Towing Services
// Asphalt navy grounds the app; hazard amber is the single "go" signal;
// signal red is reserved for alerts/breakdowns only; cream is the paper-white
// surface; steel is quiet supporting text.
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        asphalt: "#0B1E2D",
        asphalt2: "#122A3D",
        amber: "#FFB627",
        signal: "#E63946",
        cream: "#F5F1E8",
        steel: "#5C6670",
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        body: ["var(--font-body)", "sans-serif"],
      },
      backgroundImage: {
        "hazard-stripe":
          "repeating-linear-gradient(135deg, #FFB627 0 18px, #0B1E2D 18px 36px)",
      },
    },
  },
  plugins: [],
};
export default config;
