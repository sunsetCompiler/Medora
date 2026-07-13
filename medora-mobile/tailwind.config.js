/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        // Matches the Medora web app's neutral/premium palette.
        canvas: "#F5F5F3",
        ink: "#171717",
        surface: "#FFFFFF",
      },
      borderRadius: {
        card: "20px",
        panel: "28px",
        hero: "32px",
      },
    },
  },
  plugins: [],
};
