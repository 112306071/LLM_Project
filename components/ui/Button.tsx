import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost';

const VARIANT_CLASS: Record<Variant, string> = {
  primary:
    'bg-amber-600 text-stone-950 hover:bg-amber-500 disabled:bg-stone-700 disabled:text-stone-400',
  secondary:
    'border border-stone-600 text-stone-100 hover:border-amber-500 hover:text-amber-300 disabled:opacity-50',
  ghost: 'text-stone-400 hover:text-stone-100 disabled:opacity-50',
};

export function Button({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type={type}
      className={`rounded-md px-4 py-2 font-medium transition-colors disabled:cursor-not-allowed ${VARIANT_CLASS[variant]} ${className}`}
      {...props}
    />
  );
}
