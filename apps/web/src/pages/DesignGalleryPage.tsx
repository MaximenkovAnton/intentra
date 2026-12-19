import { useState } from "react"
import type { ReactNode } from "react"
import { Avatar } from "../ui/primitives/Avatar"
import { Badge } from "../ui/primitives/Badge"
import { Banner } from "../ui/primitives/Banner"
import { Button } from "../ui/primitives/Button"
import { Card } from "../ui/primitives/Card"
import { Checkbox } from "../ui/primitives/Checkbox"
import { DataTable } from "../ui/primitives/DataTable"
import { Dialog } from "../ui/primitives/Dialog"
import { EmptyState } from "../ui/primitives/EmptyState"
import { Breadcrumbs } from "../ui/primitives/Breadcrumbs"
import { CodeChip } from "../ui/primitives/CodeChip"
import { Input, Textarea } from "../ui/primitives/Field"
import { IntentRow } from "../components/intent/IntentRow"
import { Listbox } from "../ui/primitives/Listbox"
import { ProgressDots } from "../ui/primitives/ProgressDots"
import { ListRow } from "../ui/primitives/ListRow"
import { Menu } from "../ui/primitives/Menu"
import { Popover } from "../ui/primitives/Popover"
import { ProgressBar } from "../ui/primitives/ProgressBar"
import { RadioGroup } from "../ui/primitives/Radio"
import { Sheet } from "../ui/primitives/Sheet"
import { Skeleton } from "../ui/primitives/Skeleton"
import { StageRail } from "../ui/primitives/StageRail"
import type { StageRailItem } from "../ui/primitives/StageRail"
import { StatusDot } from "../ui/primitives/StatusDot"
import { Switch } from "../ui/primitives/Switch"
import { Tabs } from "../ui/primitives/Tabs"
import { ToastStack } from "../ui/primitives/Toast"
import { Tooltip } from "../ui/primitives/Tooltip"
import { WeekPulse } from "../ui/primitives/WeekPulse"
import { BackRow } from "../ui/primitives/BackRow"
import { Combobox } from "../ui/primitives/Combobox"
import { InlineEdit } from "../ui/primitives/InlineEdit"
import { Panel } from "../ui/primitives/Panel"
import { PriorityChip } from "../ui/primitives/PriorityChip"
import { PriorityIcon } from "../ui/primitives/PriorityIcon"
import type { PriorityLevel } from "../ui/primitives/PriorityIcon"
import { PriorityMenu } from "../ui/primitives/PriorityMenu"
import type { PriorityOption } from "../ui/primitives/PriorityMenu"
import { ProjectChip } from "../ui/primitives/ProjectChip"
import { ProjectFilter } from "../ui/primitives/ProjectFilter"
import { Segmented } from "../ui/primitives/Segmented"
import { StickyAction } from "../ui/primitives/StickyAction"
import { WorkspaceSwitcher } from "../ui/primitives/WorkspaceSwitcher"

type GalleryState = "default" | "hover" | "active" | "focus" | "disabled" | "loading"

const StateRow = ({ state, children }: { state: GalleryState; children: ReactNode }) => (
  <div data-state={state} className="design-gallery__state">
    <span className="design-gallery__state-label">{state}</span>
    <div className="design-gallery__state-body">{children}</div>
  </div>
)

const DesignSection = ({
  name,
  title,
  children,
}: {
  name: string
  title: string
  children: ReactNode
}) => (
  <section data-design-section={name} className="design-gallery__section">
    <h2 className="design-gallery__section-title">{title}</h2>
    <div className="design-gallery__section-body">{children}</div>
  </section>
)

const ThemePair = ({ children }: { children: ReactNode }) => (
  <>
    <div data-theme="light" className="design-gallery__theme">
      {children}
    </div>
    <div data-theme="dark" className="design-gallery__theme">
      {children}
    </div>
  </>
)

