import { screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it, vi } from "vitest"
import { i18n } from "../i18n"
import { alphaContextProject, betaContextProject, registrationToken } from "../test/fixtures"
import { installApiMock, jsonResponse } from "../test/apiMock"
import { renderWithProviders } from "../test/render"
import { ConnectRunnerDialog } from "./ConnectRunnerDialog"

const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")
const token = "reg-token-123-ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-abcdefghijklmnopqrstuvwxyz"
const serverUrl = `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/api/runners/ws`
const command = `intentra daemon register --server ${serverUrl} --token ${token} --name my-runner`
const privacy =
  "Имя машины, проект, heartbeat, статус задачи и сводка изменённых файлов. Код, логи и ключи остаются на раннере."

afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(navigator, "clipboard", clipboard ?? { value: undefined })
})

const projects = [
  { ...alphaContextProject, role: "owner" as const },
  { ...betaContextProject, role: "editor" as const },
]

const renderDialog = (onOpenChange = vi.fn()) => {
  renderWithProviders(
    <ConnectRunnerDialog open onOpenChange={onOpenChange} projects={projects} />,
  )
  return onOpenChange
}

describe("ConnectRunnerDialog", () => {
  it("shows the token, the real command, the expiry and the privacy line", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "POST /api/projects/alpha/runners/registration-token": () =>
        jsonResponse({ ...registrationToken, token }),
    })
    const user = userEvent.setup()
    const onOpenChange = renderDialog()

    const dialog = await screen.findByRole("dialog", { name: "Подключить раннер" })
    expect(within(dialog).getByText(privacy)).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: /Проект/ })).toBeInTheDocument()

    await user.click(within(dialog).getByRole("button", { name: "Создать токен регистрации" }))

    expect(await within(dialog).findByText(token)).toBeInTheDocument()
    expect(within(dialog).getByText(command)).toBeInTheDocument()
    expect(within(dialog).getByText(/Действует до/)).toBeInTheDocument()
    expect(within(dialog).getByText(privacy)).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Скопировать" })).toBeInTheDocument()
    expect(within(dialog).getByRole("button", { name: "Скопировать команду" })).toBeInTheDocument()

    await user.click(within(dialog).getByRole("button", { name: "Готово" }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("copies the token and the command", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "POST /api/projects/alpha/runners/registration-token": () =>
        jsonResponse({ ...registrationToken, token }),
    })
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined)
    renderDialog()

    const dialog = await screen.findByRole("dialog", { name: "Подключить раннер" })
    await user.click(within(dialog).getByRole("button", { name: "Создать токен регистрации" }))
    await within(dialog).findByText(token)

    await user.click(within(dialog).getByRole("button", { name: "Скопировать" }))
    expect(writeText).toHaveBeenCalledWith(token)
    await user.click(within(dialog).getByRole("button", { name: "Скопировать команду" }))
    expect(writeText).toHaveBeenCalledWith(command)
  })

  it("returns to the create action when another project is selected", async () => {
    await i18n.changeLanguage("ru")
    installApiMock({
      "POST /api/projects/alpha/runners/registration-token": () =>
        jsonResponse({ ...registrationToken, token }),
    })
    const user = userEvent.setup()
    renderDialog()

    const dialog = await screen.findByRole("dialog", { name: "Подключить раннер" })
    await user.click(within(dialog).getByRole("button", { name: "Создать токен регистрации" }))
    await within(dialog).findByText(token)

    await user.click(within(dialog).getByRole("button", { name: /Проект/ }))
    await user.click(await screen.findByRole("option", { name: "Beta" }))

    await waitFor(() => {
      expect(within(dialog).queryByText(token)).not.toBeInTheDocument()
    })
    expect(within(dialog).getByRole("button", { name: "Создать токен регистрации" })).toBeInTheDocument()
  })
})
