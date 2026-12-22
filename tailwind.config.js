/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        ink: "#171717",
        paper: "#FAFAFA",
        clay: "#B84A2C",
        teal: "#0F766E",
        cobalt: "#2563EB",
        amber: "#C97A16",
        plum: "#7E47A3",
        sage: "#2D7D53",
        muted: "#737373",
      },
    },
  },
  plugins: [],
};
