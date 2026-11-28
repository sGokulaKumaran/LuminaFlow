import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LuminaLogo } from '../components/LuminaLogo';

describe('LuminaLogo', () => {
  it('renders an SVG with data-testid="lumina-logo" and idle state by default', () => {
    render(<LuminaLogo />);
    const svg = screen.getByTestId('lumina-logo');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg).toHaveAttribute('data-state', 'idle');
  });

  it.each(['idle', 'thinking', 'streaming'] as const)(
    'reflects kinetic state %s via data-state attribute',
    (state) => {
      render(<LuminaLogo state={state} size={64} />);
      const svg = screen.getByTestId('lumina-logo');
      expect(svg).toHaveAttribute('data-state', state);
      expect(svg).toHaveAttribute('width', '64');
      expect(svg).toHaveAttribute('height', '64');
    },
  );

  it('normalizes unknown runtime state values to idle', () => {
    render(<LuminaLogo state="unexpected-state" />);
    expect(screen.getByTestId('lumina-logo')).toHaveAttribute(
      'data-state',
      'idle',
    );
  });

  it('supports toggling the matte charcoal squircle backdrop', () => {
    const { container, rerender } = render(<LuminaLogo showSquircle />);
    expect(container.querySelectorAll('rect')).toHaveLength(1);

    rerender(<LuminaLogo showSquircle={false} />);
    expect(container.querySelectorAll('rect')).toHaveLength(0);
  });
});
