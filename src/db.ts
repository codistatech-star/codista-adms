const LAST_SEEN_THROTTLE_MS = 60_000;

export type DeviceRow = {
  serial: string;
  active: number;
  last_seen_at: string | null;
  firmware: string | null;
  next_cmd_id: number;
};

export type CommandRow = {
  id: number;
  serial: string;
  cmd_id: number;
  payload: string;
  status: string;
  return_code: number | null;
  cmd_name: string | null;
};

export async function getDevice(db: D1Database, serial: string) {
  return db
    .prepare("SELECT serial, active, last_seen_at, firmware, next_cmd_id FROM devices WHERE serial = ?")
    .bind(serial)
    .first<DeviceRow>();
}

export async function upsertDevice(
  db: D1Database,
  input: { serial: string; active: boolean },
) {
  await db
    .prepare(
      `INSERT INTO devices (serial, active, next_cmd_id)
       VALUES (?, ?, 1)
       ON CONFLICT(serial) DO UPDATE SET active = excluded.active`,
    )
    .bind(input.serial, input.active ? 1 : 0)
    .run();
}

export async function touchDevice(
  db: D1Database,
  serial: string,
  firmware?: string | null,
) {
  const now = new Date();
  const existing = await getDevice(db, serial);
  if (!existing) return;

  const last = existing.last_seen_at ? Date.parse(existing.last_seen_at) : 0;
  const shouldTouch = !last || now.getTime() - last >= LAST_SEEN_THROTTLE_MS;
  const nextFirmware = firmware?.trim() || existing.firmware;

  if (!shouldTouch && nextFirmware === existing.firmware) return;

  await db
    .prepare("UPDATE devices SET last_seen_at = ?, firmware = ? WHERE serial = ?")
    .bind(shouldTouch ? now.toISOString() : existing.last_seen_at, nextFirmware, serial)
    .run();
}

export async function enqueueCommand(db: D1Database, serial: string, payload: string) {
  const device = await getDevice(db, serial);
  if (!device) throw new Error("Device not registered");

  const cmdId = device.next_cmd_id;
  const createdAt = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `INSERT INTO commands (serial, cmd_id, payload, status, created_at)
         VALUES (?, ?, ?, 'PENDING', ?)`,
      )
      .bind(serial, cmdId, payload, createdAt),
    db.prepare("UPDATE devices SET next_cmd_id = ? WHERE serial = ?").bind(cmdId + 1, serial),
  ]);
  return cmdId;
}

export async function takeNextCommand(db: D1Database, serial: string) {
  const pending = await db
    .prepare(
      `SELECT id, serial, cmd_id, payload, status, return_code, cmd_name
       FROM commands
       WHERE serial = ? AND status = 'PENDING'
       ORDER BY cmd_id ASC
       LIMIT 1`,
    )
    .bind(serial)
    .first<CommandRow>();
  if (!pending) return null;

  await db
    .prepare("UPDATE commands SET status = 'SENT', sent_at = ? WHERE id = ? AND status = 'PENDING'")
    .bind(new Date().toISOString(), pending.id)
    .run();
  return pending;
}

export async function finishCommand(
  db: D1Database,
  serial: string,
  cmdId: number,
  returnCode: number,
  cmdName: string,
) {
  await db
    .prepare(
      `UPDATE commands
       SET status = ?, return_code = ?, cmd_name = ?, finished_at = ?
       WHERE serial = ? AND cmd_id = ?`,
    )
    .bind(returnCode === 0 ? "CONFIRMED" : "FAILED", returnCode, cmdName, new Date().toISOString(), serial, cmdId)
    .run();
}
