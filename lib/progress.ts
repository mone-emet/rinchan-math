import { neon } from "@neondatabase/serverless";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import seedProgressJson from "./restored-progress.json";

export type StoredProgress = {
  total: number;
  correct: number;
  unscored: number;
  streak: number;
  lastStudyDate: string;
  weekly: Record<string, number>;
  units: Record<string, { correct: number; total: number }>;
  daily: Record<
    string,
    {
      questions: number;
      correct: number;
      seconds: number;
      correctUnknown?: boolean;
      timeUnknown?: boolean;
      dailyGoalCompleted?: boolean;
    }
  >;
};

const PROGRESS_ROW_ID = "rinchan";
const REDIS_PROGRESS_KEY = "rinchan-math:progress:rinchan";
const MAX_CAS_ATTEMPTS = 5;

const CAS_SCRIPT = `
local current = redis.call("GET", KEYS[1])
if ARGV[1] == "missing" then
  if current ~= false then return 0 end
elseif current ~= ARGV[2] then
  return 0
end
redis.call("SET", KEYS[1], ARGV[3])
return 1
`;

export function asProgress(value: unknown): StoredProgress {
  const item = value && typeof value === "object" ? (value as Partial<StoredProgress>) : {};
  return {
    total: Number(item.total) || 0,
    correct: Number(item.correct) || 0,
    unscored: Number(item.unscored) || 0,
    streak: Number(item.streak) || 0,
    lastStudyDate: typeof item.lastStudyDate === "string" ? item.lastStudyDate : "",
    weekly: item.weekly && typeof item.weekly === "object" ? item.weekly : {},
    units: item.units && typeof item.units === "object" ? item.units : {},
    daily: item.daily && typeof item.daily === "object" ? item.daily : {},
  };
}

const SEED_PROGRESS: StoredProgress = asProgress(seedProgressJson);

export function mergeStoredProgress(...values: unknown[]): StoredProgress {
  return values.reduce<StoredProgress>((merged, value) => {
    const next = asProgress(value);
    Object.entries(next.weekly).forEach(([key, count]) => {
      merged.weekly[key] = Math.max(merged.weekly[key] ?? 0, Number(count) || 0);
    });
    Object.entries(next.units).forEach(([key, stats]) => {
      const saved = merged.units[key] ?? { correct: 0, total: 0 };
      merged.units[key] = {
        correct: Math.max(saved.correct, Number(stats?.correct) || 0),
        total: Math.max(saved.total, Number(stats?.total) || 0),
      };
    });
    Object.entries(next.daily).forEach(([key, stats]) => {
      const saved = merged.daily[key] ?? { questions: 0, correct: 0, seconds: 0 };
      merged.daily[key] = {
        questions: Math.max(saved.questions, Number(stats?.questions) || 0),
        correct: Math.max(saved.correct, Number(stats?.correct) || 0),
        seconds: Math.max(saved.seconds, Number(stats?.seconds) || 0),
        correctUnknown: Boolean(saved.correctUnknown || stats?.correctUnknown),
        timeUnknown: Boolean(saved.timeUnknown || stats?.timeUnknown),
        dailyGoalCompleted: Boolean(saved.dailyGoalCompleted || stats?.dailyGoalCompleted),
      };
    });
    merged.total = Math.max(merged.total, next.total);
    merged.correct = Math.max(merged.correct, next.correct);
    merged.unscored = Math.max(merged.unscored, next.unscored);
    merged.streak = Math.max(merged.streak, next.streak);
    merged.lastStudyDate = merged.lastStudyDate > next.lastStudyDate ? merged.lastStudyDate : next.lastStudyDate;
    return merged;
  }, asProgress(null));
}

function getDatabaseUrl(): string | null {
  return process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? null;
}

