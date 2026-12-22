export type ChartColorToken = 'accent' | 'success' | 'warning' | 'danger' | 'text' | 'textMuted'

export interface ChartTheme {
  bg: string
  surface: string
  surfaceRaised: string
  border: string
  text: string
  textMuted: string
  accent: string
  success: string
  warning: string
  danger: string
  grid: string
  fontFamily: string
}

const FALLBACK_THEME: Readonly<Omit<ChartTheme, 'grid'>> = {
  bg: '#000000',
  surface: '#0b0b0f',
  surfaceRaised: '#16161c',
  border: '#2a2a33',
  text: '#f5f5f7',
  textMuted: '#a9a9b4',
  accent: '#7aa2ff',
  success: '#5ddc8b',
  warning: '#ffc857',
  danger: '#ff6b6b',
  fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
}

function readCssVar(style: CSSStyleDeclaration | null, name: string, fallback: string): string {
  if (!style) return fallback
  const value = style.getPropertyValue(name).trim()
  return value || fallback
}

export function useChartTheme() {
  const style =
    typeof window !== 'undefined' && typeof document !== 'undefined'
      ? window.getComputedStyle(document.documentElement)
      : null

  const theme: ChartTheme = {
    bg: readCssVar(style, '--app-bg', FALLBACK_THEME.bg),
    surface: readCssVar(style, '--app-surface', FALLBACK_THEME.surface),
    surfaceRaised: readCssVar(style, '--app-surface-raised', FALLBACK_THEME.surfaceRaised),
    border: readCssVar(style, '--app-border', FALLBACK_THEME.border),
    text: readCssVar(style, '--app-text', FALLBACK_THEME.text),
    textMuted: readCssVar(style, '--app-text-muted', FALLBACK_THEME.textMuted),
    accent: readCssVar(style, '--app-accent', FALLBACK_THEME.accent),
    success: readCssVar(style, '--app-success', FALLBACK_THEME.success),
    warning: readCssVar(style, '--app-warning', FALLBACK_THEME.warning),
    danger: readCssVar(style, '--app-danger', FALLBACK_THEME.danger),
    grid: 'rgba(255, 255, 255, 0.08)',
    fontFamily: FALLBACK_THEME.fontFamily,
  }

  function resolveColor(token: ChartColorToken = 'accent'): string {
    return theme[token]
  }

  return {
    theme,
    resolveColor,
  }
}
