/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        // Light mode colors
        bg: {
          DEFAULT: '#F9FAFB',
          sidebar: '#FFFFFF',
          card: '#FFFFFF',
        },
        text: {
          DEFAULT: '#30343B',
          muted: '#747983',
        },
        border: '#E7E9ED',
        button: {
          primary: {
            start: '#34373D',
            end: '#60646C',
          },
          secondary: '#FFFFFF',
        },
        nav: {
          active: {
            bg: '#F3F4F6',
            text: '#30343B',
          },
        },
        
        // Dark mode colors
        dark: {
          bg: {
            DEFAULT: '#181A1E',
            sidebar: '#202329',
            card: '#262A30',
          },
          text: {
            DEFAULT: '#F2F3F5',
            muted: '#AEB4BD',
          },
          border: '#3B4048',
          button: {
            primary: {
              start: '#E2E3E6',
              end: '#AEB2BA',
            },
            secondary: '#2D3138',
          },
          nav: {
            active: {
              bg: '#2D3138',
              text: '#F2F3F5',
            },
          },
        },
      },
      backgroundImage: {
        'gradient-primary': 'linear-gradient(120deg, #34373D 0%, #60646C 100%)',
        'gradient-primary-dark': 'linear-gradient(120deg, #E2E3E6 0%, #AEB2BA 100%)',
        'gradient-primary-hover': 'linear-gradient(120deg, #292C32 0%, #4B5059 100%)',
        'gradient-primary-dark-hover': 'linear-gradient(120deg, #F1F2F4 0%, #C1C5CC 100%)',
      },
      boxShadow: {
        soft: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)',
        medium: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
      },
    },
  },
  plugins: [],
}
