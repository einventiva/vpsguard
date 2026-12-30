# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

[English](#english) | [Español](#español)

---

## English

### [Unreleased]

#### Added
- **`reboot` alert**: a warning opens when a server has been waiting for a reboot for `REBOOT_ALERT_DAYS` days (default 3, `0` turns it off) and resolves after the reboot. Until now the flag only showed as a chip on the server card. The wait counts from when the flag first appeared, so later package updates do not restart it, and samples from an unreachable server neither open nor close the alert

### [1.13.0] — 2026-11-11

#### Added
- **Tailscale guard — one clear alert when the monitor itself drops off the tailnet**: the servers are reached over Tailscale, so when the monitor's host is logged out, its node key expires, `tailscaled` stops, or an ACL leaves it with no visible peers, every SSH probe times out. The monitor used to blame the servers and opened one `offline` and one `service` alert per healthy host (23 at once in the incident that motivated this). Every 30s (`TAILSCALE_CHECK_SEC`) and whenever an SSH probe fails, the backend now asks the local `tailscale status --json` whether the node is `Running` with at least one online peer. While it is not, a single critical `network` alert opens against `monitor`, saying why (logged out, or running with no peers, which points at ACLs or tags), and failed SSH samples and checks are ignored, exactly like the wake-from-sleep grace. Successful results still record and resolve, and `dashboard` checks, which probe over the public network, keep reporting. `TAILSCALE_GUARD=auto` (default) enables it when the CLI is found; `on`, `off` and `TAILSCALE_BIN` override

### [1.12.2] — 2026-11-10

#### Fixed
- **Alert storms when the monitor's laptop sleeps**: while the machine sleeps the backend is frozen, and on waking, fully or for a few seconds of dark wake, the network and SSH masters are not back yet. Every probe in that window failed, so one night with the lid closed could open hundreds of `offline` and `service` alerts against healthy servers. A heartbeat now notices when the process was frozen, and for `WAKE_GRACE_SEC` seconds afterwards (default 180, `0` turns it off) unreachable samples and failed service checks are not recorded and do not count toward opening an alert. Successful results are still recorded and still resolve alerts, so a real outage opens its alert once the grace is over
- **Monitor stayed blind on a server for hours after a network drop**: the SSH ControlMaster could stay up while every session through it hung. After 3 consecutive timeouts on the same server the master is now closed, so the next command opens a fresh connection (#63)

### [1.12.1] — 2026-11-06

#### Fixed
- **Docker Prune could delete data**: the seeded `docker-prune` script ran `docker system prune -af --volumes`, and a volume counts as unused whenever its stack happens to be down, so a disk cleanup could erase a stopped database. It now runs `docker system prune -af` and keeps volumes. Existing installs are migrated on startup, unless the command was edited, which is left alone. The script stays flagged as destructive. **If you want the old behavior, add `--volumes` back to the command in the Scripts panel**
- **False overdue alerts for disabled cron files**: Debian-family cron skips `/etc/cron.d` files whose names contain anything but letters, digits, underscores and hyphens, so renaming a file to `job.disabled` switches it off. The monitor still listed those files and then alerted that their jobs had not run. They are now skipped on Debian-family hosts; other distributions keep listing every file

### [1.12.0] — 2026-07-22

#### Added
- **Service checks — monitor user-defined services, not just machines**: a host can sit at 12% CPU with plenty of disk while the API it exists to run returns 500, and every card stays green. Every watcher until now was hardcoded; checks are now defined from the UI, with no code and no restart. Four kinds — **HTTP** (expected status plus optional body-substring or JSON-field assertion), **TCP port**, **shell command** (exit 0 = healthy, the universal escape hatch for any CLI), and **Docker container / systemd unit** — and each check declares its own vantage point: `dashboard` probes over the network and sees what a real user sees; a server key runs the probe over the existing SSH transport and reaches loopback-only services. Neither view can replace the other, and in a typical firewalled fleet only the public entrypoint is even reachable from outside. Per-check hysteresis (`N` consecutive fails to open, `M` passes to resolve) drives ordinary `service` alerts through the standard pipeline — lifecycle, socket, native notification, webhook, and the alert→script bridge, so a failing service offers its remediation script in one click. The panel groups checks by vantage point with per-group up counts and a fleet summary strip, and each row expands to a status-page style timeline of recent results with the actions inline. Secrets never land in the database: header values keep their `${VAR}` form and resolve from the backend environment at request time; response bodies are never persisted or emitted, only the boolean verdict. The AI analysis receives every check's latest state and 24h uptime — with a check that has never run reported as *unknown*, never as down (`GET/POST /api/services`, `PUT/DELETE /api/services/:id`, `POST /api/services/:id/run`, `GET /api/services/:id/history`, socket event `check:result`, env `SERVICE_CHECK_CONCURRENCY` / `SERVICE_CHECK_KEEP_DAYS`)

#### Changed
- **Alerts gained a `subject` column**: open-alert deduplication was keyed on `(server, type)`, so two failing checks on the same host would collide — the first opened the alert and the second was silently swallowed, precisely the failure service checks exist to prevent. `subject` scopes the alert within server and type (NULL-safe, so every existing alert type behaves exactly as before); it also unblocks future per-container `flapping` and per-certificate `ssl` alerts, which today can hold only one open alert per server

### [1.11.2] — 2026-07-20

#### Fixed
- **Analyses described a fleet that did not exist**: summaries reported a fleet-wide outage that never happened and called a large disk cleanup a *degradation*. Four separate defects fed the model bad input, and each one reinforced the others. (1) The status cache expired 5s before the poll that refreshes it, and a missing sample was rendered as `unreachable` — so roughly one analysis in three was handed a fleet where every server was down. The cache TTL now derives from the poll interval, and absent data reports `online: null` ("availability unknown") instead of asserting an outage. (2) Metrics were unlabeled, so falling disk usage read as falling capacity; fields now carry their unit (`diskPct`, `diskSlopePctPerDay`), a precomputed `diskDirection` states improving/worsening outright, and the prompt documents the schema. (3) `sshLatencyMs` was actually the round-trip of the whole metrics command — normal multi-second work time was reported as network latency and imminent disconnections; it is now `statusCmdMs` and the prompt explains it. (4) The sample fed the model its own prior `ai` alerts mixed in with rule-based ones, so a single false finding re-confirmed itself every run; they are now surfaced separately as `priorAiAlerts` and explicitly marked as the model's own past output, not evidence

### [1.11.1] — 2026-07-20

#### Fixed
- **Opaque AI failures when a reasoning model exhausts its budget or times out**: picking a heavy reasoning model in the selector could break analyses with nothing but `This operation was aborted` (the bare `AbortError`, after exactly the timeout) or a misleading `No JSON object in model response` — neither pointing at the cause, which is that the model spends its whole completion budget on internal reasoning and never emits an answer. A timeout now names the model and the limit it hit and suggests raising `AI_TIMEOUT_MS`; an empty response whose completion budget went to reasoning now says exactly that and points at `AI_MAX_TOKENS` or a lighter model. `reasoning_tokens` and `finish_reason` are carried through and logged on every run, so the squeeze is visible before it becomes a failure

### [1.11.0] — 2026-07-20

#### Added
- **Action-plan steps close the loop (A5)**: plan steps were an immutable snapshot — once you actually performed a suggested action, the step looked identical forever, with no way to mark it done, dismiss it, or learn whether it worked. Steps now carry a lifecycle (`pending → applied → verified`, plus `dismissed`) persisted in a new `ai_action_status` table. Running a script from a step marks it **applied** automatically; interpreting that output attaches the **AI's verdict** to the step (the interpretation now returns a machine-readable `resolved: yes|no|unclear`, so a clean verification closes the step as **verified** while an unresolved one stays on the list carrying the AI's take). Manual `hecho` / `descartar` controls cover actions handled outside the dashboard, and closed steps move to a collapsed **Completed** section — so the active plan shrinks as you work it (`PUT /ai/analyses/:id/steps/:index`)

#### Changed
- **Menu label `Prevención` → `Prevention`**: it was the only nav item in Spanish among Overview / Alerts / Docker / PostgreSQL / Scripts / Crontab / Logs / Servers

### [1.10.1] — 2026-07-17

#### Fixed
- **AI interpretation contradicting the action plan**: a plan step said "run docker-stats to investigate the memory trend" but the interpretation, blind to that reason, replied "todo ok" — a contradiction. The alert→script and plan→script bridges now carry the originating concern as `context`, and the interpretation prompt reconciles with it: it states whether the output confirms, rules out, or is inconclusive about that concern, and flags the tool-vs-question mismatch (a point-in-time snapshot can't confirm a trend → severity `info`, points to the trend charts) instead of a naked "ok"

### [1.10.0] — 2026-07-17

#### Added
- **AI interpretation of script output (A4)**: an "Interpretar con IA" button on any script result (live output and expanded history) sends the output to the AI module and renders an actionable verdict inline — summary, severity, key points, and a recommended action — closing the loop when the AI suggests running a diagnostic script (`POST /ai/interpret`, by execution id or inline output; output is masked and truncated before leaving the box). The AI interprets and recommends; the human decides

### [1.9.0] — 2026-07-17

#### Added
- **AI module A3 — proactive prevention**: the analysis now returns a consolidated **action plan** (steps grouped by horizon — 🔥 now / 📅 this week / 👁 watch — with dependencies between steps and a script button per step, reusing the alert→script bridge), reports **evolution** vs the previous analysis (each finding tagged worse/improved/new/persisting, fed the prior summary + finding titles as memory), and understands **maintenance context** (recent safe-reboot runs and freshly-booted servers are treated as planned maintenance, not incidents). A **model selector** in the Prevención tab lists the models the provider/virtual-key allows (`GET /ai/models`) and persists the choice server-side (`settings` table) — no `.env` edit needed; the env value stays as the default fallback

### [1.8.0] — 2026-07-17

#### Added
- **Scheduled AI analyses (A2)**: `AI_ANALYSIS_SCHEDULE` (5-field cron, e.g. `0 9,12,15,18 * * *`) runs the fleet analysis automatically on a minute-aligned loop; results land via socket in the Prevención tab (with a toast) plus a desktop notification summarizing the findings
- **Optional `ai` alerts**: with `AI_OPEN_ALERTS=true`, warning/critical AI findings open per-server alerts of type `ai` through the standard pipeline (socket, native notification, webhook), auto-resolving when a later analysis comes back clean for that server; info findings never open alerts
- Prevención tab shows the active schedule and the open-alerts flag; manual runs share the same notification pipeline

### [1.7.0] — 2026-07-17

#### Added
- **AI Analysis & Prevention module (A1)**: a new "Prevención" tab runs LLM-powered fleet analysis on demand. A compact pre-aggregated snapshot (status, active/recent alerts, 24h/7d trends from rollups, projections, PostgreSQL summary, failing scheduled scripts — never raw script outputs) is sent to a configurable provider: any **OpenAI-compatible** endpoint (LiteLLM, OpenAI, xAI/Grok, local Ollama) or the **native Anthropic API**. The model returns an executive summary and prioritized findings with concrete actions and suggested scripts (wired to the v1.6 alert→script bridge). Every analysis is persisted (`ai_analyses`) with token usage and duration; robust JSON parsing tolerates fences and prose; secrets stay in `.env` and never touch the UI. The AI recommends — it never executes anything

### [1.6.0] — 2026-07-17

#### Added
- **ANSI colors in script output**: tools like lynis, apt and docker emit terminal color codes that rendered as `[1;32m` garbage — the live output and the stored execution history now parse SGR sequences into real colors (foreground, background, bold, dim), with style state carried across streamed chunks; other control sequences are stripped
- **Alert → script bridge**: scripts can be tagged with the alert types they help diagnose or remediate (`alert_types`, editable as chips in the editor; seeds pre-tagged — disk-usage/clean-logs/docker-prune for disk & disk-eta, docker-stats for cpu/memory/flapping, certbot-renew for ssl). Every **active** alert now shows shortcut buttons to its matching scripts (red if destructive); clicking one jumps to the Scripts tab with the script **and the alert's server** preselected. Detect → diagnose → remediate without leaving the dashboard — all v1.4 guards (sudo password, typed destructive confirmation) still apply

### [1.5.1] — 2026-07-17

#### Security
- **Sudo password leaked into script output**: the password injection blindly rewrote every occurrence of the word `sudo` — including inside quoted strings like safe-reboot's final `echo "... Run: sudo shutdown -c ..."` — so the password was printed verbatim in the live output and, since v1.4, persisted in the execution history. Injection now only wraps `sudo` at command positions (start, `;`, `&`, `|`, `(`), and as defense in depth the password is masked (`••••`) in every output stream, stored execution, API response and server log. If you ran a sudo script whose command mentions "sudo" inside a string, purge old outputs: `UPDATE script_executions SET output='(redacted)' WHERE output LIKE '%| sudo -S%';`

### [1.5.0] — 2026-07-17

#### Added
- **Scheduled scripts**: any script can carry a 5-field cron `schedule` and a target-server list; a minute-aligned loop runs due scripts over SSH in parallel and persists them in the same execution history (tagged `auto`). Diagnostics stop depending on someone remembering to click them
- **`script` alert**: when a scheduled script's latest run fails on a server, an alert opens through the standard pipeline (socket, native notification, webhook) and auto-resolves on the next passing run — or within a minute of unscheduling it
- Editor gains schedule presets (hourly/6h/daily/weekly) and per-server targeting; cards show a schedule badge; cron expressions are validated on save (400 on malformed input)
- Note: scheduled runs execute without password injection — `sudo` scripts need passwordless sudo on the target servers (the editor warns about this)

### [1.4.1] — 2026-07-17

#### Fixed
- **Scripts timing out at 60 s with exit 255**: `SCRIPT_TIMEOUT` was hardcoded to 60 s, killing any longer run (system updates, security audits, prunes) while the remote command silently kept running. Default raised to 10 min and made configurable via `SCRIPT_TIMEOUT_MS`; when a timeout does hit, the output now ends with an explicit notice instead of a bare exit 255
- Docs and test fixtures now use generic example names throughout

### [1.4.0] — 2026-07-17

#### Added
- **Persistent script execution history**: every run (REST or streamed) now stores its output (last 50 KB) in `script_executions`; the Scripts tab shows a history that survives reloads, with expandable output, duration, and exit code per row (`GET /executions`, `/executions/:id`, `/executions/latest`)
- **Last-run badges on script cards**: each card shows ✓/✗, how long ago, and duration of its latest execution on the selected server — the grid doubles as a status board (e.g. spot that a check hasn't run in weeks)
- **Destructive script guard**: scripts can be flagged `destructive` (seeded for `docker-prune`, `apply-updates`, `safe-reboot`); they get a red border/badge and executing them requires typing the script id
- **Run on all servers**: execute a script on the whole fleet at once with side-by-side live output panes and per-server exit status
- **stderr coloring**: stderr streams render in amber in the live output, distinct from stdout

#### Fixed
- **Delete without confirmation**: removing a script now requires a two-step confirmation (arms for 4 s), both on the grid and in the editor
- `api.getScriptHistory` was a stub returning `[]` (tech debt from #26) — now wired to the real `/executions` endpoint

### [1.3.0] — 2026-07-17

#### Added
- **Container flapping alert**: the hourly check snapshots per-container restart counts and opens a `flapping` alert when they grow between passes (critical if OOM-killed), auto-resolving when restarts stop; first pass after a dashboard restart is a baseline — no false alarms
- **PostgreSQL replication lag alert**: `pg-replication` opens when a standby's lag exceeds `PG_REPL_LAG_ALERT_MB` (100 MB; critical at 4×), fed by the existing 5-min sampler

#### Changed
- Per-process/container detail is now stored every ~60s instead of every 15s (4× less `metrics_detail` growth); the drill-down transparently finds the nearest stored sample via the existing window search

#### Fixed
- ServerCard no longer crashes when rendering a server status shape from an older bundle (defensive defaults for the newer signal fields)

### [1.2.1] — 2026-07-16

#### Fixed
- **PostgreSQL replicas without `POSTGRES_USER`** failed with `FATAL: role "postgres" does not exist`: containers created from basebackups keep the primary's superuser (e.g. `app_admin`), so the role is now resolved by probing candidates in a single SSH call — `PG_USER_OVERRIDES` mapping → `POSTGRES_USER` → `postgres` → container-name-derived bases with `_admin`/`_user` suffix variants — and cached per container for 1 hour
- PostgreSQL panel errors now show only the meaningful `psql:`/`FATAL` line instead of the full SSH command dump
- The PostgreSQL sampler guards `pg_current_wal_lsn()` with `pg_is_in_recovery()`, so a streaming standby can no longer break the whole sample

#### Added
- `PG_USER_OVERRIDES` env var (JSON container → role) for roles auto-detection can't guess

### [1.2.0] — 2026-07-16

#### Added
- **System signals** in the 15s metrics cycle: swap usage (parsed from the existing `free -m` at zero extra cost), inode usage (`df -i /`), pending-reboot flag, and failed systemd units — surfaced as attention chips on each server card
- **New hysteresis-managed alert types**: `inodes` (critical over 90% — a disk can fill on inodes with free space left) and `systemd` (failed units, with unit names in the message)
- **SSH latency** per server, measured as the metrics round-trip (no extra command), shown next to Load Avg and colored on deviation from baseline
- **SSL certificate watch**: hourly `sudo -n certbot certificates` check with an `ssl` alert when any certificate expires within `SSL_ALERT_DAYS` (14; critical ≤ 7 days), auto-resolving after renewal; silent without passwordless sudo (no false alarms)

### [1.1.0] — 2026-07-16

#### Added
- **Persistent alert system**: alerts stored in SQLite with full lifecycle (open → acknowledge → auto-resolve), hysteresis (opens after 2 consecutive breaching samples, resolves after 4 clean ones), recovery notifications, Alerts tab with unacknowledged badge, and optional webhook (`ALERT_WEBHOOK_URL`) on every transition
- **Per-server alert thresholds** with cascading resolution (server → global → built-in defaults), editable from the UI, hot-applied without restart
- **Long-range trends**: hourly rollups kept for a year (`metrics_rollup`), range selector 1h → 90d, bounded chart payloads (`?range=` on history endpoints)
- **Predictive monitoring**: disk-full ETA per server ("≈ Nd until full" with `disk-eta` alert under 14 days) and sustained memory-climb detection via linear regression
- **Cron execution watch**: real executions parsed from syslog, per-job last run + OVERDUE badge, hourly `cron` alert for silent jobs
- **PostgreSQL history**: 5-min sampler (one JSON query per container), per-container trend charts (connections vs `max_connections`, size growth), `pg-connections` saturation alert
- **Container health**: restart counts and OOM-kill flags in the Docker panel
- Auto-refresh for Docker (30s) and PostgreSQL (60s) panels; disk included in global health; configurable backend URL (`VITE_API_URL`)

#### Fixed
- Database bloat: incremental auto_vacuum + separate short retention for per-process detail (real DB shrank from 2.3 GB to ~2 MB)
- Shared-socket listener leak on hook cleanup; silent history-fetch failures now surface in the UI
- Real exit codes recorded for failed script executions; SSH multiplexing in WebSocket script/crontab streams; periodic in-memory cache sweep
- Cron log files greped oldest-first so `tail` keeps the newest executions

#### Security
- Übersicht widget reads the API token from `~/.config/vpsguard/token` instead of hardcoding it in versioned source

### [1.0.0] — 2026-03-06

#### Added
- Real-time multi-server monitoring (CPU, memory, disk, uptime, load average) via WebSocket
- Docker container management with live CPU/RAM/Disk stats
- Container log viewer — double-click any container in detail view for inline logs with color-coded output (error/warn/info)
- Script CRUD and remote execution with live terminal streaming
- Crontab manager with presets, human-readable descriptions, and enable/disable toggle
- Server CRUD with SSH connectivity testing
- Setup Wizard for automated server provisioning (user creation, SSH keys, config)
- Trend charts with click-drag range analysis (min/avg/max), brush navigator, and peak CPU breakdown
- Alert system with configurable thresholds (CPU >80%, Memory >85%, Disk >90%)
- Bearer token authentication (HTTP + WebSocket)
- Modular backend architecture: routes, services, middleware, websocket handlers
- Modular frontend: shared socket singleton, parsers, formatters, custom hooks
- Error boundary for graceful error recovery
- SQLite database with 12 pre-loaded scripts
- Docker deployment support
- macOS Ubersicht widget (experimental)

---

## Español

### [Sin publicar]

#### Agregado
- **Alerta `reboot`**: se abre un warning cuando un servidor lleva `REBOOT_ALERT_DAYS` días esperando un reinicio (3 por defecto, `0` la apaga) y se resuelve al reiniciarlo. Hasta ahora solo se veía como chip en la tarjeta del servidor. La espera cuenta desde que apareció el aviso, así que las actualizaciones posteriores no la reinician, y las muestras de un servidor inalcanzable no abren ni cierran la alerta

### [1.13.0] — 2026-11-11

#### Agregado
- **Guardia de Tailscale: una sola alerta clara cuando el propio monitor sale de la tailnet**: los servidores se alcanzan por Tailscale, así que cuando el equipo del monitor se queda sin sesión, le caduca la llave del nodo, se detiene `tailscaled` o una ACL lo deja sin pares visibles, todas las pruebas por SSH agotan el tiempo. El monitor culpaba a los servidores y abría una alerta `offline` y una `service` por cada host sano (23 de golpe en el incidente que motivó este cambio). Cada 30 s (`TAILSCALE_CHECK_SEC`) y cada vez que falla una prueba por SSH, el backend pregunta a `tailscale status --json` si el nodo está `Running` con al menos un par en línea. Mientras no lo esté, se abre una sola alerta crítica `network` contra `monitor` que dice por qué (sin sesión, o en marcha sin pares, lo que apunta a ACLs o etiquetas), y las muestras y checks por SSH fallidos se ignoran, igual que en el periodo de gracia al despertar. Los resultados exitosos se siguen registrando y siguen cerrando alertas, y los checks `dashboard`, que prueban por la red pública, siguen reportando. `TAILSCALE_GUARD=auto` (por defecto) la activa cuando encuentra el CLI; `on`, `off` y `TAILSCALE_BIN` lo ajustan

### [1.12.2] — 2026-11-10

#### Corregido
- **Tormentas de alertas cuando la laptop del monitor se suspende**: mientras el equipo duerme, el backend queda congelado, y al despertar, del todo o unos segundos en un dark wake, la red y los masters de SSH todavía no vuelven. Todas las pruebas de esa ventana fallaban, así que una noche con la tapa cerrada podía abrir cientos de alertas `offline` y `service` contra servidores sanos. Ahora un latido detecta que el proceso estuvo congelado y, durante `WAKE_GRACE_SEC` segundos después (180 por defecto, `0` lo desactiva), las muestras sin conexión y los checks de servicio fallidos no se registran ni cuentan para abrir una alerta. Los resultados exitosos se siguen registrando y siguen cerrando alertas, así que una caída real abre su alerta al terminar el periodo de gracia
- **El monitor quedaba ciego horas sobre un servidor tras un corte de red**: el ControlMaster de SSH podía seguir arriba mientras cada sesión a través de él se colgaba. Ahora, tras 3 timeouts seguidos en el mismo servidor, se cierra el master y el siguiente comando abre una conexión nueva (#63)

### [1.12.1] — 2026-11-06

#### Corregido
- **Docker Prune podía borrar datos**: el script `docker-prune` de fábrica corría `docker system prune -af --volumes`, y un volumen cuenta como no usado cuando su stack está abajo, así que una limpieza de disco podía borrar una base de datos detenida. Ahora corre `docker system prune -af` y conserva los volúmenes. Las instalaciones existentes se migran al arrancar, salvo si el comando fue editado, en cuyo caso no se toca. El script sigue marcado como destructivo. **Si quieres el comportamiento anterior, agrega `--volumes` al comando en el panel de Scripts**
- **Alertas falsas de cron vencido por archivos desactivados**: el cron de la familia Debian ignora los archivos de `/etc/cron.d` cuyo nombre tenga algo distinto de letras, dígitos, guiones bajos y guiones, así que renombrar un archivo a `job.disabled` lo desactiva. El monitor seguía listándolos y luego alertaba que sus jobs no habían corrido. Ahora se omiten en hosts de la familia Debian; las demás distribuciones siguen listando todos los archivos

### [1.12.0] — 2026-07-22

#### Añadido
- **Checks de servicio — monitorear servicios definidos por el usuario, no solo máquinas**: un host puede estar al 12% de CPU y con disco de sobra mientras la API para la que existe devuelve 500, y todas las tarjetas siguen verdes. Hasta ahora todo watcher estaba cableado en código; los checks ahora se definen desde la UI, sin código y sin reiniciar. Cuatro tipos — **HTTP** (status esperado más aserción opcional de substring o campo JSON), **puerto TCP**, **comando shell** (exit 0 = sano, el escape universal para cualquier CLI) y **contenedor Docker / unidad systemd** — y cada check declara su punto de observación: `dashboard` sondea por la red y ve lo que ve un usuario real; una clave de servidor ejecuta el probe por el transporte SSH existente y alcanza servicios bindeados a loopback. Ninguna vista sustituye a la otra, y en una flota con firewall típica solo el entrypoint público es siquiera alcanzable desde fuera. La histéresis por check (`N` fallos consecutivos para abrir, `M` éxitos para resolver) dispara alertas `service` normales por el pipeline estándar — ciclo de vida, socket, notificación nativa, webhook y el puente alerta→script, así un servicio caído ofrece su script de remediación en un clic. El panel agrupa los checks por punto de observación con contadores por grupo y una franja de resumen de flota, y cada fila se expande a un timeline tipo status page de resultados recientes con las acciones ahí mismo. Los secretos nunca tocan la base de datos: los valores de cabeceras conservan su forma `${VAR}` y se resuelven desde el entorno del backend al momento de la petición; los cuerpos de respuesta jamás se persisten ni se emiten, solo el veredicto booleano. El análisis de IA recibe el último estado de cada check y su uptime de 24h — y un check que nunca corrió se reporta como *desconocido*, nunca como caído (`GET/POST /api/services`, `PUT/DELETE /api/services/:id`, `POST /api/services/:id/run`, `GET /api/services/:id/history`, evento de socket `check:result`, env `SERVICE_CHECK_CONCURRENCY` / `SERVICE_CHECK_KEEP_DAYS`)

#### Cambiado
- **Las alertas ganaron una columna `subject`**: la deduplicación de alertas abiertas usaba la llave `(server, type)`, así que dos checks fallando en el mismo host colisionaban — el primero abría la alerta y el segundo se tragaba en silencio, exactamente la falla que los checks de servicio existen para prevenir. `subject` acota la alerta dentro de servidor y tipo (a prueba de NULL, así que todos los tipos existentes se comportan idéntico); también destraba futuras alertas `flapping` por contenedor y `ssl` por certificado, que hoy solo pueden sostener una alerta abierta por servidor

### [1.11.2] — 2026-07-20

#### Corregido
- **Los análisis describían una flota que no existía**: los resúmenes reportaban una caída total que nunca ocurrió y calificaban de *degradación* una limpieza de disco enorme. Cuatro defectos distintos alimentaban al modelo con datos falsos, y cada uno reforzaba a los demás. (1) El caché de estado expiraba 5s antes del sondeo que lo refresca, y la ausencia de muestra se renderizaba como `unreachable` — así que ~1 de cada 3 análisis recibía una flota con todos los servidores caídos. El TTL ahora deriva del intervalo del poller, y la falta de datos reporta `online: null` ("disponibilidad desconocida") en vez de afirmar una caída. (2) Las métricas iban sin etiquetar, así que un uso de disco bajando se leía como capacidad cayendo; los campos ahora llevan su unidad (`diskPct`, `diskSlopePctPerDay`), un `diskDirection` precalculado indica mejora/empeoramiento explícitamente, y el prompt documenta el esquema. (3) `sshLatencyMs` era en realidad el round-trip del comando de métricas completo — un tiempo de trabajo normal de varios segundos se reportaba como latencia de red y desconexiones inminentes; ahora es `statusCmdMs` y el prompt lo explica. (4) La muestra le entregaba al modelo sus propias alertas `ai` previas mezcladas con las basadas en reglas, así que un solo hallazgo falso se auto-confirmaba en cada corrida; ahora van aparte como `priorAiAlerts`, marcadas como output pasado del propio modelo, no como evidencia

### [1.11.1] — 2026-07-20

#### Corregido
- **Fallos opacos de IA cuando un modelo de razonamiento agota su presupuesto o excede el timeout**: elegir un modelo de razonamiento pesado en el selector podía romper los análisis mostrando solo `This operation was aborted` (el `AbortError` crudo, justo al cumplirse el timeout) o un engañoso `No JSON object in model response` — ninguno señalaba la causa real: el modelo gasta todo su presupuesto de tokens en razonamiento interno y nunca emite respuesta. Ahora un timeout nombra el modelo y el límite alcanzado y sugiere subir `AI_TIMEOUT_MS`; una respuesta vacía cuyo presupuesto se fue en razonamiento lo dice explícitamente y apunta a `AI_MAX_TOKENS` o a un modelo más ligero. `reasoning_tokens` y `finish_reason` se propagan y se registran en cada corrida, así el estrujón se ve antes de convertirse en falla

### [1.11.0] — 2026-07-20

#### Agregado
- **Los pasos del plan de acción cierran el ciclo (A5)**: los pasos eran una foto inmutable — una vez que ejecutabas la acción sugerida, el paso se veía idéntico para siempre, sin forma de marcarlo hecho, descartarlo ni saber si funcionó. Ahora cada paso tiene un ciclo de vida (`pending → applied → verified`, más `dismissed`) persistido en la nueva tabla `ai_action_status`. Ejecutar un script desde un paso lo marca **aplicado** automáticamente; interpretar ese output adjunta el **veredicto de la IA** al paso (la interpretación ahora devuelve un `resolved: yes|no|unclear` legible por máquina, así una verificación limpia cierra el paso como **verificado** mientras una sin resolver permanece en la lista mostrando lo que dijo la IA). Los controles manuales `hecho` / `descartar` cubren lo que resuelves fuera del dashboard, y los pasos cerrados pasan a una sección **Completado** colapsada — así el plan activo se encoge conforme trabajas (`PUT /ai/analyses/:id/steps/:index`)

#### Cambiado
- **Etiqueta de menú `Prevención` → `Prevention`**: era el único ítem de navegación en español entre Overview / Alerts / Docker / PostgreSQL / Scripts / Crontab / Logs / Servers

### [1.10.1] — 2026-07-17

#### Corregido
- **La interpretación IA contradecía el plan de acción**: un paso del plan decía "corre docker-stats para investigar la tendencia de memoria" pero la interpretación, ciega a ese motivo, respondía "todo ok" — una contradicción. Los puentes alerta→script y plan→script ahora llevan el motivo original como `context`, y el prompt de interpretación reconcilia con él: indica si el output confirma, descarta o es inconcluso respecto a ese motivo, y señala el desajuste herramienta-vs-pregunta (una foto puntual no puede confirmar una tendencia → severidad `info`, apunta a las gráficas de tendencia) en vez de un "ok" pelado

### [1.10.0] — 2026-07-17

#### Agregado
- **Interpretación IA del output de scripts (A4)**: un botón "Interpretar con IA" en cualquier resultado de script (output en vivo e historial expandido) manda el output al módulo de IA y renderiza un veredicto accionable inline — resumen, severidad, puntos clave y acción recomendada — cerrando el ciclo cuando la IA sugiere correr un script de diagnóstico (`POST /ai/interpret`, por id de ejecución u output inline; el output se enmascara y trunca antes de salir del servidor). La IA interpreta y recomienda; el humano decide

### [1.9.0] — 2026-07-17

#### Agregado
- **Módulo IA A3 — prevención proactiva**: el análisis ahora devuelve un **plan de acción** consolidado (pasos agrupados por horizonte — 🔥 ahora / 📅 esta semana / 👁 monitorear — con dependencias entre pasos y un botón de script por paso, reusando el puente alertas→scripts), reporta **evolución** vs el análisis anterior (cada hallazgo etiquetado empeoró/mejoró/nuevo/persiste, alimentado con el resumen + títulos previos como memoria), y entiende **contexto de mantenimiento** (los reboots recientes de safe-reboot y servidores recién arrancados se tratan como mantenimiento planeado, no incidentes). Un **selector de modelo** en la pestaña Prevención lista los modelos que el proveedor/virtual-key permite (`GET /ai/models`) y persiste la elección en el backend (tabla `settings`) — sin editar el `.env`; el valor del env queda como default

### [1.8.0] — 2026-07-17

#### Agregado
- **Análisis IA programados (A2)**: `AI_ANALYSIS_SCHEDULE` (cron de 5 campos, p.ej. `0 9,12,15,18 * * *`) ejecuta el análisis de la flota automáticamente en un loop alineado al minuto; los resultados llegan por socket a la pestaña Prevención (con toast) más una notificación de escritorio resumiendo los hallazgos
- **Alertas `ai` opcionales**: con `AI_OPEN_ALERTS=true`, los hallazgos warning/critical abren alertas tipo `ai` por servidor vía la tubería estándar (socket, notificación nativa, webhook), con auto-resolución cuando un análisis posterior sale limpio para ese servidor; los hallazgos info nunca abren alertas
- La pestaña Prevención muestra el schedule activo y el flag de alertas; las corridas manuales comparten la misma tubería de notificación

### [1.7.0] — 2026-07-17

#### Agregado
- **Módulo de Análisis y Prevención con IA (A1)**: la nueva pestaña "Prevención" ejecuta análisis de la flota con LLM bajo demanda. Se envía un snapshot compacto pre-agregado (estado, alertas activas/recientes, tendencias 24h/7d desde rollups, proyecciones, resumen PostgreSQL, scripts programados fallando — nunca outputs crudos de scripts) a un proveedor configurable: cualquier endpoint **OpenAI-compatible** (LiteLLM, OpenAI, xAI/Grok, Ollama local) o la **API nativa de Anthropic**. El modelo devuelve un resumen ejecutivo y hallazgos priorizados con acciones concretas y scripts sugeridos (conectados al puente alertas→scripts de v1.6). Cada análisis se persiste (`ai_analyses`) con tokens y duración; el parseo JSON tolera fences y prosa; los secretos viven en `.env` y nunca pasan por la UI. La IA recomienda — nunca ejecuta nada

### [1.6.0] — 2026-07-17

#### Agregado
- **Colores ANSI en el output de scripts**: herramientas como lynis, apt y docker emiten códigos de color de terminal que se veían como basura `[1;32m` — el output en vivo y el historial almacenado ahora parsean las secuencias SGR a colores reales (texto, fondo, bold, dim), con el estado de estilo cruzando chunks del stream; otras secuencias de control se eliminan
- **Puente alertas → scripts**: los scripts pueden etiquetarse con los tipos de alerta que ayudan a diagnosticar o remediar (`alert_types`, editable como chips en el editor; seeds pre-etiquetados — disk-usage/clean-logs/docker-prune para disk y disk-eta, docker-stats para cpu/memory/flapping, certbot-renew para ssl). Cada alerta **activa** muestra ahora botones de acceso directo a sus scripts correspondientes (rojos si son destructivos); el clic salta a la pestaña Scripts con el script **y el servidor de la alerta** preseleccionados. Detectar → diagnosticar → remediar sin salir del dashboard — todas las guardas de v1.4 (password de sudo, confirmación destructiva tipeada) siguen aplicando

### [1.5.1] — 2026-07-17

#### Seguridad
- **El password de sudo se filtraba al output de scripts**: la inyección reescribía a ciegas cada ocurrencia de la palabra `sudo` — incluidas las de strings entrecomillados como el `echo "... Run: sudo shutdown -c ..."` final de safe-reboot — así que el password se imprimía literal en el output en vivo y, desde v1.4, quedaba persistido en el historial. La inyección ahora solo envuelve `sudo` en posición de comando (inicio, `;`, `&`, `|`, `(`), y como defensa en profundidad el password se enmascara (`••••`) en todo stream de output, ejecución almacenada, respuesta de API y log del servidor. Si ejecutaste un script sudo cuyo comando menciona "sudo" dentro de un string, purga los outputs viejos: `UPDATE script_executions SET output='(redacted)' WHERE output LIKE '%| sudo -S%';`

### [1.5.0] — 2026-07-17

#### Agregado
- **Scripts programados**: cualquier script puede llevar un `schedule` cron de 5 campos y una lista de servidores destino; un loop alineado al minuto ejecuta los scripts due por SSH en paralelo y los persiste en el mismo historial (etiquetados `auto`). Los diagnósticos dejan de depender de que alguien se acuerde de ejecutarlos
- **Alerta `script`**: cuando la última corrida programada de un script falla en un servidor, se abre una alerta por la tubería estándar (socket, notificación nativa, webhook) y se resuelve sola con la siguiente corrida exitosa — o al minuto de quitarle el schedule
- El editor gana presets de schedule (hourly/6h/daily/weekly) y selección de servidores destino; las cards muestran badge de schedule; las expresiones cron se validan al guardar (400 si son inválidas)
- Nota: las corridas programadas ejecutan sin inyección de contraseña — los scripts con `sudo` requieren sudo sin contraseña en los servidores destino (el editor lo advierte)

### [1.4.1] — 2026-07-17

#### Corregido
- **Scripts cortados a los 60 s con exit 255**: `SCRIPT_TIMEOUT` estaba hardcodeado en 60 s y mataba cualquier ejecución más larga (updates del sistema, auditorías de seguridad, prunes) mientras el comando remoto seguía corriendo en silencio. Default subido a 10 min y configurable vía `SCRIPT_TIMEOUT_MS`; cuando el timeout sí ocurre, el output termina con un aviso explícito en vez de un exit 255 pelado
- La documentación y los fixtures de tests ahora usan nombres de ejemplo genéricos

### [1.4.0] — 2026-07-17

#### Agregado
- **Historial persistente de ejecuciones de scripts**: cada ejecución (REST o streaming) guarda su output (últimos 50 KB) en `script_executions`; la pestaña Scripts muestra un historial que sobrevive recargas, con output expandible, duración y exit code por fila (`GET /executions`, `/executions/:id`, `/executions/latest`)
- **Badges de última ejecución en las cards**: cada card muestra ✓/✗, hace cuánto y duración de su última ejecución en el servidor seleccionado — el grid funciona como tablero de estado (p. ej. detectar que un chequeo no se corre hace semanas)
- **Guarda de scripts destructivos**: los scripts pueden marcarse `destructive` (seed para `docker-prune`, `apply-updates`, `safe-reboot`); llevan borde/badge rojo y ejecutarlos exige tipear el id del script
- **Run on all servers**: ejecuta un script en toda la flota a la vez con paneles de output en vivo lado a lado y exit status por servidor
- **Color para stderr**: los streams de stderr se pintan en ámbar en el output en vivo, distintos de stdout

#### Corregido
- **Borrado sin confirmación**: eliminar un script ahora requiere confirmación en dos pasos (armada por 4 s), tanto en el grid como en el editor
- `api.getScriptHistory` era un stub que retornaba `[]` (deuda de #26) — ahora conectado al endpoint real `/executions`

### [1.3.0] — 2026-07-17

#### Agregado
- **Alerta por flapping de containers**: el chequeo horario toma un snapshot de los conteos de reinicio por container y abre una alerta `flapping` cuando crecen entre pasadas (critical si hubo OOM-kill), con resolución automática cuando los reinicios paran; la primera pasada tras un reinicio del dashboard es baseline — sin falsas alarmas
- **Alerta por lag de replicación PostgreSQL**: `pg-replication` abre cuando el lag de un standby supera `PG_REPL_LAG_ALERT_MB` (100 MB; critical a 4×), alimentada por el muestreador existente de 5 min

#### Cambiado
- El detalle por proceso/container ahora se guarda cada ~60s en vez de cada 15s (4× menos crecimiento de `metrics_detail`); el drill-down encuentra la muestra más cercana de forma transparente vía la búsqueda por ventana existente

#### Corregido
- ServerCard ya no falla al renderizar un estado de servidor con la forma de un bundle anterior (defaults defensivos para los campos de señales nuevos)

### [1.2.1] — 2026-07-16

#### Corregido
- **Réplicas de PostgreSQL sin `POSTGRES_USER`** fallaban con `FATAL: role "postgres" does not exist`: los contenedores creados desde basebackups conservan el superusuario del primario (p.ej. `app_admin`), así que el rol ahora se resuelve probando candidatos en una sola llamada SSH — mapeo `PG_USER_OVERRIDES` → `POSTGRES_USER` → `postgres` → derivados del nombre del contenedor con variantes `_admin`/`_user` — y se cachea por contenedor durante 1 hora
- Los errores del panel PostgreSQL ahora muestran solo la línea relevante `psql:`/`FATAL` en vez del volcado completo del comando SSH
- El muestreador de PostgreSQL protege `pg_current_wal_lsn()` con `pg_is_in_recovery()`, de modo que un standby en streaming ya no rompe la muestra completa

#### Agregado
- Variable `PG_USER_OVERRIDES` (JSON contenedor → rol) para roles que la autodetección no puede adivinar

### [1.2.0] — 2026-07-16

#### Agregado
- **Señales de sistema** en el ciclo de métricas de 15s: uso de swap (parseado del `free -m` existente con costo cero), uso de inodos (`df -i /`), flag de reinicio pendiente y unidades systemd fallidas — mostrados como chips de atención en cada tarjeta de servidor
- **Nuevos tipos de alerta con histéresis**: `inodes` (critical sobre 90% — un disco puede llenarse de inodos con espacio libre) y `systemd` (unidades fallidas, con los nombres en el mensaje)
- **Latencia SSH** por servidor, medida como el round-trip de la recolección de métricas (sin comando extra), mostrada junto al Load Avg y coloreada por desviación del baseline
- **Vigilancia de certificados SSL**: chequeo horario con `sudo -n certbot certificates` y alerta `ssl` cuando algún certificado expira dentro de `SSL_ALERT_DAYS` (14; critical ≤ 7 días), con resolución automática tras renovar; silencioso sin sudo sin contraseña (sin falsas alarmas)

### [1.1.0] — 2026-07-16

#### Agregado
- **Sistema de alertas persistente**: alertas en SQLite con ciclo de vida completo (abre → reconoce → auto-resuelve), histéresis (abre tras 2 muestras consecutivas sobre umbral, resuelve tras 4 limpias), notificaciones de recuperación, pestaña Alerts con badge de no-reconocidas, y webhook opcional (`ALERT_WEBHOOK_URL`) en cada transición
- **Umbrales de alerta por servidor** con resolución en cascada (servidor → global → defaults), editables desde la UI, aplicados en caliente sin reiniciar
- **Tendencias largas**: rollups horarios conservados un año (`metrics_rollup`), selector de rango 1h → 90d, payloads de gráfica acotados (`?range=` en los endpoints de historial)
- **Monitoreo predictivo**: ETA de disco lleno por servidor ("≈ Nd until full" con alerta `disk-eta` bajo 14 días) y detección de subida sostenida de memoria vía regresión lineal
- **Vigilancia de ejecución de crons**: ejecuciones reales parseadas de syslog, última corrida + badge OVERDUE por job, alerta horaria `cron` para jobs silenciosos
- **Histórico de PostgreSQL**: muestreador cada 5 min (una query JSON por container), gráficas de tendencia por container (conexiones vs `max_connections`, crecimiento de tamaño), alerta `pg-connections` por saturación
- **Salud de containers**: conteo de reinicios y flags de OOM-kill en el panel Docker
- Auto-refresh en paneles Docker (30s) y PostgreSQL (60s); disco incluido en la salud global; URL del backend configurable (`VITE_API_URL`)

#### Corregido
- Crecimiento sin control de la base de datos: auto_vacuum incremental + retención corta separada para el detalle por proceso (la BD real pasó de 2.3 GB a ~2 MB)
- Fuga de listeners del socket compartido en el cleanup de hooks; los fallos silenciosos al cargar historial ahora se muestran en la UI
- Exit codes reales registrados en ejecuciones fallidas de scripts; multiplexing SSH en los streams de scripts/crontab por WebSocket; barrido periódico del caché en memoria
- Archivos de log de cron grepeados del más viejo al más nuevo para que `tail` conserve las ejecuciones recientes

#### Seguridad
- El widget de Übersicht lee el token de API desde `~/.config/vpsguard/token` en vez de tenerlo hardcodeado en el código versionado

### [1.0.0] — 2026-03-06

#### Agregado
- Monitoreo multi-servidor en tiempo real (CPU, memoria, disco, uptime, load average) via WebSocket
- Gestion de containers Docker con estadisticas en vivo de CPU/RAM/Disco
- Visor de logs de containers — doble-click en cualquier container en la vista de detalle para ver logs inline con colores por nivel (error/warn/info)
- CRUD de scripts y ejecucion remota con streaming de terminal en vivo
- Gestor de crontab con presets, descripciones legibles y toggle de activar/desactivar
- CRUD de servidores con prueba de conectividad SSH
- Setup Wizard para provisionamiento automatico de servidores (creacion de usuario, claves SSH, config)
- Graficas de tendencia con analisis de rango por click-drag (min/avg/max), brush navigator y breakdown en pico de CPU
- Sistema de alertas con umbrales configurables (CPU >80%, Memoria >85%, Disco >90%)
- Autenticacion por Bearer token (HTTP + WebSocket)
- Arquitectura modular del backend: routes, services, middleware, websocket handlers
- Frontend modular: socket singleton compartido, parsers, formateadores, hooks personalizados
- Error boundary para recuperacion elegante de errores
- Base de datos SQLite con 12 scripts pre-cargados
- Soporte para despliegue con Docker
- Widget macOS Ubersicht (experimental)

---

**Built by [Einventiva](https://einventiva.com)**
