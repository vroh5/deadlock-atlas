import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

type Variant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger'
type Size = 'xs' | 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
  icon?: ReactNode
}

const plainBase: Record<Size, string> = {
  xs: 'h-7 px-2.5 text-[11px] gap-1 rounded-lg',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-6 text-[15px] gap-2 rounded-xl',
  icon: 'h-10 w-10 rounded-xl',
  'icon-sm': 'h-8 w-8 rounded-lg'
}

const variantClass: Record<Variant, string> = {
  primary:
    'bg-primary text-primary-foreground font-semibold hover:bg-primary-strong active:scale-[0.98] focus-visible:ring-primary/60',
  secondary:
    'border border-foreground/10 bg-foreground/[0.045] text-foreground hover:bg-foreground/[0.09] hover:border-foreground/20 active:scale-[0.98] focus-visible:ring-primary/50',
  ghost:
    'text-muted-foreground hover:text-foreground hover:bg-foreground/[0.07] active:scale-[0.97] focus-visible:ring-primary/50',
  outline:
    'border border-primary/35 text-primary hover:bg-primary/10 active:scale-[0.98] focus-visible:ring-primary/50',
  danger:
    'border border-danger/25 bg-danger/10 text-danger hover:bg-danger/20 active:scale-[0.98] focus-visible:ring-primary/50'
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, icon, className, children, disabled, type = 'button', ...rest },
  ref
) {
  const isDisabled = disabled || loading
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      className={cn(
        'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap outline-none transition-[background-color,border-color,color,transform] duration-150 disabled:pointer-events-none disabled:opacity-55 focus-visible:ring-2',
        plainBase[size],
        variantClass[variant],
        className
      )}
      {...rest}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
})