const stageRailNodes = [
  { kind: "intake", label: "Приём" },
  { kind: "spec", label: "Спека" },
  { kind: "spec_critic", label: "Критик" },
  { kind: "plan", label: "План" },
  { kind: "build", label: "Исполнение" },
  { kind: "review", label: "Проверка" },
  { kind: "accept", label: "Приёмка" },
]

const stageRailItems = (current: string): StageRailItem[] => {
  const currentIndex = stageRailNodes.findIndex((node) => node.kind === current)
  return stageRailNodes.map((node, index) => ({
    ...node,
    state: index < currentIndex ? "done" : index === currentIndex ? "current" : "queued",
  }))
}

const weekDays = [
  { label: "Пн", value: 4, max: 7, valueText: "4 из 7" },
  { label: "Вт", value: 2, max: 7, valueText: "2 из 7" },
  { label: "Ср", value: 6, max: 7, valueText: "6 из 7" },
  { label: "Чт", value: 1, max: 7, valueText: "1 из 7" },
  { label: "Пт", value: 5, max: 7, valueText: "5 из 7" },
  { label: "Сб", value: 0, max: 7, valueText: "0 из 7" },
  { label: "Вс", value: 3, max: 7, valueText: "3 из 7" },
]

const SwitchDemo = () => {
  const [checked, setChecked] = useState(true)
  return <Switch checked={checked} onChange={setChecked} label="Живые уведомления" />
}

const CheckboxDemo = () => {
  const [checked, setChecked] = useState(false)
  return <Checkbox checked={checked} onChange={setChecked} label="Только мои интенты" />
}

const RadioDemo = () => {
  const [value, setValue] = useState("all")
  return (
    <RadioGroup
      label="Период"
      value={value}
      onChange={setValue}
      options={[
        { value: "day", label: "День" },
        { value: "week", label: "Неделя" },
        { value: "all", label: "Всё время" },
      ]}
    />
  )
}

const ListboxDemo = () => {
  const [value, setValue] = useState("build")
  return (
    <Listbox
      label="Стадия"
      value={value}
      onValueChange={setValue}
      options={[
        { value: "intake", label: "Приём" },
        { value: "build", label: "Исполнение" },
        { value: "review", label: "Проверка" },
      ]}
    />
  )
}

const galleryDots = [
  "done",
  "done",
  "done",
  "live",
  "queued",
  "queued",
  "queued",
  "queued",
  "queued",
  "regressed",
] as const

const galleryLegend =
  "1 — уточнение · 2 — спецификация · 3 — план · 4–7 — задачи · 8 — проверка с DoD · 9 — тесты · 10 — готово"

const ProgressDotsDemo = () => (
  <ProgressDots
    states={galleryDots}
    label="Прогресс 4 из 10, есть работа в процессе"
    legend={galleryLegend}
    legendRegress="Регресс: янтарная точка — задача вернулась к работе после готовности."
    legendTrigger="Легенда точек"
    closeLabel="Закрыть"
  />
)

const CodeChipDemo = () => (
  <CodeChip
    value="sha256:9f2c4d1e8a7b6c5d"
    maxChars={12}
    copyLabel="Скопировать"
    copiedLabel="Скопировано"
  />
)

const IntentRowDemo = () => {
  const [expanded, setExpanded] = useState(true)
  return (
    <IntentRow
      title="Хранить интенты в памяти"
      href="/intents"
      states={galleryDots}
      dotsLabel="Прогресс 4 из 10, есть работа в процессе"
      time="12:34"
      timeTitle="В текущем состоянии"
      toggleLabel={expanded ? "Свернуть подзадачи" : "Развернуть подзадачи"}
      depth={1}
      expanded={expanded}
      onToggle={() => {
        setExpanded((current) => !current)
      }}
    />
  )
}

