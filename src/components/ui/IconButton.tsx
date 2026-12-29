import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { shortcutLabel } from '../../utils/platform';

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  shortcut?: string;
  active?: boolean;
  tone?: 'default' | 'danger';
  variant?: 'ghost' | 'solid';
  children: ReactNode;
}

export function IconButton({
  label,
  shortcut,
  active = false,
  tone = 'default',
  variant = 'ghost',
  children,
  className = '',
  type = 'button',
  ...rest
}: IconButtonProps) {
  const keys = shortcut ? shortcutLabel(shortcut) : undefined;
  return (
    <button
      type={type}
      className={`icon-btn icon-btn-${variant} ${active ? 'is-active' : ''} ${tone === 'danger' ? 'is-danger' : ''} ${className}`.trim()}
      aria-label={keys ? `${label} (${keys})` : label}
      aria-pressed={active || undefined}
      data-tip={keys ? `${label} · ${keys}` : label}
      data-shortcut={keys}
      {...rest}
    >
      {children}
      <span className="visually-hidden">{label}</span>
    </button>
  );
}
