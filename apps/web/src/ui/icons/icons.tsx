import type { ReactElement, ReactNode, SVGProps } from "react"

export type IconProps = SVGProps<SVGSVGElement>

type IconBaseProps = IconProps & { children: ReactNode }

const IconBase = ({ children, ...props }: IconBaseProps) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    width="1em"
    height="1em"
    aria-hidden="true"
    {...props}
  >
    {children}
  </svg>
)

export const MenuIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </IconBase>
)

export const SearchIcon = (props: IconProps) => (
  <IconBase {...props}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </IconBase>
)

export const BellIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M6.5 9a5.5 5.5 0 0 1 11 0c0 4 1.5 5.5 1.5 5.5H5S6.5 13 6.5 9Z" />
    <path d="M10 18a2 2 0 0 0 4 0" />
  </IconBase>
)

export const PlusIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M12 5v14M5 12h14" />
  </IconBase>
)

export const ChevronDownIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="m6 9 6 6 6-6" />
  </IconBase>
)

export const ChevronLeftIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="m14 6-6 6 6 6" />
  </IconBase>
)

export const ChevronRightIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="m9 6 6 6-6 6" />
  </IconBase>
)

export const CopyIcon = (props: IconProps) => (
  <IconBase {...props}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </IconBase>
)

export const ArrowRightIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M4 12h15" />
    <path d="m13 6 6 6-6 6" />
  </IconBase>
)

export const XIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="m6 6 12 12M18 6 6 18" />
  </IconBase>
)

export const CheckIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="m5 12 4.5 4.5L19 7" />
  </IconBase>
)

export const AlertIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M12 4 3.5 19h17L12 4Z" />
    <path d="M12 9.5v4.5" />
    <path d="M12 17h.01" />
  </IconBase>
)

export const InfoIcon = (props: IconProps) => (
  <IconBase {...props}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5" />
    <path d="M12 7.8h.01" />
  </IconBase>
)

export const MemoryIcon = (props: IconProps) => (
  <IconBase {...props}>
    <ellipse cx="12" cy="6.5" rx="7.5" ry="3" />
    <path d="M4.5 6.5v11c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-11" />
    <path d="M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" />
  </IconBase>
)

export const ProjectIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2.5h8A1.5 1.5 0 0 1 20.5 10v8a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V7.5Z" />
  </IconBase>
)

export const RunnerIcon = (props: IconProps) => (
  <IconBase {...props}>
    <rect x="3.5" y="4.5" width="17" height="6" rx="1.5" />
    <rect x="3.5" y="13.5" width="17" height="6" rx="1.5" />
    <path d="M7 7.5h.01M7 16.5h.01" />
  </IconBase>
)

export const SettingsIcon = (props: IconProps) => (
  <IconBase {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3.5v2M12 18.5v2M20.5 12h-2M5.5 12h-2M18 6l-1.4 1.4M7.4 16.6 6 18M18 18l-1.4-1.4M7.4 7.4 6 6" />
  </IconBase>
)

export const TodayIcon = (props: IconProps) => (
  <IconBase {...props}>
    <rect x="3.5" y="5" width="17" height="15" rx="2" />
    <path d="M3.5 9.5h17M8 3v4M16 3v4" />
  </IconBase>
)

export const IntentIcon = (props: IconProps) => (
  <IconBase {...props}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1.2" />
  </IconBase>
)

export const NotificationIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M4 13.5V6.5A1.5 1.5 0 0 1 5.5 5h13A1.5 1.5 0 0 1 20 6.5v7" />
    <path d="M4 13.5h4l1.5 2.5h5l1.5-2.5h4v4a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-4Z" />
  </IconBase>
)

export const CommandIcon = (props: IconProps) => (
  <IconBase {...props}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
    <path d="m7 9 3 3-3 3M12.5 15H17" />
  </IconBase>
)

export const SunIcon = (props: IconProps) => (
  <IconBase {...props}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M21.5 12h-2M4.5 12h-2M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4M18.7 18.7l-1.4-1.4M6.7 6.7 5.3 5.3" />
  </IconBase>
)

export const MoonIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" />
  </IconBase>
)

export const MonitorIcon = (props: IconProps) => (
  <IconBase {...props}>
    <rect x="3" y="4.5" width="18" height="12" rx="2" />
    <path d="M8 20h8M12 16.5V20" />
  </IconBase>
)

export const SparkIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M12 3.5c.6 4.2 2.3 6.4 6.5 7-4.2.6-5.9 2.8-6.5 7-.6-4.2-2.3-6.4-6.5-7 4.2-.6 5.9-2.8 6.5-7Z" />
  </IconBase>
)

export const PlayIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M8 5.5 19 12 8 18.5v-13Z" />
  </IconBase>
)

export const PauseIcon = (props: IconProps) => (
  <IconBase {...props}>
    <path d="M9 5.5v13M15 5.5v13" />
  </IconBase>
)

export type IconComponent = (props: IconProps) => ReactElement

export const icons: readonly IconComponent[] = [
  MenuIcon,
  SearchIcon,
  BellIcon,
  PlusIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  ArrowRightIcon,
  XIcon,
  CheckIcon,
  AlertIcon,
  InfoIcon,
  MemoryIcon,
  ProjectIcon,
  RunnerIcon,
  SettingsIcon,
  TodayIcon,
  IntentIcon,
  NotificationIcon,
  CommandIcon,
  SunIcon,
  MoonIcon,
  MonitorIcon,
  SparkIcon,
  PlayIcon,
  PauseIcon,
]