const TabsDemo = () => {
  const [value, setValue] = useState("overview")
  return (
    <Tabs
      label="Вкладки интента"
      value={value}
      onChange={setValue}
      items={[
        { value: "overview", label: "Обзор", content: <p>Обзор интента.</p> },
        { value: "spec", label: "Спека", content: <p>Спецификация интента.</p> },
        { value: "evidence", label: "Доказательства", content: <p>Собранные доказательства.</p> },
      ]}
    />
  )
}

const DialogDemo = () => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Открыть диалог</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Удалить проект?"
        closeLabel="Закрыть"
        footer={<Button variant="danger">Удалить</Button>}
      >
        <p>Действие необратимо.</p>
      </Dialog>
    </>
  )
}

const SheetDemo = () => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Открыть шторку</Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title="Ответ на эскалацию"
        closeLabel="Закрыть"
        footer={<Button>Отправить</Button>}
      >
        <p>Выберите вариант ответа.</p>
      </Sheet>
    </>
  )
}

const priorityLevels: PriorityLevel[] = ["urgent", "high", "normal", "low"]

const priorityOptions: PriorityOption[] = [
  { level: "urgent", label: "Срочный", consequence: "Вперёд всей очереди" },
  { level: "high", label: "Высокий", consequence: "Раньше обычных" },
  { level: "normal", label: "Обычный", consequence: "В порядке очереди" },
  { level: "low", label: "Низкий", consequence: "После обычных" },
]

const priorityLabel = (level: PriorityLevel): string =>
  priorityOptions.find((option) => option.level === level)?.label ?? ""

const PriorityChipDemo = () => {
  const [level, setLevel] = useState<PriorityLevel>("high")
  return (
    <PriorityChip
      level={level}
      label={priorityLabel(level)}
      menuLabel={`Приоритет: ${priorityLabel(level)}. Нажмите, чтобы изменить.`}
      options={priorityOptions}
      onChange={setLevel}
      sheetTitle="Приоритет"
      sheetCloseLabel="Закрыть"
    />
  )
}

const PriorityMenuDemo = () => {
  const [level, setLevel] = useState<PriorityLevel>("urgent")
  return (
    <PriorityMenu
      value={level}
      options={priorityOptions}
      onChange={setLevel}
      sheetTitle="Приоритет"
      sheetCloseLabel="Закрыть"
      trigger={
        <button type="button" className="p-button p-button--secondary p-button--md">
          {`Приоритет: ${priorityLabel(level)}`}
        </button>
      }
    />
  )
}

const SegmentedDemo = () => {
  const [value, setValue] = useState("all")
  return (
    <Segmented
      label="Фильтр интентов"
      value={value}
      onChange={setValue}
      options={[
        { value: "all", label: "Все", count: 12 },
        { value: "mine", label: "Мои", count: 4 },
        { value: "urgent", label: "Срочные", count: 2 },
      ]}
    />
  )
}

const PanelDemo = () => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setOpen(true)}>Открыть панель</Button>
      <Panel
        open={open}
        onOpenChange={setOpen}
        title="Артефакт интента"
        closeLabel="Закрыть"
        footer={<Button>Применить</Button>}
      >
        <p>Содержимое панели с артефактом.</p>
      </Panel>
    </>
  )
}

const comboboxOptions = [
  { value: "platform", label: "Платформа" },
  { value: "design", label: "Дизайн-система" },
  { value: "memory", label: "Память" },
]

const ComboboxDemo = () => {
  const [value, setValue] = useState("platform")
  return (
    <Combobox
      label="Проект"
      options={comboboxOptions}
      value={value}
      onChange={setValue}
      searchPlaceholder="Название проекта"
      emptyText="Ничего не нашлось. Попробуйте другое название."
    />
  )
}

const InlineEditDemo = () => {
  const [value, setValue] = useState("Платформа")
  return (
    <InlineEdit
      label="Название проекта"
      value={value}
      onSave={setValue}
      saveLabel="Сохранить"
      cancelLabel="Отмена"
      error="Не удалось сохранить"
    />
  )
}

