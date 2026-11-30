import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { Checkbox } from "./Checkbox"
import { RadioGroup } from "./Radio"
import { Switch } from "./Switch"

describe("card controls", () => {
  it("renders the card option for the three controls", () => {
    render(
      <div>
        <Checkbox
          variant="card"
          checked={false}
          onChange={() => undefined}
          label="Мои интенты"
          detail="Только мои намерения"
        />
        <Switch
          variant="card"
          checked
          onChange={() => undefined}
          label="Автообновление"
          detail="Обновлять раннер само"
        />
        <RadioGroup
          variant="card"
          label="Период"
          value="week"
          onChange={() => undefined}
          options={[{ value: "week", label: "Неделя", detail: "За последние 7 дней" }]}
        />
      </div>,
    )

    const cards = document.querySelectorAll(".p-control--card")
    expect(cards).toHaveLength(3)
    expect(screen.getByRole("checkbox")).toHaveAccessibleName("Мои интенты")
    expect(screen.getByText("Только мои намерения")).toBeInTheDocument()
    expect(screen.getByRole("switch")).toHaveAccessibleName("Автообновление")
    expect(screen.getByText("Обновлять раннер само")).toBeInTheDocument()
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-checked", "false")
    const week = screen.getByRole("radio", { name: "Неделя" })
    expect(week).toBeInTheDocument()
    expect(screen.getByText("За последние 7 дней")).toBeInTheDocument()
    expect(week).toHaveAttribute("aria-checked", "true")
  })
})
