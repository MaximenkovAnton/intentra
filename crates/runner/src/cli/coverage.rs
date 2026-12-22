pub const COVERAGE: &[(&str, &[&str])] = &[
    ("POST /api/auth/logout", &["auth logout"]),
    ("GET /api/auth/me", &["whoami"]),
    ("PATCH /api/auth/me", &["use"]),
    ("GET /api/me/context", &["context"]),
    ("PATCH /api/me/context", &["workspace use"]),
    ("GET /api/workspaces", &["workspace list"]),
    ("POST /api/workspaces", &["workspace create"]),
    ("GET /api/workspaces/{key}", &["workspace show"]),
    ("PATCH /api/workspaces/{key}", &["workspace update"]),
    ("GET /api/workspaces/{key}/queue", &["queue"]),
    (
        "GET /api/workspaces/{key}/notifications/active",
        &["notifications active"],
    ),
    ("GET /api/workspaces/{key}/work", &["work"]),
    (
        "GET /api/workspaces/{key}/members",
        &["workspace members list"],
    ),
    (
        "POST /api/workspaces/{key}/members",
        &["workspace members add"],
    ),
    ("POST /api/workspaces/{key}/intents", &["intent create"]),
    (
        "GET /api/workspaces/{key}/invitations",
        &["workspace invitations list"],
    ),
    (
        "POST /api/workspaces/{key}/invitations",
        &["workspace invitations create"],
    ),
    ("POST /api/invitations/accept", &["workspace accept"]),
    (
        "PATCH /api/workspaces/{key}/members/{userId}",
        &["workspace members role"],
    ),
    (
        "DELETE /api/workspaces/{key}/members/{userId}",
        &["workspace members remove"],
    ),
    ("GET /api/today", &["today"]),
    ("GET /api/projects", &["project list"]),
    ("POST /api/projects", &["project create"]),
    ("GET /api/projects/{key}", &["project show"]),
    ("PATCH /api/projects/{key}", &["project update"]),
    ("DELETE /api/projects/{key}", &["project archive"]),
    ("GET /api/projects/{key}/members", &["project members list"]),
    ("GET /api/runners", &["runner list"]),
    ("GET /api/projects/{key}/runners", &["runner list"]),
    (
        "POST /api/projects/{key}/runners/registration-token",
        &["runner registration-token"],
    ),
    (
        "POST /api/runners/{id}/rotate-token",
        &["runner rotate-token"],
    ),
    ("GET /api/runners/{id}", &["runner show"]),
    ("PATCH /api/runners/{id}", &["runner update"]),
    ("DELETE /api/runners/{id}", &["runner delete"]),
    ("PUT /api/runners/{id}/batch-pause", &["runner batch-pause"]),
    (
        "PUT /api/runners/{id}/update-policy",
        &["runner update-policy"],
    ),
    ("GET /api/projects/{key}/intents", &["intent list"]),
    ("POST /api/projects/{key}/intents", &["intent create"]),
    ("GET /api/intents", &["intent list"]),
    ("GET /api/intents/{id}", &["intent show"]),
    ("PATCH /api/intents/{id}", &["intent update"]),
    ("GET /api/intents/{id}/overview", &["intent overview"]),
    ("GET /api/intents/{id}/messages", &["intent messages"]),
    ("POST /api/intents/{id}/messages", &["intent message"]),
    ("POST /api/intents/{id}/answer", &["intent answer"]),
    ("POST /api/intents/{id}/answers", &["intent answers"]),
    (
        "GET /api/intents/{id}/runner-groups",
        &["intent runner-groups show"],
    ),
    (
        "PUT /api/intents/{id}/runner-groups",
        &["intent runner-groups set"],
    ),
    (
        "POST /api/intents/{id}/runner-groups/{groupId}/continue-on-auto",
        &["intent runner-groups continue-on-auto"],
    ),
    ("POST /api/intents/{id}/accept", &["intent accept"]),
    ("POST /api/intents/{id}/rework", &["intent rework"]),
    ("POST /api/intents/{id}/cancel", &["intent cancel"]),
    ("POST /api/intents/{id}/retry", &["intent retry"]),
    ("POST /api/intents/{id}/pause", &["intent pause"]),
    ("POST /api/intents/{id}/resume", &["intent continue"]),
    ("POST /api/intents/{id}/start", &["intent start"]),
    ("POST /api/intents/{id}/drop", &["intent drop"]),
    (
        "POST /api/intents/{id}/stages/resume",
        &["intent resume-stage"],
    ),
    (
        "POST /api/intents/{id}/spec/accept",
        &["intent spec-accept"],
    ),
    ("GET /api/intents/{id}/spec", &["intent spec"]),
    (
        "GET /api/intents/{id}/spec/versions",
        &["intent spec-versions"],
    ),
    ("GET /api/intents/{id}/findings", &["intent findings"]),
    ("GET /api/intents/{id}/plan", &["intent plan"]),
    ("GET /api/intents/{id}/jobs", &["intent jobs"]),
    ("GET /api/intents/{id}/evidence", &["intent evidence"]),
    ("GET /api/events", &["intent watch"]),
    ("GET /api/notifications", &["notifications list"]),
    (
        "GET /api/notifications/unread-count",
        &["notifications unread-count"],
    ),
    (
        "PATCH /api/notifications/{id}/read",
        &["notifications read"],
    ),
    (
        "POST /api/notifications/read-all",
        &["notifications read-all"],
    ),
    ("GET /api/projects/{key}/memory/search", &["memory search"]),
    ("GET /api/projects/{key}/memory/graph", &["memory graph"]),
    ("GET /api/projects/{key}/memory/bundle", &["memory bundle"]),
    ("GET /api/intents/{id}/memory", &["intent memory"]),
    ("GET /api/memory/health", &["memory health"]),
    ("GET /api/search", &["search"]),
    ("GET /api/workflows", &["workflow list"]),
    (
        "DELETE /api/workspaces/{key}/invitations/{id}",
        &["workspace invitations revoke"],
    ),
];

