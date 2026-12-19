import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Banner } from "./Banner"
import { Toast, ToastStack } from "./Toast"

const primitivesCss = readFileSync(resolve(process.cwd(), "src/styles/primitives.css"), "utf8")
const tokensCss = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8")
const toastSource = readFileSync(resolve(process.cwd(), "src/ui/primitives/Toast.tsx"), "utf8")

const ruleFor = (css: string, selector: string): string => {
  const start = css.indexOf(selector)
  if (start === -1) {
    return ""
  }
  return css.slice(start, css.indexOf("}", start))
}

const expectTouchTarget = (selector: string) => {
  expect(tokensCss).toContain("--touch-target: 44px")
  const rule = ruleFor(primitivesCss, selector)
  expect(rule).toContain("var(--touch-target)")
}

afterEach(() => {
  vi.useRealTimers()
})

describe("announces by severity and persists action toasts", () => {
  it.each(["success", "info"] as const)("auto-dismisses %s toasts after 4000 ms", (severity) => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(
      <Toast
        severity={severity}
        message="Сохранено"
        onDismiss={onDismiss}
        dismissLabel="Закрыть"
      />,
    )
    expect(screen.getByRole("status")).toHaveTextContent("Сохранено")
    expect(toastSource).toContain("4000")
    act(() => {
      vi.advanceTimersByTime(3999)
    })
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onDismiss).not.toHaveBeenCalled()
    expect(screen.getByRole("status")).toHaveAttribute("data-state", "closed")
    act(() => {
      vi.advanceTimersByTime(120)
    })
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it.each(["warning", "danger"] as const)("persists %s toasts", (severity) => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(
      <Toast
        severity={severity}
        message="Не отправлено"
        onDismiss={onDismiss}
        dismissLabel="Закрыть"
      />,
    )
    expect(screen.getByRole("alert")).toHaveTextContent("Не отправлено")
    act(() => {
      vi.advanceTimersByTime(10000)
    })
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it("persists an action toast", () => {
    vi.useFakeTimers()
    const onDismiss = vi.fn()
    render(
      <Toast
        severity="success"
        message="Доступна новая версия"
        action={{ label: "Обновить", onClick: () => {} }}
        onDismiss={onDismiss}
        dismissLabel="Закрыть"
      />,
    )
    expect(screen.getByRole("status")).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(10000)
    })
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it("runs the action of an action toast", async () => {
    const user = userEvent.setup()
    const onAction = vi.fn()
    render(
      <Toast
        severity="success"
        message="Доступна новая версия"
        action={{ label: "Обновить", onClick: onAction }}
        dismissLabel="Закрыть"
      />,
    )
    await user.click(screen.getByRole("button", { name: "Обновить" }))
    expect(onAction).toHaveBeenCalledTimes(1)
  })

  it("stacks at most three toasts", () => {
    const onDismiss = vi.fn()
    render(
      <ToastStack
        toasts={[
          { severity: "success", message: "Первое" },
          { severity: "info", message: "Второе" },
          { severity: "warning", message: "Третье" },
          { severity: "danger", message: "Четвёртое" },
        ]}
        onDismiss={onDismiss}
      />,
    )
    expect(screen.getAllByRole("status")).toHaveLength(2)
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(document.querySelectorAll(".p-toast")).toHaveLength(3)
    expect(screen.getByText("Первое")).toBeInTheDocument()
    expect(screen.queryByText("Четвёртое")).toBeNull()
  })

  it("closes a toast with a 44px labelled control", async () => {
    const user = userEvent.setup()
    const onDismiss = vi.fn()
    render(
      <Toast
        severity="info"
        message="Скопировано"
        onDismiss={onDismiss}
        dismissLabel="Закрыть уведомление"
      />,
    )
    const close = screen.getByRole("button", { name: "Закрыть уведомление" })
    expect(close).toHaveClass("p-toast__close")
    expectTouchTarget(".p-toast__close")
    await user.click(close)
    expect(screen.getByRole("status")).toHaveAttribute("data-state", "closed")
    await waitFor(() => {
      expect(onDismiss).toHaveBeenCalledTimes(1)
    })
  })

  it.each(["info", "warning", "danger", "success"] as const)(
    "renders a %s banner as status",
    (severity) => {
      const { unmount } = render(<Banner severity={severity}>Память в упрощённом режиме</Banner>)
      expect(screen.getByRole("status")).toHaveTextContent("Память в упрощённом режиме")
      unmount()
    },
  )

  it("renders an in-context action error as an alert", () => {
    render(<Banner severity="actionError">Не удалось сохранить</Banner>)
    const banner = screen.getByRole("alert")
    expect(banner).toHaveTextContent("Не удалось сохранить")
    expect(banner).toHaveClass("p-banner--actionError")
  })

  it("dismisses a banner with a 44px labelled control", async () => {
    const user = userEvent.setup()
    const onDismiss = vi.fn()
    render(
      <Banner severity="warning" onDismiss={onDismiss} dismissLabel="Закрыть баннер">
        Нет связи
      </Banner>,
    )
    const close = screen.getByRole("button", { name: "Закрыть баннер" })
    expect(close).toHaveClass("p-banner__dismiss")
    expectTouchTarget(".p-banner__dismiss")
    await user.click(close)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
