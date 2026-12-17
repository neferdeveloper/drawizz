import type { ButtonHTMLAttributes, ReactNode } from 'react';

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
  return (
    <button
      type={type}
      className={`icon-btn icon-btn-${variant} ${active ? 'is-active' : ''} ${tone === 'danger' ? 'is-danger' : ''} ${className}`.trim()}
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={active || undefined}
      data-tip={shortcut ? `${label} · ${shortcut}` : label}
      data-shortcut={shortcut}
      {...rest}
    >
      {children}
      <span className="visually-hidden">{label}</span>
    </button>
  );
}
