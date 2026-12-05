#!/usr/bin/env python3
import os, re
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SRC_API = os.path.join(ROOT, "src/app/api")
DST = os.path.join(ROOT, "backend/src/ported")
SKIP_PREFIXES = ("auth/",)
SKIP_EXACT = {
  "leads/route.ts",
  "leads/bulk/route.ts",
  "leads/[id]/route.ts",
  "leads/[id]/notes/route.ts",
  "leads/[id]/recent/route.ts",
  "leads/[id]/calls/route.ts",
}
REPLACEMENTS = [
  (r"from\\s+\"next/server\"", "from \"@/shared/http/next-response\""),
  (r"from\\s+\"@/server/auth/access\"", "from \"@/shared/auth/access-next\""),
  (r"from\\s+\"@/server/auth/rate-limit\"", "from \"@/shared/auth/rate-limit-web\""),
  (r"from\\s+\"@/lib/db\"", "from \"@/infrastructure/db/connection\""),
  (r"from\\s+\"@/lib/models/([^^\"]+)\"", r"from \"@/infrastructure/db/models/\\1\""),
  (r"from\\s+\"@/lib/session\"", "from \"@/shared/auth/session\""),
  (r"from\\s+\"@/lib/session-messages\"", "from \"@/shared/auth/session-messages\""),
  (r"from\\s+\"@/lib/password\"", "from \"@/shared/auth/password\""),
  (r"from\\s+\"@/lib/events\"", "from \"@/shared/events/event-bus\""),
  (r"from\\s+\"@/lib/plivo-service\"", "from \"@/infrastructure/providers/plivo.provider\""),
  (r"from\\s+\"@/lib/email-service\"", "from \"@/infrastructure/providers/email.provider\""),
  (r"from\\s+\"@/lib/llm\"", "from \"@/infrastructure/providers/llm.provider\""),
  (r"from\\s+\"@/lib/listen-token\"", "from \"@/shared/lib/listen-token\""),
  (r"from\\s+\"@/lib/([^^\"]+)\"", r"from \"@/shared/lib/\\1\""),
  (r"from\\s+\"@/server/services/([^^\"]+)\"", r"from \"@/services/\\1\""),
]
def rewrite(code):
  for pat, rep in REPLACEMENTS:
    code = re.sub(pat, rep, code)
  code = code.replace("path.join(process.cwd(), \\\"public\\\", \\\"uploads\\\")", "path.join(process.cwd(), \\\"..\\\", \\\"public\\\", \\\"uploads\\\")")
  return code
copied = 0
for dirpath, _, files in os.walk(SRC_API):
  for f in files:
    if f != "route.ts": continue
    rel = os.path.relpath(os.path.join(dirpath, f), SRC_API)
    if any(rel.startswith(p) for p in SKIP_PREFIXES): continue
    if rel in SKIP_EXACT: continue
    src = os.path.join(SRC_API, rel)
    dst = os.path.join(DST, rel)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, "w").write(rewrite(open(src).read()))
    copied += 1
print(f"ported {copied} routes into backend/src/ported")
