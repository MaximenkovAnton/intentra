import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu"

export type MenuItem = {
  id: string
  label: string
  onSelect: () => void
}

export type MenuProps = {
  label: string
  items: MenuItem[]
  className?: string
}

export const Menu = ({ label, items, className }: MenuProps) => (
  <DropdownMenuPrimitive.Root>
    <DropdownMenuPrimitive.Trigger className="p-button p-button--ghost p-button--sm p-menu__trigger">
      {label}
    </DropdownMenuPrimitive.Trigger>
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        className={["p-menu", className].filter(Boolean).join(" ")}
        sideOffset={4}
        align="end"
      >
        {items.map((item) => (
          <DropdownMenuPrimitive.Item
            key={item.id}
            className="p-menu__item"
            onSelect={item.onSelect}
          >
            {item.label}
          </DropdownMenuPrimitive.Item>
        ))}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  </DropdownMenuPrimitive.Root>
)
