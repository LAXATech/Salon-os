/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        ink: "#181625",
        paper: "#F7F7FB",
        clay: "#5242C4",
        muted: "#6E6A82",
      },
    },
  },
  plugins: [],
};
