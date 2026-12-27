import { randomBytes } from "node:crypto";
import net from "node:net";
import os from "node:os";
import tls from "node:tls";

/**
 * Phase 6F - a dependency-free SMTP submission client.
 *
 * Node's standard library is enough for the subset a single-recipient
 * transactional message needs: EHLO, optional STARTTLS, AUTH PLAIN/LOGIN,
 * MAIL FROM / RCPT TO / DATA, dot-stuffing and QUIT. The client is
 * deliberately strict:
 *
 * - TLS is required unless `requireTls` is explicitly false (local relay or
 *   test harness). A server that does not advertise STARTTLS is never sent
 *   credentials over plaintext.
 * - Every wait is bounded by a socket timeout; a dead server cannot pin a
 *   request handler open.
 * - Responses are capped in size, unknown reply codes fail the send, and the
 *   connection is always destroyed when the transaction ends.
 * - A message is reported as sent only after the server accepts DATA with a
 *   2xx reply. Nothing is logged or returned about credentials or body.
 */

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_REPLY_BYTES = 256 * 1024;
const CRLF = "\r\n";

export type SmtpConfig = {
  host: string;
  port: number;
  /** Implicit TLS from connect (SMTPS, typically port 465). */
  secure: boolean;
  /** When `secure` is false, require STARTTLS before any envelope command. */
  requireTls: boolean;
  /** Empty user/pass means the relay does not require authentication. */
  user: string;
  pass: string;
  from: string;
  timeoutMs?: number;
};

export type SmtpMessage = {
  to: string;
  subject: string;
  text: string;
};

type SmtpReply = {
  code: number;
  lines: string[];
};

type Session = {
  socket: net.Socket;
  reader: SocketReader;
};

export function isMailboxAddress(value: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+$/.test(value);
}

function normalizeMailbox(value: string, label: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 254 || !isMailboxAddress(trimmed)) {
    throw new Error(`Invalid ${label} email address`);
  }
  return trimmed;
}

