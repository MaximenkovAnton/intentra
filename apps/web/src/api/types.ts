import type { components } from "./schema"

export type Me = components["schemas"]["Me"]
export type LogoutResponse = components["schemas"]["LogoutResponse"]
export type Project = components["schemas"]["Project"]
export type ProjectList = components["schemas"]["ProjectList"]
export type CreateProjectInput = components["schemas"]["CreateProjectInput"]
export type UpdateProjectInput = components["schemas"]["UpdateProjectInput"]
export type ProjectSources = components["schemas"]["ProjectSources"]
export type UpdateProjectSourcesInput = components["schemas"]["UpdateProjectSourcesInput"]
export type StudyOverview = components["schemas"]["StudyOverview"]
export type Member = components["schemas"]["Member"]
export type MemberList = components["schemas"]["MemberList"]
export type Runner = components["schemas"]["Runner"]
export type RunnerList = components["schemas"]["RunnerList"]
export type UpdatePolicyInput = components["schemas"]["UpdatePolicyInput"]
export type RegistrationToken = components["schemas"]["RegistrationToken"]
export type RotateRunnerTokenResponse = components["schemas"]["RotateRunnerTokenResponse"]
export type Intent = components["schemas"]["Intent"]
export type IntentList = components["schemas"]["IntentList"]
export type IntentPriority = components["schemas"]["IntentPriority"]
export type UpdateIntentInput = components["schemas"]["UpdateIntentInput"]
export type IntentDetail = components["schemas"]["IntentDetail"]
export type IntentCard = components["schemas"]["IntentCard"]
export type IntentMessage = components["schemas"]["IntentMessage"]
export type IntentAnswerResult = components["schemas"]["IntentAnswerResult"]
export type CreateIntentInput = components["schemas"]["CreateIntentInput"]
export type PostIntentMessageInput = components["schemas"]["PostIntentMessageInput"]
export type AnswerIntentInput = components["schemas"]["AnswerIntentInput"]
export type ReworkIntentInput = components["schemas"]["ReworkIntentInput"]
export type Escalation = components["schemas"]["Escalation"]
export type EscalationOption = Escalation["options"][number]
export type Decision = components["schemas"]["Decision"]
export type SpecBundle = components["schemas"]["SpecBundle"]
export type Spec = SpecBundle["spec"]
export type Requirement = SpecBundle["requirements"][number]
export type DodRow = SpecBundle["dodRows"][number]
export type Finding = components["schemas"]["Finding"]
export type FindingList = components["schemas"]["FindingList"]
export type Plan = components["schemas"]["Plan"]
export type PlanTask = components["schemas"]["PlanTask"]
export type Workflow = components["schemas"]["Workflow"]
export type WorkflowList = components["schemas"]["WorkflowList"]
export type WorkflowStage = Workflow["stages"][number]
export type Job = components["schemas"]["Job"]
export type JobList = components["schemas"]["JobList"]
export type MemorySearchResult = components["schemas"]["MemorySearchResult"]
export type MemoryHit = MemorySearchResult["items"][number]
export type Claim = components["schemas"]["Claim"]
export type MemoryBundle = components["schemas"]["MemoryBundle"]
export type MemoryHealth = components["schemas"]["MemoryHealth"]
export type MemoryHealthService = MemoryHealth["services"][number]
export type MemoryGraph = components["schemas"]["MemoryGraph"]
export type MemoryGraphNode = MemoryGraph["nodes"][number]
export type MemoryGraphEdge = MemoryGraph["edges"][number]
export type Evidence = components["schemas"]["Evidence"]
export type Verdict = Evidence["verdicts"][number]
export type EvidenceMetrics = Evidence["metrics"]
export type GateStatus = components["schemas"]["GateStatus"]
export type Stage = components["schemas"]["Stage"]
export type SseEvent = components["schemas"]["SseEvent"]
export type NotificationItem = components["schemas"]["NotificationItem"]
export type NotificationList = components["schemas"]["NotificationList"]
export type AnswerBatchInput = components["schemas"]["AnswerBatchInput"]
export type IntentBatchAnswerResult = components["schemas"]["IntentBatchAnswerResult"]
export type NotificationReadAck = components["schemas"]["NotificationReadAck"]
export type NotificationReadAll = components["schemas"]["NotificationReadAll"]
export type MeContext = components["schemas"]["MeContext"]
export type MeContextProject = components["schemas"]["MeContextProject"]
export type Today = components["schemas"]["Today"]
export type TodayEscalation = components["schemas"]["TodayEscalation"]
export type IntentSummary = components["schemas"]["IntentSummary"]
export type IntentSummaryList = components["schemas"]["IntentSummaryList"]
export type RunnerSummary = components["schemas"]["RunnerSummary"]
export type RunnerSummaryList = components["schemas"]["RunnerSummaryList"]
export type RunnerDetail = components["schemas"]["RunnerDetail"]
export type SearchResponse = components["schemas"]["SearchResponse"]
export type SearchHit = components["schemas"]["SearchHit"]
export type UpdateMeInput = components["schemas"]["UpdateMeInput"]
export type RenameRunnerInput = components["schemas"]["RenameRunnerInput"]
export type Agent = components["schemas"]["Agent"]
export type AgentList = components["schemas"]["AgentList"]
export type CreateAgentInput = components["schemas"]["CreateAgentInput"]
export type CreateAgentBody = Omit<CreateAgentInput, "sortOrder">
export type UpdateAgentInput = components["schemas"]["UpdateAgentInput"]
export type Skill = components["schemas"]["Skill"]
export type SkillList = components["schemas"]["SkillList"]
export type CreateSkillInput = components["schemas"]["CreateSkillInput"]
export type UpdateSkillInput = components["schemas"]["UpdateSkillInput"]
export type StackId = Agent["stacks"][number]
export const STACK_IDS: readonly StackId[] = [
  "typescript",
  "react",
  "node",
  "rust",
  "java",
  "kotlin",
  "infra",
  "tests",
  "docs",
  "other",
]
export type IntentStatus =
  | "draft"
  | "clarifying"
  | "specified"
  | "critiqued"
  | "planned"
  | "building"
  | "verifying"
  | "awaiting_acceptance"
  | "accepted"
  | "rejected"
  | "cancelled"
  | "dropped"
export type StageKindValue =
  | "intake"
  | "spec"
  | "spec_critic"
  | "plan"
  | "build"
  | "review"
  | "verify"
  | "accept"
  | "discuss"
  | "research"
  | "reproduce"
  | "tests"
  | "docs"
export const STAGE_KINDS: readonly StageKindValue[] = [
  "intake",
  "spec",
  "spec_critic",
  "plan",
  "build",
  "review",
  "verify",
  "accept",
  "discuss",
  "research",
  "reproduce",
  "tests",
  "docs",
]
export type ActiveJobRef = components["schemas"]["ActiveJobRef"]
export type IntentOverview = components["schemas"]["IntentOverview"]
export type SpecVersion = components["schemas"]["SpecVersion"]
export type SpecVersionList = components["schemas"]["SpecVersionList"]
export type Acceptance = components["schemas"]["Acceptance"]
export type AcceptanceDodRow = Acceptance["dodRows"][number]
export type IntentMessagePage = { items: IntentMessage[]; nextCursor: string | null }
