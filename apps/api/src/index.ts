import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { paths } from "@edu/shared";
import { canActForSchool, requireRole, requireUser, type AuthVars } from "./auth";
import { createStorage } from "./storage";
import { admin } from "./admin";
import { roster } from "./roster";

const storage = createStorage();
const app = new Hono<AuthVars>();

app.use(
  "*",
  cors({
    origin: (process.env.ALLOWED_ORIGINS ?? "http://localhost:5173").split(","),
    allowHeaders: ["Authorization", "Content-Type"],
    allowMethods: ["GET", "POST", "OPTIONS"],
  }),
);

app.get("/health", (c) => c.json({ ok: true }));
app.route("/admin", admin);
app.route("/roster", roster);

const SignUploadBody = z.object({
  type: z.enum(["attendance", "results", "roster"]),
  schoolId: z.string().min(1),
  submissionId: z.string().uuid(),
  index: z.number().int().min(0).max(20),
  contentType: z.literal("image/jpeg"),
});

app.post("/uploads/sign", requireUser, requireRole("teacher", "principal", "school_admin", "platform_admin"), async (c) => {
  const parsed = SignUploadBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) {
    return c.json({ error: "Invalid request", issues: parsed.error.issues }, 400);
  }
  const { type, schoolId, submissionId, index, contentType } = parsed.data;

    if (!canActForSchool(c.get("user"), schoolId)) {
    return c.json({ error: "You can only upload for your own school" }, 403);
  }
  const path = paths.rawImage(type, schoolId, lagosDate(), submissionId, index);
  const url = await storage.createUploadUrl("rawImages", path, contentType);
  return c.json({ url, path });
});

// Today's date in Nigeria, as YYYY-MM-DD.
function lagosDate(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port });
console.log(`API running on http://localhost:${port}`);