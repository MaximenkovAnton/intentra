import type { SVGProps } from "react"

export type LogoProps = SVGProps<SVGSVGElement>

export const Logo = (props: LogoProps) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.2}
    width="1em"
    height="1em"
    aria-hidden="true"
    {...props}
  >
    <circle cx="12" cy="12" r="9.2" strokeOpacity={0.35} />
    <circle cx="12" cy="12" r="5.2" strokeWidth={1.5} />
    <circle cx="12" cy="12" r="1.9" fill="currentColor" stroke="none" />
  </svg>
)