function getRedisConfig(): { url: string; token: string } | null {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

async function redisCommand<T>(config: { url: string; token: string }, command: string[]): Promise<T> {
  const response = await fetch(config.url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Redis request failed (${response.status})`);
  const data = (await response.json()) as { result?: T; error?: string };
  if (data.error) throw new Error(`Redis error: ${data.error}`);
  return data.result as T;
}

async function ensurePostgresTable(sql: ReturnType<typeof neon<false, false>>) {
  await sql`
    CREATE TABLE IF NOT EXISTS learning_progress (
      id TEXT PRIMARY KEY NOT NULL,
      payload TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    INSERT INTO learning_progress (id, payload)
    VALUES (${PROGRESS_ROW_ID}, ${JSON.stringify(SEED_PROGRESS)})
    ON CONFLICT (id) DO NOTHING
  `;
}

async function readPostgresProgress(databaseUrl: string): Promise<{ progress: StoredProgress; updatedAt: string | null }> {
  const sql = neon(databaseUrl);
  await ensurePostgresTable(sql);
  const rows = (await sql`
    SELECT payload, updated_at
    FROM learning_progress
    WHERE id = ${PROGRESS_ROW_ID}
    LIMIT 1
  `) as Array<{ payload: string; updated_at: string | Date }>;
  const existing = rows[0];
  const progress = mergeStoredProgress(SEED_PROGRESS, existing ? JSON.parse(existing.payload) : null);
  const updatedAt = existing?.updated_at
    ? new Date(existing.updated_at).toISOString()
    : null;
  return { progress, updatedAt };
}

async function writePostgresProgress(databaseUrl: string, incoming: unknown): Promise<void> {
  const sql = neon(databaseUrl);
  await ensurePostgresTable(sql);

  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
    const rows = (await sql`
      SELECT payload
      FROM learning_progress
      WHERE id = ${PROGRESS_ROW_ID}
      LIMIT 1
    `) as Array<{ payload: string }>;

    const currentPayload = rows[0]?.payload ?? null;
    const nextProgress = mergeStoredProgress(
      SEED_PROGRESS,
      currentPayload ? JSON.parse(currentPayload) : null,
      incoming,
    );
    const nextPayload = JSON.stringify(nextProgress);

    if (currentPayload === null) {
      const inserted = (await sql`
        INSERT INTO learning_progress (id, payload, updated_at)
        VALUES (${PROGRESS_ROW_ID}, ${nextPayload}, NOW())
        ON CONFLICT (id) DO NOTHING
        RETURNING id
      `) as Array<{ id: string }>;
      if (inserted.length > 0) return;
      continue;
    }

    const updated = (await sql`
      UPDATE learning_progress
      SET payload = ${nextPayload}, updated_at = NOW()
      WHERE id = ${PROGRESS_ROW_ID} AND payload = ${currentPayload}
      RETURNING id
    `) as Array<{ id: string }>;
    if (updated.length > 0) return;
  }

  throw new Error("記録の保存が競合しました。もう一度お試しください");
}

type RedisEnvelope = {
  progress: StoredProgress;
  updatedAt: string;
};

function parseRedisEnvelope(raw: string | null): { progress: StoredProgress | null; updatedAt: string | null } {
  if (!raw) return { progress: null, updatedAt: null };
  const parsed = JSON.parse(raw) as Partial<RedisEnvelope> & Partial<StoredProgress>;
  if (parsed && typeof parsed === "object" && "progress" in parsed && parsed.progress) {
    return {
      progress: asProgress(parsed.progress),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  }
  return { progress: asProgress(parsed), updatedAt: null };
}

async function readRedisProgress(config: { url: string; token: string }): Promise<{ progress: StoredProgress; updatedAt: string | null }> {
  const raw = await redisCommand<string | null>(config, ["GET", REDIS_PROGRESS_KEY]);
  if (!raw) {
    const initial: RedisEnvelope = {
      progress: SEED_PROGRESS,
      updatedAt: new Date().toISOString(),
    };
    await redisCommand<number>(config, ["EVAL", CAS_SCRIPT, "1", REDIS_PROGRESS_KEY, "missing", "", JSON.stringify(initial)]);
    return initial;
  }
  const parsed = parseRedisEnvelope(raw);
  return {
    progress: mergeStoredProgress(SEED_PROGRESS, parsed.progress),
    updatedAt: parsed.updatedAt,
  };
}

async function writeRedisProgress(config: { url: string; token: string }, incoming: unknown): Promise<void> {
  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt += 1) {
    const currentRaw = await redisCommand<string | null>(config, ["GET", REDIS_PROGRESS_KEY]);
    const parsed = parseRedisEnvelope(currentRaw);
    const nextProgress = mergeStoredProgress(SEED_PROGRESS, parsed.progress, incoming);
    const envelope: RedisEnvelope = {
      progress: nextProgress,
      updatedAt: new Date().toISOString(),
    };
    const ok = await redisCommand<number>(config, [
      "EVAL",
      CAS_SCRIPT,
      "1",
      REDIS_PROGRESS_KEY,
      currentRaw === null ? "missing" : "present",
      currentRaw ?? "",
      JSON.stringify(envelope),
    ]);
    if (ok === 1) return;
  }
  throw new Error("記録の保存が競合しました。もう一度お試しください");
}

function getLocalDevFilePath() {
  return join(process.cwd(), ".local-data", "rinchan-progress.json");
}

async function readLocalDevProgress(): Promise<{ progress: StoredProgress; updatedAt: string | null }> {
  const filePath = getLocalDevFilePath();
  try {
    const raw = await readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as { progress?: unknown; updatedAt?: string };
    return {
      progress: mergeStoredProgress(SEED_PROGRESS, parsed.progress ?? parsed),
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch {
    const initial = { progress: SEED_PROGRESS, updatedAt: new Date().toISOString() };
    await mkdir(join(process.cwd(), ".local-data"), { recursive: true });
    await writeFile(filePath, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
}

async function writeLocalDevProgress(incoming: unknown): Promise<void> {
  const current = await readLocalDevProgress();
  const next = {
    progress: mergeStoredProgress(SEED_PROGRESS, current.progress, incoming),
    updatedAt: new Date().toISOString(),
  };
  await mkdir(join(process.cwd(), ".local-data"), { recursive: true });
  await writeFile(getLocalDevFilePath(), JSON.stringify(next, null, 2), "utf8");
}

export async function readProgress(): Promise<{ progress: StoredProgress; updatedAt: string | null }> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) return readPostgresProgress(databaseUrl);

  const redis = getRedisConfig();
  if (redis) return readRedisProgress(redis);

  if (process.env.NODE_ENV === "production") {
    throw new Error("学習記録データベース（DATABASE_URL または KV_REST_API_URL）が設定されていません");
  }
  return readLocalDevProgress();
}

export async function writeProgress(incoming: unknown): Promise<void> {
  const databaseUrl = getDatabaseUrl();
  if (databaseUrl) return writePostgresProgress(databaseUrl, incoming);

  const redis = getRedisConfig();
  if (redis) return writeRedisProgress(redis, incoming);

  if (process.env.NODE_ENV === "production") {
    throw new Error("学習記録データベース（DATABASE_URL または KV_REST_API_URL）が設定されていません");
  }
  return writeLocalDevProgress(incoming);
}