const ProjectFilterDemo = () => {
  const [value, setValue] = useState("all")
  return (
    <ProjectFilter
      label="Проекты"
      allLabel="Все"
      options={["alpha", "beta", "gamma"]}
      value={value}
      onChange={setValue}
    />
  )
}

const BackRowDemo = () => (
  <BackRow
    backLabel="Назад"
    title="Альфа"
    onBack={() => undefined}
    actions={
      <Button size="sm" variant="ghost">
        Ещё
      </Button>
    }
  />
)

const workspaceOptions = [
  { key: "platform", name: "Платформа", roleLabel: "Владелец", projectsLabel: "4 проекта" },
  { key: "design", name: "Дизайн-система", roleLabel: "Редактор", projectsLabel: "1 проект" },
]

const WorkspaceSwitcherDemo = () => {
  const [activeKey, setActiveKey] = useState("platform")
  const active = workspaceOptions.find((workspace) => workspace.key === activeKey)
  return (
    <WorkspaceSwitcher
      workspaces={workspaceOptions}
      activeKey={activeKey}
      triggerName="Пространство"
      triggerRole={active?.roleLabel ?? ""}
      searchPlaceholder="Название или ключ пространства"
      emptyText="Ничего не нашлось. Попробуйте другое название."
      closeLabel="Закрыть"
      onSelect={setActiveKey}
    />
  )
}

