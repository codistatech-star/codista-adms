import { postAdmin, requireSharedSecret, type Env } from "./admin";
import {
  enqueueCommand,
  finishCommand,
  getDevice,
  takeNextCommand,
  touchDevice,
  upsertDevice,
} from "./db";
import {
  buildAdmsHandshake,
  countAdmsRecords,
  normalizeIclockAction,
  parseAttlog,
  parseDeviceCmd,
  parseFirmware,
  parseOperlogUsers,
  plainText,
  queryToObject,
  serialFromQuery,
} from "./protocol";

async function readBody(request: Request): Promise<string> {
  if (request.method === "GET" || request.method === "HEAD") return "";
  return request.text();
}

async function handleIclock(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const action = normalizeIclockAction(url.pathname);
  const query = queryToObject(url);
  const serial = serialFromQuery(query);
  const body = await readBody(request);
  const method = request.method.toUpperCase();
  const device = serial ? await getDevice(env.DB, serial) : null;
  const allowed = Boolean(device && device.active === 1);

  if (method === "GET" && (action === "cdata" || action === "")) {
    if (allowed) await touchDevice(env.DB, serial, parseFirmware(query.INFO));
    return plainText(buildAdmsHandshake(serial));
  }

  if (method === "GET" && action === "getrequest") {
    if (!allowed) return plainText("OK");
    await touchDevice(env.DB, serial, parseFirmware(query.INFO));
    const command = await takeNextCommand(env.DB, serial);
    if (!command) return plainText("OK");
    try {
      await postAdmin(env, "/api/adms/command-sent", {
        serialNumber: serial,
        cmdId: command.cmd_id,
      });
    } catch {
      // Device delivery must continue even if Admin status notify fails.
    }
    return plainText(`C:${command.cmd_id}:${command.payload}`);
  }

  if (method === "POST" && action === "cdata") {
    const table = (query.table ?? "").toUpperCase();
    const count = countAdmsRecords(body);

    if (!allowed) {
      return plainText(count > 0 ? `OK: ${count}` : "OK");
    }

    await touchDevice(env.DB, serial);

    if (table === "ATTLOG") {
      const punches = parseAttlog(body);
      for (const punch of punches) {
        const result = await postAdmin(env, "/api/adms/ingest", {
          serialNumber: serial,
          biometricId: punch.biometricId,
          punchedAt: punch.punchedAt,
          verifyType: punch.verifyType,
          status: punch.status,
        });
        if (!result.ok) {
          return plainText("ERROR", 500);
        }
      }
      return plainText(punches.length > 0 ? `OK: ${punches.length}` : "OK");
    }

    if (table === "OPERLOG" || table === "USERINFO") {
      const users = parseOperlogUsers(body);
      for (const user of users) {
        await postAdmin(env, "/api/adms/operlog", {
          serialNumber: serial,
          biometricId: user.pin,
          name: user.name,
          card: user.card,
          cardReported: user.cardReported,
        });
      }
      return plainText(count > 0 ? `OK: ${count}` : "OK");
    }

    return plainText(count > 0 ? `OK: ${count}` : "OK");
  }

  if ((method === "POST" || method === "GET") && (action === "querydata" || action === "cdataquery")) {
    if (allowed) {
      await touchDevice(env.DB, serial);
      const users = parseOperlogUsers(body);
      for (const user of users) {
        await postAdmin(env, "/api/adms/operlog", {
          serialNumber: serial,
          biometricId: user.pin,
          name: user.name,
          card: user.card,
          cardReported: user.cardReported,
        });
      }
    }
    const count = countAdmsRecords(body);
    return plainText(count > 0 ? `OK: ${count}` : "OK");
  }

  if (method === "POST" && action === "devicecmd") {
    if (allowed) {
      await touchDevice(env.DB, serial);
      const results = parseDeviceCmd(body);
      for (const item of results) {
        await finishCommand(env.DB, serial, item.cmdId, item.returnCode, item.cmd);
        await postAdmin(env, "/api/adms/command-result", {
          serialNumber: serial,
          cmdId: item.cmdId,
          returnCode: item.returnCode,
          cmd: item.cmd,
        });
      }
    }
    return plainText("OK");
  }

  if (action === "ping") {
    if (allowed) await touchDevice(env.DB, serial);
    return plainText("OK");
  }

  return plainText("OK");
}

async function handleInternal(request: Request, env: Env): Promise<Response> {
  if (!requireSharedSecret(request, env)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);

  if (request.method === "POST" && url.pathname === "/internal/devices") {
    const body = (await request.json()) as { serial?: string; active?: boolean };
    const serial = body.serial?.trim() ?? "";
    if (!serial) return Response.json({ error: "serial required" }, { status: 400 });
    await upsertDevice(env.DB, { serial, active: body.active !== false });
    const device = await getDevice(env.DB, serial);
    return Response.json({ ok: true, device });
  }

  if (request.method === "GET" && url.pathname === "/internal/devices") {
    const serial = url.searchParams.get("serial")?.trim() ?? "";
    if (!serial) return Response.json({ error: "serial required" }, { status: 400 });
    const device = await getDevice(env.DB, serial);
    return Response.json({ ok: true, device });
  }

  if (request.method === "POST" && url.pathname === "/internal/commands") {
    const body = (await request.json()) as { serial?: string; payload?: string };
    const serial = body.serial?.trim() ?? "";
    const payload = body.payload?.trim() ?? "";
    if (!serial || !payload) {
      return Response.json({ error: "serial and payload required" }, { status: 400 });
    }
    const device = await getDevice(env.DB, serial);
    if (!device || device.active !== 1) {
      return Response.json({ error: "Device not registered" }, { status: 404 });
    }
    const cmdId = await enqueueCommand(env.DB, serial, payload);
    return Response.json({ ok: true, cmdId });
  }

  return Response.json({ error: "Not found" }, { status: 404 });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith("/internal/")) {
        return await handleInternal(request, env);
      }
      if (url.pathname.toLowerCase().includes("/iclock")) {
        return await handleIclock(request, env);
      }
      if (url.pathname === "/" || url.pathname === "/health") {
        return plainText("OK");
      }
      return plainText("Not found", 404);
    } catch (error) {
      console.error("[adms]", error);
      return plainText("ERROR", 500);
    }
  },
};
