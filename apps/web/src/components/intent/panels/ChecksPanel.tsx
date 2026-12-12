import { useTranslation } from "react-i18next"
import { useApiErrorMessage } from "../../../api/errorMessages"
import { useEvidence } from "../../../api/queries"
import { StatusBadge } from "../../StatusBadge"
import { gateTone, jobTone } from "../../../ui/status"
import { acceptanceProjectText } from "../../../pages/intentScreen"

export const ChecksPanel = ({ intentId }: { intentId: string }) => {
  const { t } = useTranslation()
  const evidence = useEvidence(intentId)
  const apiErrorMessage = useApiErrorMessage()

  if (evidence.isPending) {
    return (
      <div className="p-intent-panel" aria-busy="true">
        <p role="status">{t("common.loading")}</p>
      </div>
    )
  }
  if (evidence.isError) {
    return (
      <div className="p-intent-panel">
        <p className="field__error" role="alert">
          {apiErrorMessage(evidence.error)}
        </p>
      </div>
    )
  }

  const acceptance = evidence.data?.acceptance ?? null
  const gates = evidence.data?.gates ?? []

  return (
    <div className="p-intent-panel">
      <section className="p-intent-block" aria-labelledby="checks-projects">
        <h4 className="p-intent-block__subtitle" id="checks-projects">
          {t("intentScreen.checks.projects")}
        </h4>
        {acceptance === null || acceptance.projects.length === 0 ? (
          <p className="muted">{t("intentScreen.checks.empty")}</p>
        ) : (
          <ul className="list">
            {acceptance.projects.map((project) => {
              const text = acceptanceProjectText(project)
              return (
                <li key={project.projectId} className="list__item list__item--stacked">
                  <span className="badge-row">
                    <code>{project.projectKey}</code>
                    <span>{t(text.key, text.vars)}</span>
                  </span>
                  {project.tasks.length === 0 ? null : (
                    <span className="badge-row">
                      {project.tasks.map((task) => (
                        <span key={task.taskId} className="badge">
                          {task.title}
                          <StatusBadge
                            label={t(`intentScreen.verify.${task.verify}`)}
                            tone={
                              task.verify === "passed"
                                ? "success"
                                : task.verify === "failed"
                                  ? "danger"
                                  : "warning"
                            }
                          />
                        </span>
                      ))}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>
      <section className="p-intent-block" aria-labelledby="checks-gates">
        <h4 className="p-intent-block__subtitle" id="checks-gates">
          {t("intent.acceptance.gatesTitle")}
        </h4>
        {gates.length === 0 ? (
          <p className="muted">{t("intent.evidence.gatesEmpty")}</p>
        ) : (
          <ul className="p-acceptance__rows">
            {gates.map((gate) => (
              <li key={`${gate.criterion}-${String(gate.durationMs)}`} className="p-acceptance__row">
                <code className="p-acceptance__text" data-cell>
                  {gate.criterion}
                </code>
                <span className="muted">
                  {gate.exitCode === undefined
                    ? t("intent.acceptance.noTime")
                    : `${t("intent.acceptance.exitCode")}: ${String(gate.exitCode)}`}
                </span>
                <StatusBadge
                  label={t(`intent.evidence.gateStatuses.${gate.status}`)}
                  tone={gateTone(gate.status)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="p-intent-block" aria-labelledby="checks-jobs">
        <h4 className="p-intent-block__subtitle" id="checks-jobs">
          {t("intentScreen.checks.jobs")}
        </h4>
        {(evidence.data?.jobs ?? []).length === 0 ? (
          <p className="muted">{t("intentScreen.checks.empty")}</p>
        ) : (
          <ul className="list">
            {(evidence.data?.jobs ?? []).map((job) => (
              <li key={job.id} className="list__item">
                <StatusBadge
                  label={t(`intent.execution.stepStatuses.${job.status}`)}
                  tone={jobTone(job.status)}
                />
                <code>{job.id.slice(0, 8)}</code>
                <span className="muted">{job.createdAt}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
