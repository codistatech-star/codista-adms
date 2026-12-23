export type Env = {
  DB: D1Database;
  ADMS_SHARED_SECRET: string;
  ADMIN_INGEST_URL: string;
};

function adminBase(env: Env): string {
  return env.ADMIN_INGEST_URL.replace(/\/$/, "");
}

export async function postAdmin(
  env: Env,
  path: string,
  body: unknown,
): Promise<{ ok: boolean; status: number; text: string }> {
  const response = await fetch(`${adminBase(env)}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.ADMS_SHARED_SECRET}`,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return { ok: response.ok, status: response.status, text };
}

export function requireSharedSecret(request: Request, env: Env): boolean {
  const header = request.headers.get("authorization") ?? "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const alt = request.headers.get("x-adms-secret")?.trim() ?? "";
  const provided = bearer || alt;
  return Boolean(env.ADMS_SHARED_SECRET) && provided === env.ADMS_SHARED_SECRET;
}