function sanitizeHeaderText(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function encodeHeaderWord(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function formatRfc5322Date(date: Date): string {
  return date.toUTCString().replace(/GMT$/, "+0000");
}

function composeMimeMessage(from: string, to: string, subject: string, text: string): string {
  const safeSubject = encodeHeaderWord(sanitizeHeaderText(subject));
  const domain = from.slice(from.lastIndexOf("@") + 1) || "dynix.local";
  const messageId = `<${Date.now().toString(36)}.${randomBytes(8).toString("hex")}@${domain}>`;
  const body = Buffer.from(text, "utf8")
    .toString("base64")
    .replace(/.{1,76}/g, "$&" + CRLF);
  const headers = [
    `From: <${from}>`,
    `To: <${to}>`,
    `Subject: ${safeSubject}`,
    `Date: ${formatRfc5322Date(new Date())}`,
    `Message-ID: ${messageId}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "Auto-Submitted: auto-generated",
  ];
  const content = headers.join(CRLF) + CRLF + CRLF + body;
  return content.endsWith(CRLF) ? content : content + CRLF;
}

function dotStuff(content: string): string {
  return content.replace(/(^|\r\n)\./g, "$1..");
}

function buildDataPayload(content: string): string {
  return `${dotStuff(content)}.${CRLF}`;
}

function resolveHeloName(): string {
  let hostname = "localhost";
  try {
    hostname = os.hostname();
  } catch {
    // Fall through with the default.
  }
  const cleaned = hostname.replace(/[^A-Za-z0-9.-]/g, "").replace(/^\.+|\.+$/g, "");
  return cleaned.length > 0 ? cleaned.slice(0, 255) : "localhost";
}

function armTimeout(socket: net.Socket, timeoutMs: number): void {
  socket.setTimeout(timeoutMs, () => {
    socket.destroy(new Error("SMTP timeout"));
  });
}

function openTransport(config: SmtpConfig, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    let socket: net.Socket;
    let cleanup: () => void;
    if (config.secure) {
      socket = tls.connect({
        host: config.host,
        port: config.port,
        servername: net.isIP(config.host) === 0 ? config.host : undefined,
      });
      const onSecure = () => {
        cleanup();
        resolve(socket);
      };
      cleanup = () => {
        socket.off("secureConnect", onSecure);
        socket.off("error", onError);
      };
      socket.once("secureConnect", onSecure);
      socket.once("error", onError);
    } else {
      socket = net.createConnection({ host: config.host, port: config.port });
      const onConnect = () => {
        cleanup();
        resolve(socket);
      };
      cleanup = () => {
        socket.off("connect", onConnect);
        socket.off("error", onError);
      };
      socket.once("connect", onConnect);
      socket.once("error", onError);
    }
    armTimeout(socket, timeoutMs);
  });
}

/**
 * Line-buffered reader for one socket. The protocol is strictly
 * request/response, so at most one readLine() is outstanding at a time.
 */
class SocketReader {
  private readonly socket: net.Socket;
  private buffer = "";
  private readonly lines: string[] = [];
  private waiter: { resolve: (line: string) => void; reject: (error: Error) => void } | null = null;
  private failure: Error | null = null;
  private readonly onData: (chunk: Buffer) => void;
  private readonly onError: (error: Error) => void;
  private readonly onClose: () => void;

  constructor(socket: net.Socket) {
    this.socket = socket;
    this.onData = (chunk) => {
      this.buffer += chunk.toString("utf8");
      if (this.buffer.length > MAX_REPLY_BYTES) {
        this.socket.destroy(new Error("SMTP reply too large"));
        return;
      }
      let index = this.buffer.indexOf("\n");
      while (index !== -1) {
        let line = this.buffer.slice(0, index);
        if (line.endsWith("\r")) line = line.slice(0, -1);
        this.buffer = this.buffer.slice(index + 1);
        this.deliver(line);
        index = this.buffer.indexOf("\n");
      }
    };
    this.onError = (error) => this.fail(error);
    this.onClose = () => this.fail(new Error("SMTP connection closed"));
    socket.on("data", this.onData);
    socket.on("error", this.onError);
    socket.on("close", this.onClose);
  }

  private deliver(line: string): void {
    if (this.waiter !== null) {
      const waiter = this.waiter;
      this.waiter = null;
      waiter.resolve(line);
      return;
    }
    this.lines.push(line);
  }

  private fail(error: Error): void {
    if (this.failure !== null) return;
    this.failure = error;
    if (this.waiter !== null) {
      const waiter = this.waiter;
      this.waiter = null;
      waiter.reject(error);
    }
  }

  detach(): void {
    this.socket.off("data", this.onData);
    this.socket.off("error", this.onError);
    this.socket.off("close", this.onClose);
  }

  readLine(): Promise<string> {
    const queued = this.lines.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    if (this.failure !== null) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      this.waiter = { resolve, reject };
    });
  }
}

async function readReply(reader: SocketReader): Promise<SmtpReply> {
  const lines: string[] = [];
  let code: number | null = null;
  for (;;) {
    const line = await reader.readLine();
    const match = /^(\d{3})([ -])(.*)$/.exec(line);
    if (match === null) throw new Error("Malformed SMTP reply");
    const current = Number(match[1]);
    if (code === null) code = current;
    else if (code !== current) throw new Error("SMTP multiline reply code mismatch");
    lines.push(match[3]);
    if (match[2] === " ") break;
  }
  return { code: code ?? 0, lines };
}

function writeRaw(socket: net.Socket, data: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (socket.destroyed) {
      reject(new Error("SMTP connection closed"));
      return;
    }
    socket.write(data, "utf8", (error) => (error ? reject(error) : resolve()));
  });
}

async function command(
  session: Session,
  line: string,
  expected: number[],
  label: string,
): Promise<SmtpReply> {
  await writeRaw(session.socket, `${line}${CRLF}`);
  const reply = await readReply(session.reader);
  if (!expected.includes(reply.code)) {
    throw new Error(`SMTP ${label} failed with status ${reply.code}`);
  }
  return reply;
}

function parseCapabilities(reply: SmtpReply): Set<string> {
  const capabilities = new Set<string>();
  for (const line of reply.lines.slice(1)) {
    const trimmed = line.trim().toUpperCase();
    if (trimmed.length > 0) capabilities.add(trimmed);
  }
  return capabilities;
}

async function greet(session: Session, heloName: string): Promise<Set<string>> {
  await writeRaw(session.socket, `EHLO ${heloName}${CRLF}`);
  const reply = await readReply(session.reader);
  if (reply.code === 500 || reply.code === 502) {
    await command(session, `HELO ${heloName}`, [250], "HELO");
    return new Set<string>();
  }
  if (reply.code !== 250) {
    throw new Error(`SMTP EHLO failed with status ${reply.code}`);
  }
  return parseCapabilities(reply);
}

function authMechanisms(capabilities: Set<string>): Set<string> {
  const mechanisms = new Set<string>();
  for (const capability of capabilities) {
    const match = /^AUTH[ =](.+)$/.exec(capability);
    if (match === null) continue;
    for (const token of match[1].split(/\s+/)) {
      if (token.length > 0) mechanisms.add(token);
    }
  }
  return mechanisms;
}

async function upgradeToTls(session: Session, config: SmtpConfig, timeoutMs: number): Promise<Session> {
  await command(session, "STARTTLS", [220], "STARTTLS");
  session.reader.detach();
  const secureSocket = tls.connect({
    socket: session.socket,
    servername: net.isIP(config.host) === 0 ? config.host : undefined,
  });
  armTimeout(secureSocket, timeoutMs);
  await new Promise<void>((resolve, reject) => {
    const onSecure = () => {
      cleanup();
      resolve();
    };
    const onError = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      secureSocket.off("secureConnect", onSecure);
      secureSocket.off("error", onError);
    };
    secureSocket.once("secureConnect", onSecure);
    secureSocket.once("error", onError);
  });
  return { socket: secureSocket, reader: new SocketReader(secureSocket) };
}

async function authenticate(session: Session, capabilities: Set<string>, config: SmtpConfig): Promise<void> {
  const mechanisms = authMechanisms(capabilities);
  if (mechanisms.has("PLAIN")) {
    const token = Buffer.from(`\0${config.user}\0${config.pass}`, "utf8").toString("base64");
    await command(session, `AUTH PLAIN ${token}`, [235], "AUTH PLAIN");
    return;
  }
  if (mechanisms.has("LOGIN")) {
    await command(session, "AUTH LOGIN", [334], "AUTH LOGIN");
    await command(
      session,
      Buffer.from(config.user, "utf8").toString("base64"),
      [334],
      "AUTH LOGIN username",
    );
    await command(
      session,
      Buffer.from(config.pass, "utf8").toString("base64"),
      [235],
      "AUTH LOGIN password",
    );
    return;
  }
  throw new Error("SMTP server does not offer AUTH PLAIN or AUTH LOGIN");
}

/**
 * Submits one message and resolves only after the server accepted DATA.
 * Throws a generic Error on any protocol, network, TLS or auth failure; the
 * caller maps that to a `failed` delivery result.
 */
export async function sendSmtpMail(config: SmtpConfig, message: SmtpMessage): Promise<void> {
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const from = normalizeMailbox(config.from, "sender");
  const to = normalizeMailbox(message.to, "recipient");
  const heloName = resolveHeloName();
  const content = composeMimeMessage(from, to, message.subject, message.text);

  let session: Session | null = null;
  try {
    const socket = await openTransport(config, timeoutMs);
    armTimeout(socket, timeoutMs);
    session = { socket, reader: new SocketReader(socket) };

    const greeting = await readReply(session.reader);
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting failed with status ${greeting.code}`);
    }

    let capabilities = await greet(session, heloName);

    if (!config.secure) {
      if (capabilities.has("STARTTLS")) {
        session = await upgradeToTls(session, config, timeoutMs);
        capabilities = await greet(session, heloName);
      } else if (config.requireTls) {
        throw new Error("SMTP server does not support STARTTLS");
      }
    }

    if (config.user.length > 0) {
      await authenticate(session, capabilities, config);
    }

    await command(session, `MAIL FROM:<${from}>`, [250], "MAIL FROM");
    await command(session, `RCPT TO:<${to}>`, [250, 251], "RCPT TO");
    await command(session, "DATA", [354], "DATA");
    await writeRaw(session.socket, buildDataPayload(content));
    const accepted = await readReply(session.reader);
    if (accepted.code !== 250) {
      throw new Error(`SMTP DATA failed with status ${accepted.code}`);
    }

    // Delivery is complete. QUIT is best-effort: a slow or failed 221 reply
    // must not turn an accepted message into a failed send.
    try {
      await command(session, "QUIT", [221], "QUIT");
    } catch {
      // The message was accepted; a failed QUIT does not undo delivery.
    }
  } finally {
    if (session !== null) {
      session.reader.detach();
      session.socket.destroy();
    }
  }
}
