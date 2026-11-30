import type { ImgHTMLAttributes } from "react"

export type LogoProps = Omit<
  ImgHTMLAttributes<HTMLImageElement>,
  "src" | "alt" | "width" | "height"
>

const classes = (...values: Array<string | undefined>): string =>
  values.filter(Boolean).join(" ")

const LIGHT_LOCKUP = "/brand/intentra-lockup-light.png"
const DARK_LOCKUP = "/brand/intentra-lockup-dark.png"
const LIGHT_MARK = "/brand/intentra-mark-light.png"
const DARK_MARK = "/brand/intentra-mark-dark.png"

/** Standalone emblem for compact or favicon-sized contexts. */
export const Logo = ({ className, ...props }: LogoProps) => (
  <span className={classes("p-brand-mark", className)}>
    <img
      className="p-brand-mark__image p-brand-mark__image--light"
      src={LIGHT_MARK}
      alt=""
      width={256}
      height={256}
      aria-hidden="true"
      {...props}
    />
    <img
      className="p-brand-mark__image p-brand-mark__image--dark"
      src={DARK_MARK}
      alt=""
      width={256}
      height={256}
      aria-hidden="true"
      {...props}
    />
  </span>
)

/**
 * Horizontal lockup cut from the brand source sheet: the light sheet asset on
 * light surfaces and the transparent dark-surface asset on the dark theme.
 * Both images are 428 × 108 so the shell does not shift when the theme flips.
 */
export const BrandLockup = ({ className, ...props }: LogoProps) => (
  <span className={classes("p-brand-lockup", className)}>
    <img
      className="p-brand-lockup__image p-brand-lockup__image--light"
      src={LIGHT_LOCKUP}
      alt=""
      width={428}
      height={108}
      aria-hidden="true"
      {...props}
    />
    <img
      className="p-brand-lockup__image p-brand-lockup__image--dark"
      src={DARK_LOCKUP}
      alt=""
      width={428}
      height={108}
      aria-hidden="true"
      {...props}
    />
  </span>
)
