/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Brand colors from the design
        'brand-purple': '#8B5CF6',
        'brand-green': '#10B981', 
        'brand-orange': '#F59E0B',
        'brand-blue': '#00B4D8',
        'brand-blue-dark': '#0284c7',
        
        // Background colors
        'bg-page': '#F8FAFC',
        'bg-card': '#FFFFFF',
        'bg-light': '#F1F5F9',
        'sidebar-bg': '#1E293B',
        'sidebar-hover': '#334155',
        
        // Text colors
        'text-main': '#1E293B',
        'text-muted': '#64748B',
        'text-light': '#94A3B8',
        
        // Border colors
        'border-light': '#E2E8F0',
        'border-medium': '#CBD5E1',
        
        // Status colors
        'success': '#10B981',
        'success-bg': 'rgba(16, 185, 129, 0.1)',
        'warning': '#F59E0B',
        'warning-bg': 'rgba(245, 158, 11, 0.1)',
        'danger': '#EF4444',
        'danger-bg': 'rgba(239, 68, 68, 0.1)',
        'info': '#3B82F6',
        'info-bg': 'rgba(59, 130, 246, 0.1)',
        
        // Dark mode
        'bg-dark-page': '#020617',
        'bg-dark-card': '#0f172a',
        'text-dark-main': '#f8fafc',
        'text-dark-muted': '#94a3b8',
        'border-dark': '#1e293b',
      },
      boxShadow: {
        'sm': '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        'md': '0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)',
        'lg': '0 10px 15px -3px rgb(0 0 0 / 0.1)',
      },
      borderRadius: {
        'md': '8px',
        'lg': '16px',
      },
      fontFamily: {
        'inter': ['Inter', 'sans-serif'],
        'mono': ['JetBrains Mono', 'monospace'],
      },
      fontSize: {
        'xs': ['0.75rem', { lineHeight: '1rem' }],
        'sm': ['0.875rem', { lineHeight: '1.25rem' }],
        'base': ['1rem', { lineHeight: '1.5rem' }],
        'lg': ['1.125rem', { lineHeight: '1.75rem' }],
        'xl': ['1.25rem', { lineHeight: '1.75rem' }],
        '2xl': ['1.5rem', { lineHeight: '2rem' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
        '4xl': ['2.25rem', { lineHeight: '2.5rem' }],
        '5xl': ['3rem', { lineHeight: '1' }],
        '6xl': ['3.75rem', { lineHeight: '1' }],
      },
      fontWeight: {
        'light': '300',
        'normal': '400',
        'medium': '500',
        'semibold': '600',
        'bold': '700',
        'extrabold': '800',
      }
    },
  },
  plugins: [],
}