pub const EXCLUDED: &[(&str, &str)] = &[
    (
        "GET /api/admin/agents",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "POST /api/admin/agents",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "PATCH /api/admin/agents/{id}",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "DELETE /api/admin/agents/{id}",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "DELETE /api/admin/agents/{id}/skills/{slug}",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "GET /api/admin/skills",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "POST /api/admin/skills",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "PATCH /api/admin/skills/{id}",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "POST /api/admin/skills/{id}/refresh-source",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "DELETE /api/admin/skills/{id}",
        "administrator-only catalogue, kept in the web",
    ),
    (
        "GET /api/channels",
        "browser and account delivery settings, kept in the web",
    ),
    (
        "PATCH /api/channels",
        "browser and account delivery settings, kept in the web",
    ),
    (
        "POST /api/channels/push/subscriptions",
        "browser and account delivery settings, kept in the web",
    ),
    (
        "DELETE /api/channels/push/subscriptions/{id}",
        "browser and account delivery settings, kept in the web",
    ),
    (
        "POST /api/channels/telegram/link",
        "browser and account delivery settings, kept in the web",
    ),
    (
        "DELETE /api/channels/telegram/link",
        "browser and account delivery settings, kept in the web",
    ),
    (
        "POST /api/workspaces/{key}/leave",
        "workspace leave is the web danger zone; the CLI manages membership but does not leave",
    ),
    (
        "DELETE /api/workspaces/{key}",
        "workspace deletion is the web danger zone; the CLI does not delete workspaces",
    ),
    (
        "GET /api/workspaces/{key}/memory",
        "the workspace memory view is a web composition; the CLI reads project memory",
    ),
    (
        "GET /api/workspaces/{key}/memory/search",
        "the workspace memory view is a web composition; the CLI reads project memory",
    ),
    (
        "GET /api/projects/{key}/sources",
        "the project study state and source set are web memory surfaces; the CLI memory commands are read-only",
    ),
    (
        "PUT /api/projects/{key}/sources",
        "the project study state and source set are web memory surfaces; the CLI memory commands are read-only",
    ),
    (
        "GET /api/projects/{key}/study",
        "the project study state and source set are web memory surfaces; the CLI memory commands are read-only",
    ),
    (
        "POST /api/projects/{key}/study/refresh",
        "the project study state and source set are web memory surfaces; the CLI memory commands are read-only",
    ),
];
