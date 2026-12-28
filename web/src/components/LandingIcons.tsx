import type { IconProps } from './Icons'
import { CheckIcon, ShieldIcon, SyncIcon, ZapIcon } from './Icons'
import type { ReactNode } from 'react'

function BaseIcon({
  size = 20,
  children,
  ...rest
}: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export function LockIcon(props: IconProps) {
  return (
    <BaseIcon {...props}>
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 018 0v3" />
    </BaseIcon>
  )
}

export { CheckIcon, ShieldIcon, SyncIcon, ZapIcon }
