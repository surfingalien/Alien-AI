import "dotenv/config";

import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";

import { openDb } from "./db";
import { Core } from "./core";
import {
  bookingUpdateTool,
  bookingConfirmTool,
  createAppTool
} from "./tools";

const app = new Hono();

app.use("*", cors());

const db = openDb();

const core = new Core();

core.registerTool(bookingUpdateTool);
core.registerTool(bookingConfirmTool);
core.registerTool(createAppTool);

function loadMemory(userId: string) {
  const rows = db
    .prepare(
      `
      SELECT content
      FROM memories
      WHERE user_id = ?
      ORDER BY pinned DESC, created_at DESC
      LIMIT 25
    `
    )
    .all(userId) as Array<{ content: string }>;

  return rows.map((row) => row.content);
}

function commitMemory(userId: string, writes: any[]) {
  const insert = db.prepare(`
    INSERT INTO memories (
      id,
      user_id,
      kind,
      content,
      confidence,
      source
    ) VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const write of writes) {
    insert.run(
      nanoid(),
      userId,
      write.kind,
      write.content,
      write.confidence,
      write.source
    );
  }
}

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    core: "SurfingAlien Core",
    status: "online"
  });
});

app.post("/api/chat", async (c) => {
  const body = await c.req.json();

  const ctx = {
    sessionId: body.sessionId ?? "session_local",
    userId: body.userId ?? "user_local",
    memory: loadMemory(body.userId ?? "user_local")
  };

  const output = await core.run(body, ctx);

  if (output.memoryWrites?.length) {
    commitMemory(ctx.userId, output.memoryWrites);
  }

  return c.json(output);
});

app.get("/api/memory/:userId", (c) => {
  const userId = c.req.param("userId");

  const rows = db
    .prepare(
      `
      SELECT
        id,
        kind,
        content,
        confidence,
        created_at,
        pinned
      FROM memories
      WHERE user_id = ?
      ORDER BY pinned DESC, created_at DESC
      LIMIT 120
    `
    )
    .all(userId);

  return c.json(rows);
});

app.delete("/api/memory/:id", (c) => {
  const id = c.req.param("id");

  db.prepare(
    `
    DELETE FROM memories
    WHERE id = ?
  `
  ).run(id);

  return c.json({
    ok: true
  });
});

app.post("/api/memory/:id/correct", async (c) => {
  const id = c.req.param("id");

  const body = await c.req.json().catch(() => ({}));

  const content = String(body.content ?? "").trim();

  if (!content) {
    return c.json(
      {
        ok: false,
        error: "Correction content is required."
      },
      400
    );
  }

  db.prepare(
    `
    UPDATE memories
    SET content = ?, confidence = 0.95
    WHERE id = ?
  `
  ).run(content, id);

  return c.json({
    ok: true
  });
});

app.post("/api/memory/:id/pin", (c) => {
  const id = c.req.param("id");

  db.prepare(
    `
    UPDATE memories
    SET pinned = CASE
      WHEN pinned IS NULL THEN 1
      ELSE 1 - pinned
    END
    WHERE id = ?
  `
  ).run(id);

  return c.json({
    ok: true
  });
});

const distDir = path.join(process.cwd(), "dist");

if (fs.existsSync(distDir)) {
  app.use("/*", serveStatic({ root: "./dist" }));

  app.get("*", (c) => {
    if (c.req.path.startsWith("/api")) {
      return c.notFound();
    }

    const indexHtml = fs.readFileSync(
      path.join(distDir, "index.html"),
      "utf-8"
    );

    return c.html(indexHtml);
  });

  console.log("Serving production frontend from ./dist");
}

serve({
  fetch: app.fetch,
  port: Number(process.env.PORT ?? 8787)
});

console.log("SurfingAlien Core online at http://localhost:8787");
