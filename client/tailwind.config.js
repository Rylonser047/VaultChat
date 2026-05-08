/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#0a0a0a',
        surface: '#111111',
        panel: '#161616',
        border: '#1e1e1e',
        muted: '#2a2a2a',
        ghost: '#3a3a3a',
        vault: {
          DEFAULT: '#00ff88',
          dim: '#00cc6a',
          glow: 'rgba(0,255,136,0.15)',
        },
        danger: {
          DEFAULT: '#ff3333',
          dim: '#cc0000',
          glow: 'rgba(255,51,51,0.15)',
        },
        text: {
          primary: '#f0f0f0',
          secondary: '#888888',
          muted: '#555555',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Consolas', 'monospace'],
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-out',
        'slide-up': 'slideUp 0.3s ease-out',
        'pulse-vault': 'pulseVault 2s ease-in-out infinite',
        'lock-spin': 'lockSpin 0.4s ease-out',
      },
      keyframes: {
        fadeIn: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        pulseVault: {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(0,255,136,0)' },
          '50%': { boxShadow: '0 0 16px 4px rgba(0,255,136,0.2)' },
        },
        lockSpin: {
          from: { transform: 'rotate(-20deg) scale(0.8)', opacity: '0' },
          to: { transform: 'rotate(0deg) scale(1)', opacity: '1' },
        },
      },
      boxShadow: {
        vault: '0 0 20px rgba(0,255,136,0.2)',
        danger: '0 0 20px rgba(255,51,51,0.2)',
        panel: '0 4px 24px rgba(0,0,0,0.6)',
      },
    },
  },
  plugins: [],
};
