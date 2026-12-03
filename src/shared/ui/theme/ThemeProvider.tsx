import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

const palettes = {
  light: {
    canvas: '#f4f3ed',
    surface: '#ffffff',
    surfaceElevated: '#f1f3ef',
    text: '#182f2b',
    textSecondary: '#354d45',
    border: '#c9d0c6',
    primary: '#1e4b3d',
    onPrimary: '#ffffff',
    danger: '#8a2924',
    warning: '#765a00',
    info: '#005fcc',
  },
  dark: {
    canvas: '#111714',
    surface: '#1c2520',
    surfaceElevated: '#26312a',
    text: '#f1f5ef',
    textSecondary: '#c2cec5',
    border: '#536158',
    primary: '#a5d6bd',
    onPrimary: '#10251b',
    danger: '#ffb4a9',
    warning: '#f3cd6a',
    info: '#a9c7ff',
  },
} as const;

const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
const typography = {
  body: 16,
  bodyLineHeight: 24,
  caption: 12,
  heading: 20,
  label: 14,
  subheading: 18,
  title: 24,
  titleLineHeight: 32,
} as const;

type Theme = {
  readonly colorScheme: 'light' | 'dark';
  readonly colors: (typeof palettes)[keyof typeof palettes];
  readonly spacing: typeof spacing;
  readonly typography: typeof typography;
};

const fallbackTheme: Theme = { colorScheme: 'light', colors: palettes.light, spacing, typography };
const ThemeContext = createContext<Theme>(fallbackTheme);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const colorScheme = systemScheme === 'dark' ? 'dark' : 'light';

  const theme = useMemo<Theme>(
    () => ({ colorScheme, colors: palettes[colorScheme], spacing, typography }),
    [colorScheme],
  );

  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
