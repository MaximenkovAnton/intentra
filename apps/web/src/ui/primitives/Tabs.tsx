import * as TabsPrimitive from "@radix-ui/react-tabs"
import type { ReactNode } from "react"

export type TabItem = {
  value: string
  label: string
  content: ReactNode
}

export type TabsProps = {
  label: string
  value: string
  onChange: (value: string) => void
  items: TabItem[]
}

export const Tabs = ({ label, value, onChange, items }: TabsProps) => (
  <TabsPrimitive.Root value={value} onValueChange={onChange} className="p-tabs">
    <TabsPrimitive.List aria-label={label} className="p-tabs__list">
      {items.map((item) => (
        <TabsPrimitive.Trigger key={item.value} value={item.value} className="p-tabs__tab">
          {item.label}
        </TabsPrimitive.Trigger>
      ))}
    </TabsPrimitive.List>
    {items.map((item) => (
      <TabsPrimitive.Content key={item.value} value={item.value} className="p-tabs__panel">
        {item.content}
      </TabsPrimitive.Content>
    ))}
  </TabsPrimitive.Root>
)
