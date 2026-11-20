# AI worker verification

Status: **bounded real inference, synthetic English ASR and the 35-check queue/approval regression pass**.

The existing cloud job queue and local Ollama/faster-whisper architecture were retained. Source implements authenticated worker APIs, lease tokens, atomic claiming, retries and human-reviewed result paths. No replacement AI platform was introduced.

The initial default-port health check was unavailable. Further inspection found installed Ollama and cached models. A task-only hidden daemon on `127.0.0.1:11435` used the existing `qwen3.5:4b` with cloud disabled and no downloads. Real JSON inference passed in 15.434 seconds. The changed ASR engine processed a locally generated 9.65-second English WAV offline using cached small/int8/CPU in 13.928 seconds, preserved Unicode currency output and left no temporary audio. Seven engine assertions passed. This is one synthetic English sample, not Hindi/Hinglish human-call accuracy.

A real isolated lead-summary queue run passed 35 assertions: real login/job creation, actor/request idempotency isolation, authoritative lead context, role isolation, claim, lease expiry/reclaim fencing, heartbeat, actual model task and completion. Inference did not automatically mutate notes or sales status. Explicit founder review/edit/save is bound to the completed job's original lead. Concurrent approval creates one note and one audit event; repeated identical approval returns that note, conflicting text is rejected, and a browser-supplied target lead cannot redirect the note. The UI save uses this route and displays failures truthfully; its complete generation/review journey still needs dedicated browser acceptance.

Worker machine authentication now requires explicit configuration in all environments; the known development fallback is removed. Audio uses native HTTPS with connection-time public-IP checks, no redirects, bounded streaming/deadline and no arbitrary filesystem-path fallback. Test fixtures require an explicit non-production flag. Python is launched in UTF-8 mode. Thirty-nine security assertions use mocked DNS/HTTPS and make no network/database/model calls.

Evidence: `Evidence/2026-11-20/Local-AI/` and `AI-Queue/`. The production AI table remains absent/unmodified; its SQL upgrade was rehearsed only in an empty isolated branch.

Remaining acceptance: full daemon offline/restart recovery, approved non-private multilingual audio, call-summary evidence accuracy/correction/human approval, and final browser review/save. Mocked output is not ASR accuracy evidence. CRM, attendance and payroll must remain usable when the worker is offline.