export const DesignGalleryPage = () => (
  <div data-design-gallery className="design-gallery">
    <header className="design-gallery__header">
      <h1 className="design-gallery__title">Pulse design gallery</h1>
      <p className="design-gallery__lead">
        Демонстрация 42 разделов примитивов, состояний, тем и режимов ширины. Только для разработки.
      </p>
    </header>

    <section className="design-gallery__themes">
      <div data-theme="light" className="design-gallery__theme">
        <h2 className="design-gallery__section-title">Light</h2>
        <Card title="Светлая тема" footer={<Badge tone="success">Готово</Badge>}>
          <p>Текст на поверхности, акцент и статусы в светлой теме.</p>
          <Button>Основное действие</Button>
        </Card>
      </div>
      <div data-theme="dark" className="design-gallery__theme">
        <h2 className="design-gallery__section-title">Dark</h2>
        <Card title="Тёмная тема" footer={<Badge tone="memory">Память</Badge>}>
          <p>Текст на поверхности, акцент и статусы в тёмной теме.</p>
          <Button>Основное действие</Button>
        </Card>
      </div>
    </section>

    <section className="design-gallery__viewports">
      <div data-viewport="390" className="design-gallery__viewport" style={{ width: "390px" }}>
        <h2 className="design-gallery__section-title">390</h2>
        <Card title="Телефон">
          <Button>Создать</Button>
        </Card>
      </div>
      <div data-viewport="768" className="design-gallery__viewport" style={{ width: "768px" }}>
        <h2 className="design-gallery__section-title">768</h2>
        <Card title="Планшет">
          <Button>Создать</Button>
        </Card>
      </div>
      <div data-viewport="1200" className="design-gallery__viewport" style={{ width: "1200px" }}>
        <h2 className="design-gallery__section-title">1200</h2>
        <Card title="Десктоп">
          <Button>Создать</Button>
        </Card>
      </div>
    </section>

    <DesignSection name="button" title="Button">
      <StateRow state="default">
        <Button>Создать интент</Button>
      </StateRow>
      <StateRow state="hover">
        <Button variant="secondary">Наведение</Button>
      </StateRow>
      <StateRow state="active">
        <Button variant="secondary">Нажатие</Button>
      </StateRow>
      <StateRow state="focus">
        <Button variant="ghost">Фокус</Button>
      </StateRow>
      <StateRow state="disabled">
        <Button disabled>Недоступно</Button>
      </StateRow>
      <StateRow state="loading">
        <Button loading>Загрузка</Button>
      </StateRow>
      <div className="design-gallery__row">
        <Button variant="primary">Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button variant="memory">Memory</Button>
        <Button size="sm">Sm</Button>
        <Button size="lg">Lg</Button>
      </div>
    </DesignSection>

    <DesignSection name="card" title="Card">
      <StateRow state="default">
        <div className="design-gallery__row">
          <Card title="Карточка" footer={<a href="/projects">Открыть</a>}>
            <p>Основное содержимое карточки.</p>
          </Card>
          <Card title="Живая карточка" tint="live">
            <p>Тинт живого состояния.</p>
          </Card>
          <Card title="Предупреждение" tint="warning">
            <p>Тинт предупреждения.</p>
          </Card>
          <Card title="Память" tint="memory">
            <p>Тинт памяти.</p>
          </Card>
        </div>
      </StateRow>
    </DesignSection>

    <DesignSection name="badge" title="Badge">
      <StateRow state="default">
        <div className="design-gallery__row">
          <Badge tone="neutral">Нейтральный</Badge>
          <Badge tone="success">Успех</Badge>
          <Badge tone="danger">Ошибка</Badge>
          <Badge tone="warning">Внимание</Badge>
          <Badge tone="info">Инфо</Badge>
          <Badge tone="memory">Память</Badge>
        </div>
      </StateRow>
    </DesignSection>

    <DesignSection name="status-dot" title="StatusDot">
      <StateRow state="default">
        <div className="design-gallery__row">
          <StatusDot tone="success" label="Онлайн" />
          <StatusDot tone="warning" label="Ожидает" pulse />
          <StatusDot tone="danger" label="Офлайн" />
          <StatusDot tone="memory" label="Память" size="lg" />
        </div>
      </StateRow>
    </DesignSection>

    <DesignSection name="stage-rail" title="StageRail">
      <StateRow state="default">
        <StageRail
          progressLabel="Stage progress"
          items={stageRailItems("build")}
          valueText="5 из 7: Исполнение"
        />
      </StateRow>
      <StateRow state="focus">
        <StageRail
          progressLabel="Stage progress"
          items={stageRailItems("review")}
          valueText="6 из 7: Проверка"
          variant="compact"
        />
      </StateRow>
    </DesignSection>

    <DesignSection name="progress-bar" title="ProgressBar">
      <StateRow state="default">
        <ProgressBar value={40} label="Прогресс интента" valueText="40 из 100" />
      </StateRow>
      <StateRow state="loading">
        <ProgressBar indeterminate label="Загрузка" />
      </StateRow>
    </DesignSection>

    <DesignSection name="skeleton" title="Skeleton">
      <StateRow state="default">
        <Skeleton lines={3} />
      </StateRow>
    </DesignSection>

    <DesignSection name="week-pulse" title="WeekPulse">
      <StateRow state="default">
        <WeekPulse
          days={weekDays}
          totalLabel="Всего 21 из 49 действий"
          toggleLabel="Показать таблицей"
          tableCaption="Действия по дням недели"
        />
      </StateRow>
    </DesignSection>

    <DesignSection name="input" title="Input">
      <StateRow state="default">
        <Input label="Название проекта" hint="Короткое имя проекта" />
      </StateRow>
      <StateRow state="focus">
        <Input label="Ключ проекта" error="Обязательное поле" />
      </StateRow>
      <StateRow state="disabled">
        <Input label="Отключённое поле" disabled value="Значение" />
      </StateRow>
    </DesignSection>

    <DesignSection name="textarea" title="Textarea">
      <StateRow state="default">
        <Textarea label="Описание" hint="Что нужно сделать" />
      </StateRow>
      <StateRow state="disabled">
        <Textarea label="Отключённое описание" disabled value="Значение" />
      </StateRow>
    </DesignSection>

    <DesignSection name="listbox" title="Listbox">
      <StateRow state="default">
        <ListboxDemo />
      </StateRow>
    </DesignSection>

    <DesignSection name="progress-dots" title="ProgressDots">
      <StateRow state="default">
        <ProgressDotsDemo />
      </StateRow>
    </DesignSection>

    <DesignSection name="code-chip" title="CodeChip">
      <StateRow state="default">
        <CodeChipDemo />
      </StateRow>
    </DesignSection>

    <DesignSection name="breadcrumbs" title="Breadcrumbs">
      <StateRow state="default">
        <Breadcrumbs
          label="Хлебные крошки"
          items={[
            { label: "Намерения", href: "/intents" },
            { label: "Хранить интенты" },
          ]}
        />
      </StateRow>
    </DesignSection>

    <DesignSection name="intent-row" title="IntentRow">
      <StateRow state="default">
        <IntentRowDemo />
      </StateRow>
    </DesignSection>

    <DesignSection name="switch" title="Switch">
      <StateRow state="default">
        <SwitchDemo />
      </StateRow>
      <StateRow state="disabled">
        <Switch checked={false} onChange={() => undefined} label="Отключённый переключатель" disabled />
      </StateRow>
    </DesignSection>

    <DesignSection name="checkbox" title="Checkbox">
      <StateRow state="default">
        <CheckboxDemo />
      </StateRow>
      <StateRow state="disabled">
        <Checkbox checked={false} onChange={() => undefined} label="Отключённый флажок" disabled />
      </StateRow>
    </DesignSection>

    <DesignSection name="radio" title="Radio">
      <StateRow state="default">
        <RadioDemo />
      </StateRow>
    </DesignSection>

    <DesignSection name="tabs" title="Tabs">
      <StateRow state="default">
        <TabsDemo />
      </StateRow>
    </DesignSection>

    <DesignSection name="data-table" title="DataTable">
      <StateRow state="default">
        <DataTable
          caption="Интенты проекта"
          columns={[
            { key: "title", label: "Интент" },
            { key: "stage", label: "Стадия" },
            { key: "runners", label: "Раннеры" },
          ]}
          rows={[
            { title: "Хранить интенты", stage: "Исполнение", runners: "2" },
            { title: "Поиск по памяти", stage: "Проверка", runners: "1" },
          ]}
          getRowKey={(row, index) => `${String(row.title)}-${index}`}
        />
      </StateRow>
      <StateRow state="loading">
        <Skeleton lines={5} />
      </StateRow>
    </DesignSection>

    <DesignSection name="list-row" title="ListRow">
      <StateRow state="default">
        <ListRow
          title="Хранить интенты"
          href="/projects"
          meta="Alpha · Исполнение"
          menu={{
            label: "Действия",
            expanded: false,
            controls: "gallery-list-row-menu",
            onClick: () => undefined,
          }}
        />
      </StateRow>
      <StateRow state="hover">
        <ListRow title="Поиск по памяти" href="/memory" meta="Alpha · Проверка" />
      </StateRow>
    </DesignSection>

    <DesignSection name="menu" title="Menu">
      <StateRow state="default">
        <Menu
          label="Действия"
          items={[
            { id: "edit", label: "Изменить", onSelect: () => undefined },
            { id: "delete", label: "Удалить", onSelect: () => undefined },
          ]}
        />
      </StateRow>
    </DesignSection>

    <DesignSection name="tooltip" title="Tooltip">
      <StateRow state="focus">
        <Tooltip content="Подсказка к действию">
          <Button variant="ghost">Наведите или сфокусируйтесь</Button>
        </Tooltip>
      </StateRow>
    </DesignSection>

    <DesignSection name="popover" title="Popover">
      <StateRow state="default">
        <Popover
          trigger={<Button variant="secondary">Открыть поповер</Button>}
          label="Поповер"
          closeLabel="Закрыть"
        >
          <p>Содержимое поповера.</p>
        </Popover>
      </StateRow>
    </DesignSection>

    <DesignSection name="avatar" title="Avatar">
      <StateRow state="default">
        <div className="design-gallery__row">
          <Avatar name="Ada Lovelace" size="md" />
          <Avatar name="Ada Lovelace" size="lg" decorative />
        </div>
      </StateRow>
    </DesignSection>

    <DesignSection name="banner" title="Banner">
      <StateRow state="default">
        <div className="design-gallery__column">
          <Banner severity="info">Информация о работе системы.</Banner>
          <Banner severity="warning">Раннер давно не выходил на связь.</Banner>
          <Banner severity="danger">Соединение потеряно.</Banner>
          <Banner severity="success">Изменения сохранены.</Banner>
          <Banner
            severity="actionError"
            action={<Button size="sm">Повторить</Button>}
            onDismiss={() => undefined}
            dismissLabel="Закрыть"
          >
            Не удалось сохранить изменение.
          </Banner>
        </div>
      </StateRow>
    </DesignSection>

    <DesignSection name="empty-state" title="EmptyState">
      <StateRow state="default">
        <EmptyState
          title="Пока ни одного интента"
          description="Опишите, что нужно, одной фразой."
          action={<Button>Создать интент</Button>}
        />
      </StateRow>
    </DesignSection>

    <DesignSection name="toast" title="Toast">
      <StateRow state="default">
        <ToastStack
          toasts={[
            { severity: "warning", message: "Раннер офлайн", onDismiss: () => undefined },
            { severity: "danger", message: "Проверка не прошла", onDismiss: () => undefined },
          ]}
          onDismiss={() => undefined}
        />
      </StateRow>
    </DesignSection>

    <DesignSection name="dialog" title="Dialog">
      <StateRow state="default">
        <DialogDemo />
      </StateRow>
    </DesignSection>

    <DesignSection name="sheet" title="Sheet">
      <StateRow state="default">
        <SheetDemo />
      </StateRow>
    </DesignSection>

    <DesignSection name="priority-icon" title="PriorityIcon">
      <StateRow state="default">
        <ThemePair>
          <div className="design-gallery__row">
            {priorityLevels.map((level) => (
              <PriorityIcon key={level} level={level} />
            ))}
          </div>
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="priority-chip" title="PriorityChip">
      <StateRow state="default">
        <ThemePair>
          <PriorityChipDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="priority-menu" title="PriorityMenu">
      <StateRow state="default">
        <ThemePair>
          <PriorityMenuDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="segmented" title="Segmented">
      <StateRow state="default">
        <ThemePair>
          <SegmentedDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="panel" title="Panel">
      <StateRow state="default">
        <ThemePair>
          <PanelDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="combobox" title="Combobox">
      <StateRow state="default">
        <ThemePair>
          <ComboboxDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="inline-edit" title="InlineEdit">
      <StateRow state="default">
        <ThemePair>
          <InlineEditDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="project-chip" title="ProjectChip">
      <StateRow state="default">
        <ThemePair>
          <div className="design-gallery__row">
            <ProjectChip projectKey="alpha" count={2} />
            <ProjectChip projectKey="beta" selected onSelect={() => undefined} />
          </div>
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="project-filter" title="ProjectFilter">
      <StateRow state="default">
        <ThemePair>
          <ProjectFilterDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="back-row" title="BackRow">
      <StateRow state="default">
        <ThemePair>
          <BackRowDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="sticky-action" title="StickyAction">
      <StateRow state="default">
        <ThemePair>
          <StickyAction label="Создать" onClick={() => undefined} />
        </ThemePair>
      </StateRow>
    </DesignSection>

    <DesignSection name="workspace-switcher" title="WorkspaceSwitcher">
      <StateRow state="default">
        <ThemePair>
          <WorkspaceSwitcherDemo />
        </ThemePair>
      </StateRow>
    </DesignSection>
  </div>
)
