import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Badge, Card, EmptyState, StatCard, ThemeProvider } from '../components/ui';
import { Icon } from '../components/Icon';

describe('design system primitives', () => {
  it('renders a badge with the requested tone', () => {
    render(<Badge tone="success" dot>Active</Badge>);
    expect(screen.getByText('Active')).toHaveClass('badge', 'success');
  });

  it('renders a stat card with its label and value', () => {
    render(<StatCard label="Revenue" value="PKR 1.2M" icon="trendUp" />);
    expect(screen.getByText('Revenue')).toBeInTheDocument();
    expect(screen.getByText('PKR 1.2M')).toBeInTheDocument();
  });

  it('renders card and empty state content', () => {
    render(<Card title="Top clients"><EmptyState title="No data" /></Card>);
    expect(screen.getByText('Top clients')).toBeInTheDocument();
    expect(screen.getByText('No data')).toBeInTheDocument();
  });

  it('renders an icon by name', () => {
    render(<Icon name="dashboard" data-testid="icon" />);
    expect(screen.getByTestId('icon')).toHaveAttribute('viewBox', '0 0 24 24');
  });

  it('applies the selected theme to the document', () => {
    render(<ThemeProvider><span>themed</span></ThemeProvider>);
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
