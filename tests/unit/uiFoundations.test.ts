import { createElement } from 'react';
import type { ReactElement } from 'react';
import { Text, View } from 'react-native';
import { render, type RenderResult } from '@testing-library/react-native';
import { Screen } from '../../src/shared/ui/screen';
import { ThemeProvider } from '../../src/shared/ui/theme';

jest.mock('react-native-safe-area-context', () => {
  return {
    SafeAreaProvider: ({ children }: { children: ReactElement }) => children,
    SafeAreaView: ({ children }: { children: ReactElement }) => children,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

function renderWithTheme(element: ReactElement): Promise<RenderResult> {
  return render(createElement(ThemeProvider, null, element));
}

it('gives a list inside a static screen one non-scrolling content container', async () => {
  const screen = await renderWithTheme(
    createElement(Screen, { mode: 'static', children: createElement(View, { testID: 'list' }) }),
  );

  expect(screen.getByTestId('list')).toBeTruthy();
  expect(JSON.stringify(screen.toJSON())).not.toContain('RCTScrollView');
});

it('uses its single ScrollView only in scroll mode', async () => {
  const screen = await renderWithTheme(
    createElement(Screen, { mode: 'scroll', children: createElement(Text, null, 'Scrollable content') }),
  );

  expect(JSON.stringify(screen.toJSON())).toContain('RCTScrollView');
});
