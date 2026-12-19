import { afterEach, describe, expect, it } from "vitest"
import type { PlanTask } from "@intentra/contracts"
import type { Job } from "../api/types"
import { i18n } from "../i18n"
import { pluralCategory } from "../i18n/plural"
import { criteriaGroups, intentPrimaryAction, jobProjectId, nowWhat } from "./intentScreen"
import type { IntentPrimaryState, NowWhatInput } from "./intentScreen"

afterEach(async () => {
  await i18n.changeLanguage("ru")
})

const base: IntentPrimaryState = {
  canAnswer: true,
  canManage: true,
  canStart: false,
  terminal: false,
  paused: false,
  awaitingAcceptance: false,
  stageFailed: false,
  openQuestions: 0,
}

describe("intentPrimaryAction", () => {
  it("answers open questions before any other action", () => {
    expect(
      intentPrimaryAction({ ...base, openQuestions: 2, canStart: true, awaitingAcceptance: true }),
    ).toBe("answer")
  })

  it("accepts when acceptance is ready and the user can manage", () => {
    expect(intentPrimaryAction({ ...base, awaitingAcceptance: true })).toBe("accept")
    expect(
      intentPrimaryAction({ ...base, awaitingAcceptance: true, canManage: false }),
    ).toBe("pause")
  })

  it("starts, pauses, resumes and retries from the state", () => {
    expect(intentPrimaryAction({ ...base, canStart: true })).toBe("start")
    expect(intentPrimaryAction(base)).toBe("pause")
    expect(intentPrimaryAction({ ...base, paused: true })).toBe("resume")
    expect(intentPrimaryAction({ ...base, stageFailed: true })).toBe("retry")
  })

  it("has no primary action for terminal intents and viewers", () => {
    expect(intentPrimaryAction({ ...base, terminal: true })).toBeNull()
    expect(intentPrimaryAction({ ...base, canAnswer: false, canManage: false })).toBeNull()
  })
})

const task = (
  id: string,
  projectId: string | undefined,
  acceptance: string[],
): PlanTask => ({
  id,
  title: id,
  spec: "spec",
  dependsOn: [],
  paths: [],
  acceptance,
  reviewLens: "reviewer",
  ...(projectId === undefined ? {} : { projectId }),
})

const job = (payload: Record<string, unknown>): Job => ({ payload }) as unknown as Job

describe("project helpers", () => {
  const tasks = [
    task("a", "p1", ["AC-1"]),
    task("b", "p2", ["AC-2"]),
    task("c", undefined, ["AC-3"]),
  ]

  it("groups criteria by the project of the plan task that lists them", () => {
    const groups = criteriaGroups(
      [{ acId: "AC-1" }, { acId: "AC-2" }, { acId: "AC-3" }, { acId: "AC-4" }],
      tasks,
      "anchor",
    )
    expect(groups.map((group) => [group.projectId, group.rows.map((row) => row.acId)])).toEqual([
      ["p1", ["AC-1"]],
      ["p2", ["AC-2"]],
      ["anchor", ["AC-3"]],
      [null, ["AC-4"]],
    ])
  })

  it("prefers API project fields and keeps a shared criterion in each listed project", () => {
    const groups = criteriaGroups(
      [
        {
          acId: "AC-1",
          projectIds: ["p2", "p3"],
          projectKeys: ["beta", "gamma"],
        },
        { acId: "AC-4" },
      ],
      tasks,
      "anchor",
    )
    expect(
      groups.map((group) => [group.projectId, group.projectKey, group.rows.map((row) => row.acId)]),
    ).toEqual([
      ["p2", "beta", ["AC-1"]],
      ["p3", "gamma", ["AC-1"]],
      [null, null, ["AC-4"]],
    ])
  })

  it("resolves a job project from the payload, the task or the anchor", () => {
    expect(jobProjectId(job({ projectId: "p2", taskId: "a" }), tasks, "anchor")).toBe("p2")
    expect(jobProjectId(job({ taskId: "a" }), tasks, "anchor")).toBe("p1")
    expect(jobProjectId(job({ taskId: "c" }), tasks, "anchor")).toBe("anchor")
    expect(jobProjectId(job({}), tasks, "anchor")).toBe("anchor")
  })
})

describe("nowWhat", () => {
  const base: NowWhatInput = {
    terminal: false,
    status: "building",
    paused: false,
    openQuestions: 0,
    awaitingAcceptance: false,
    stageFailed: false,
    stageLabel: "Исполнение",
    taskTitle: "Задача",
    activeJob: true,
    canStart: false,
  }

  it("names the current activity from the available state", () => {
    expect(nowWhat({ ...base, openQuestions: 1 })).toEqual({
      key: "intentScreen.now.what.questions",
      vars: { count: 1 },
    })
    expect(nowWhat(base)).toEqual({
      key: "intentScreen.now.what.task",
      vars: { task: "Задача" },
    })
    expect(nowWhat({ ...base, taskTitle: null })).toEqual({
      key: "intentScreen.now.what.stage",
      vars: { stage: "Исполнение" },
    })
    expect(nowWhat({ ...base, activeJob: false, canStart: true })).toEqual({
      key: "intentScreen.now.what.draft",
      vars: {},
    })
    expect(nowWhat({ ...base, terminal: true, status: "accepted" })).toEqual({
      key: "intentScreen.now.what.accepted",
      vars: {},
    })
  })
})

describe("intent English plurals", () => {
  it("uses plural strings for one and 21", async () => {
    await i18n.changeLanguage("en")
    expect(
      i18n.t(`intentScreen.banner.questions.${pluralCategory(1)}`, { count: 1 }),
    ).toBe("1 question awaits an answer. Answer all of them in one submit.")
    expect(
      i18n.t(`intentScreen.banner.questions.${pluralCategory(21)}`, { count: 21 }),
    ).toBe("21 questions await an answer. Answer all of them in one submit.")
    expect(
      i18n.t(`intentScreen.conversationCount.${pluralCategory(21)}`, { count: 21 }),
    ).toBe("21 messages")
    expect(
      i18n.t(`intentScreen.accept.files.${pluralCategory(21)}`, { count: 21 }),
    ).toBe("21 files")
  })
})
