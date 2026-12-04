/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: ["./src/**/*.{js,jsx,ts,tsx}", "./public/index.html"],
  theme: {
    extend: {
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        chip: "2px",
      },
      fontFamily: {
        mono: ["VT323", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
        terminal: ["VT323", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontSize: {
        display: ["56px", { lineHeight: "0.95" }],
        title: ["34px", { lineHeight: "1" }],
        lead: ["24px", { lineHeight: "1.05" }],
        body: ["20px", { lineHeight: "1.1" }],
        micro: ["16px", { lineHeight: "1.1" }],
      },
      colors: {
        ph: "var(--ph)",
        "ph-dim": "var(--ph-dim)",
        "ph-faint": "var(--ph-faint)",
        "ph-ink": "var(--ph-ink)",
        glass: "var(--glass)",
        "glass-2": "var(--glass-2)",
        void: "#000000",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        chart: {
          1: "hsl(var(--chart-1))",
          2: "hsl(var(--chart-2))",
          3: "hsl(var(--chart-3))",
          4: "hsl(var(--chart-4))",
          5: "hsl(var(--chart-5))",
        },
      },
      boxShadow: {
        "glow-sm": "0 0 6px var(--ph-glow-soft)",
        glow: "0 0 10px var(--ph-glow), 0 0 28px var(--ph-glow-soft)",
        tube: "0 0 0 2px #050302, 0 0 60px 8px var(--ph-glow-soft), inset 0 0 120px rgba(0,0,0,0.85)",
      },
      transitionTimingFunction: {
        crt: "cubic-bezier(.2,.7,.1,1)",
      },
      keyframes: {
        blink: {
          "0%, 49%": { opacity: "1" },
          "50%, 100%": { opacity: "0" },
        },
        flicker: {
          "0%, 96%": { opacity: "1" },
          "97%": { opacity: "0.96" },
          "98%": { opacity: "1" },
          "99%": { opacity: "0.98" },
        },
        scan: {
          "0%": { transform: "translateY(-40%)" },
          "100%": { transform: "translateY(560%)" },
        },
        "power-on": {
          "0%": { opacity: "0", filter: "brightness(2.4) blur(6px)", transform: "scaleY(0.6)" },
          "60%": { opacity: "1", filter: "brightness(1.2) blur(1px)" },
          "100%": { opacity: "1", filter: "none", transform: "none" },
        },
        "row-in": {
          from: { opacity: "0", transform: "translateY(4px)" },
          to: { opacity: "1", transform: "none" },
        },
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
      },
      animation: {
        blink: "blink 1.06s steps(1) infinite",
        flicker: "flicker 5s steps(1) infinite",
        scan: "scan 9s linear infinite",
        "power-on": "power-on .52s cubic-bezier(.2,.7,.1,1) both",
        "row-in": "row-in .26s cubic-bezier(.2,.7,.1,1) both",
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
