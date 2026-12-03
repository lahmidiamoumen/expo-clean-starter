import { createElement } from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Action } from '../../src/shared/ui/button';
import { ThemeProvider, UIText } from '../../src/shared/ui/theme';

it('provides a themed button with disabled and loading accessibility state', async () => {
  const run = jest.fn();
  const view = await render(
    createElement(ThemeProvider, null, createElement(Action, { label: 'Save', run, loading: true })),
  );

  const button = view.getByRole('button', { name: 'Save' });
  expect(button.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
  await fireEvent.press(button);
  expect(run).not.toHaveBeenCalled();
});

it('marks heading variants as headings without assigning heading semantics to body text', async () => {
  const view = await render(
    createElement(
      ThemeProvider,
      null,
      createElement(UIText, { variant: 'heading', children: 'Section title' }),
      createElement(UIText, { variant: 'body', children: 'Body copy' }),
    ),
  );

  expect(view.getByRole('header', { name: 'Section title' })).toBeTruthy();
  expect(view.getByText('Body copy').props.accessibilityRole).toBeUndefined();
});
