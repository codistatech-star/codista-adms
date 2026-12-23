export function normalizeIclockAction(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  const iclockIndex = parts.findIndex((part) => part.toLowerCase() === "iclock");
  const raw = (iclockIndex >= 0 ? parts[iclockIndex + 1] : parts[0]) ?? "";
  return raw.toLowerCase().replace(/\.aspx$/i, "");
}

export function queryToObject(url: URL): Record<string, string> {
  const result: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    result[key] = value;
  });
  return result;
}

export function serialFromQuery(query: Record<string, string>): string {
  return (query.SN ?? query.sn ?? "").trim();
}

export function buildAdmsHandshake(serialNumber: string): string {
  const sn = serialNumber.trim() || "UNKNOWN";
  return [
    `GET OPTION FROM: ${sn}`,
    "ATTLOGStamp=None",
    "OPERLOGStamp=None",
    "ATTPHOTOStamp=None",
    "ErrorDelay=30",
    "Delay=10",
    "TransTimes=00:00;14:05",
    "TransInterval=1",
    "TransFlag=TransData AttLog OpLog EnrollUser",
    "TimeZone=5.5",
    "Realtime=1",
    "Encrypt=None",
    "ServerVer=2.4.1",
  ].join("\n");
}

export function countAdmsRecords(body: string): number {
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean).length;
}

export function plainText(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export type AttlogPunch = {
  biometricId: string;
  punchedAt: string;
  status: string;
  verifyType: string;
};

export function parseAttlog(body: string): AttlogPunch[] {
  const punches: AttlogPunch[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split("\t");
    const biometricId = (parts[0] ?? "").trim();
    const punchedAt = (parts[1] ?? "").trim();
    if (!biometricId || !punchedAt) continue;
    punches.push({
      biometricId,
      punchedAt,
      status: (parts[2] ?? "").trim(),
      verifyType: (parts[3] ?? "").trim(),
    });
  }
  return punches;
}

export type OperlogUser = {
  pin: string;
  name: string;
  card: string;
  cardReported: boolean;
  raw: string;
};

function fieldValue(fields: Record<string, string>, name: string) {
  const key = Object.keys(fields).find((item) => item.toLowerCase() === name.toLowerCase());
  return key ? fields[key] : undefined;
}

export function parseOperlogUsers(body: string): OperlogUser[] {
  const users: OperlogUser[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    const upper = line.toUpperCase();
    if (!upper.startsWith("USER ") && !/(?:^|[\t ])PIN=/i.test(line)) continue;
    if (upper.startsWith("OPLOG") || upper.startsWith("FP ") || upper.startsWith("FACE ")) continue;
    const fields = parseTabFields(upper.startsWith("USER ") ? line.slice(5) : line);
    const pin = (fieldValue(fields, "PIN") ?? "").trim();
    if (!pin) continue;
    const cardValue = fieldValue(fields, "Card");
    users.push({
      pin,
      name: (fieldValue(fields, "Name") ?? "").trim(),
      card: (cardValue ?? "").trim(),
      cardReported: cardValue !== undefined,
      raw: line,
    });
  }
  return users;
}

export function parseTabFields(record: string): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const part of record.split("\t")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    fields[part.slice(0, idx)] = part.slice(idx + 1);
  }
  return fields;
}

export type DeviceCmdResult = {
  cmdId: number;
  returnCode: number;
  cmd: string;
};

export function parseDeviceCmd(body: string): DeviceCmdResult[] {
  const results: DeviceCmdResult[] = [];
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const params = new URLSearchParams(line.replace(/&amp;/g, "&"));
    const cmdId = Number(params.get("ID") ?? params.get("id"));
    const returnCode = Number(params.get("Return") ?? params.get("return"));
    const cmd = (params.get("CMD") ?? params.get("cmd") ?? "").trim();
    if (!Number.isFinite(cmdId)) continue;
    results.push({
      cmdId,
      returnCode: Number.isFinite(returnCode) ? returnCode : -1,
      cmd,
    });
  }
  return results;
}

export function parseFirmware(info: string | undefined): string | null {
  if (!info) return null;
  const first = info.split(",")[0]?.trim();
  return first || null;
}

export function sanitizeUserField(value: string): string {
  return value.replace(/[\t\r\n]/g, " ").trim();
}
