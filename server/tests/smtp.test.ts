import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { createEmailProvider } from "../src/auth/email.ts";
import { sendSmtpMail, type SmtpConfig } from "../src/auth/smtp.ts";
import { readEnv } from "../src/env.ts";
import { createTestApp } from "./helpers.ts";

type MockMessage = { from: string; to: string; raw: string };

type MockSmtpOptions = {
  authMechanisms?: string[];
  advertiseStartTls?: boolean;
  rejectStartTls?: boolean;
  failAuth?: boolean;
  silent?: boolean;
  expectedUser?: string;
  expectedPass?: string;
};

type MockSmtpServer = {
  port: number;
  messages: MockMessage[];
  commands: string[];
  authMechanismsUsed: string[];
  close(): Promise<void>;
};

async function startMockSmtp(options: MockSmtpOptions = {}): Promise<MockSmtpServer> {
  const messages: MockMessage[] = [];
  const commands: string[] = [];
  const authMechanismsUsed: string[] = [];
  const sockets = new Set<net.Socket>();
  const authMechanisms = options.authMechanisms ?? ["PLAIN", "LOGIN"];

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    if (options.silent) return;

    socket.write("220 mock.dynix.test ESMTP\r\n");
    let buffer = "";
    let inData = false;
    let dataLines: string[] = [];
    let from = "";
    let to = "";
    let loginState: "none" | "username" | "password" = "none";
    let loginUser = "";

    const send = (line: string) => {
      if (!socket.destroyed) socket.write(`${line}\r\n`);
    };

    const completeAuth = (user: string, pass: string) => {
      const expectedUser = options.expectedUser ?? "mailer";
      const expectedPass = options.expectedPass ?? "s3cret";
      if (options.failAuth || user !== expectedUser || pass !== expectedPass) {
        send("535 5.7.8 Authentication credentials invalid");
        return;
      }
      send("235 2.7.0 Authentication successful");
    };

    const handleLine = (line: string) => {
      if (inData) {
        if (line === ".") {
          messages.push({ from, to, raw: dataLines.join("\r\n") });
          dataLines = [];
          inData = false;
          send("250 2.0.0 Message accepted for delivery");
          return;
        }
        dataLines.push(line.startsWith("..") ? line.slice(1) : line);
        return;
      }

      commands.push(line);
      const upper = line.toUpperCase();

      if (upper.startsWith("EHLO ")) {
        const caps: string[] = [];
        if (authMechanisms.length > 0) caps.push(`AUTH ${authMechanisms.join(" ")}`);
        if (options.advertiseStartTls) caps.push("STARTTLS");
        caps.push("8BITMIME");
        const lines = ["mock.dynix.test greets you", ...caps];
        for (let i = 0; i < lines.length; i += 1) {
          send(`250${i === lines.length - 1 ? " " : "-"}${lines[i]}`);
        }
        return;
      }
      if (upper.startsWith("HELO ")) {
        send("250 mock.dynix.test");
        return;
      }
      if (upper === "STARTTLS") {
        if (options.rejectStartTls) {
          send("454 4.7.0 TLS not available");
          return;
        }
        send("220 2.0.0 Ready to start TLS");
        // This mock never performs a TLS handshake, so the client fails closed.
        socket.setTimeout(200, () => socket.destroy());
        return;
      }
      if (upper.startsWith("AUTH PLAIN")) {
        authMechanismsUsed.push("PLAIN");
        const token = line.slice("AUTH PLAIN".length).trim();
        const parts = Buffer.from(token, "base64").toString("utf8").split("\0");
        completeAuth(parts[1] ?? "", parts[2] ?? "");
        return;
      }
      if (upper === "AUTH LOGIN") {
        authMechanismsUsed.push("LOGIN");
        loginState = "username";
        send("334 VXNlcm5hbWU6");
        return;
      }
      if (loginState === "username") {
        loginUser = Buffer.from(line.trim(), "base64").toString("utf8");
        loginState = "password";
        send("334 UGFzc3dvcmQ6");
        return;
      }
      if (loginState === "password") {
        loginState = "none";
        completeAuth(loginUser, Buffer.from(line.trim(), "base64").toString("utf8"));
        return;
      }
      if (upper.startsWith("MAIL FROM:")) {
        from = line.slice("MAIL FROM:".length).trim().replace(/^<|>$/g, "");
        send("250 2.1.0 Sender OK");
        return;
      }
      if (upper.startsWith("RCPT TO:")) {
        to = line.slice("RCPT TO:".length).trim().replace(/^<|>$/g, "");
        send("250 2.1.5 Recipient OK");
        return;
      }
      if (upper === "DATA") {
        inData = true;
        dataLines = [];
        send("354 End data with <CR><LF>.<CR><LF>");
        return;
      }
      if (upper === "QUIT") {
        send("221 2.0.0 Bye");
        socket.end();
        return;
      }
      send("502 5.5.2 Command not implemented");
    };

    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let index = buffer.indexOf("\r\n");
      while (index !== -1) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        handleLine(line);
        index = buffer.indexOf("\r\n");
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("mock SMTP server did not bind a TCP port");
  }
  return {
    port: address.port,
    messages,
    commands,
    authMechanismsUsed,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

function smtpConfig(port: number, overrides: Partial<SmtpConfig> = {}): SmtpConfig {
  return {
    host: "127.0.0.1",
    port,
    secure: false,
    requireTls: false,
    user: "mailer",
    pass: "s3cret",
    from: "no-reply@dynix.test",
    timeoutMs: 4000,
    ...overrides,
  };
}

function makeProvider(port: number, overrides: Partial<SmtpConfig> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "dynix-smtp-test-"));
  const provider = createEmailProvider({
    provider: "smtp",
    dataDir: dir,
    isProduction: true,
    smtp: smtpConfig(port, overrides),
  });
  return { provider, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

function decodeMessage(raw: string): { headers: string; text: string } {
  const separator = raw.indexOf("\r\n\r\n");
  assert.ok(separator >= 0, "message has no header/body separator");
  const headers = raw.slice(0, separator);
  const body = raw.slice(separator + 4).replace(/\r\n/g, "");
  return { headers, text: Buffer.from(body, "base64").toString("utf8") };
}

function headerValue(headers: string, name: string): string | null {
  const match = new RegExp(`^${name}: (.*)$`, "mi").exec(headers);
  return match ? match[1].trim() : null;
}

describe("SMTP email transport", () => {
  it("delivers a message with AUTH PLAIN and encodes the body safely", async () => {
    const server = await startMockSmtp();
    const { provider, cleanup } = makeProvider(server.port);
    try {
      assert.equal(provider.name, "smtp");
      assert.equal(provider.configured, true);
      const delivery = await provider.send({
        to: "user@example.com",
        subject: "Reset your DYNIX TRACE password",
        text: "Open this link:\nhttps://example.test/#reset/abc\nA trailing dot line:\n.",
      });
      assert.deepEqual(delivery, { delivered: true, reason: "sent" });
      assert.equal(server.messages.length, 1);
      const mail = server.messages[0];
      assert.equal(mail.from, "no-reply@dynix.test");
      assert.equal(mail.to, "user@example.com");
      assert.deepEqual(server.authMechanismsUsed, ["PLAIN"]);
      assert.ok(server.commands.some((line) => line.startsWith("EHLO ")));
      assert.ok(server.commands.includes("DATA"));
      assert.ok(server.commands.includes("QUIT"));

      const { headers, text } = decodeMessage(mail.raw);
      assert.equal(headerValue(headers, "From"), "<no-reply@dynix.test>");
      assert.equal(headerValue(headers, "To"), "<user@example.com>");
      assert.equal(headerValue(headers, "Subject"), "Reset your DYNIX TRACE password");
      assert.equal(headerValue(headers, "Content-Transfer-Encoding"), "base64");
      assert.match(headerValue(headers, "Message-ID") ?? "", /^<[^@]+@dynix\.test>$/);
      assert.equal(text, "Open this link:\nhttps://example.test/#reset/abc\nA trailing dot line:\n.");
    } finally {
      cleanup();
      await server.close();
    }
  });

  it("uses AUTH LOGIN when PLAIN is not advertised and encodes non-ASCII subjects", async () => {
    const server = await startMockSmtp({ authMechanisms: ["LOGIN"] });
    const { provider, cleanup } = makeProvider(server.port);
    try {
      const delivery = await provider.send({
        to: "user@example.com",
        subject: "Reset — DYNIX TRACE",
        text: "body",
      });
      assert.deepEqual(delivery, { delivered: true, reason: "sent" });
      assert.deepEqual(server.authMechanismsUsed, ["LOGIN"]);
      assert.equal(server.messages.length, 1);
      const { headers } = decodeMessage(server.messages[0].raw);
      const subject = headerValue(headers, "Subject") ?? "";
      const match = /^=\?UTF-8\?B\?([^?]+)\?=$/i.exec(subject);
      assert.ok(match, `subject was not RFC 2047 encoded: ${subject}`);
      assert.equal(Buffer.from(match[1], "base64").toString("utf8"), "Reset — DYNIX TRACE");
    } finally {
      cleanup();
      await server.close();
    }
  });

  it("fails closed when STARTTLS is required but the server does not offer it", async () => {
    const server = await startMockSmtp();
    const { provider, cleanup } = makeProvider(server.port, { requireTls: true });
    try {
      const delivery = await provider.send({ to: "user@example.com", subject: "x", text: "y" });
      assert.deepEqual(delivery, { delivered: false, reason: "failed" });
      assert.equal(server.messages.length, 0);
      assert.equal(server.authMechanismsUsed.length, 0);
      assert.ok(!server.commands.some((line) => /^AUTH\b/i.test(line)));
      assert.ok(!server.commands.some((line) => /^MAIL FROM:/i.test(line)));
    } finally {
      cleanup();
      await server.close();
    }
  });

  it("fails closed when STARTTLS is advertised but the handshake does not complete", async () => {
    const server = await startMockSmtp({ advertiseStartTls: true });
    const { provider, cleanup } = makeProvider(server.port, { requireTls: true });
    try {
      const delivery = await provider.send({ to: "user@example.com", subject: "x", text: "y" });
      assert.deepEqual(delivery, { delivered: false, reason: "failed" });
      assert.equal(server.messages.length, 0);
      assert.equal(server.authMechanismsUsed.length, 0);
      assert.ok(server.commands.includes("STARTTLS"));
    } finally {
      cleanup();
      await server.close();
    }
  });

  it("fails closed when the server rejects STARTTLS", async () => {
    const server = await startMockSmtp({ advertiseStartTls: true, rejectStartTls: true });
    const { provider, cleanup } = makeProvider(server.port, { requireTls: true });
    try {
      const delivery = await provider.send({ to: "user@example.com", subject: "x", text: "y" });
      assert.deepEqual(delivery, { delivered: false, reason: "failed" });
      assert.equal(server.messages.length, 0);
      assert.equal(server.authMechanismsUsed.length, 0);
    } finally {
      cleanup();
      await server.close();
    }
  });

  it("returns failed when authentication is rejected", async () => {
    const server = await startMockSmtp({ failAuth: true });
    const { provider, cleanup } = makeProvider(server.port);
    try {
      const delivery = await provider.send({ to: "user@example.com", subject: "x", text: "y" });
      assert.deepEqual(delivery, { delivered: false, reason: "failed" });
      assert.equal(server.messages.length, 0);
      assert.deepEqual(server.authMechanismsUsed, ["PLAIN"]);
    } finally {
      cleanup();
      await server.close();
    }
  });

  it("bounds a silent server with the configured timeout", async () => {
    const server = await startMockSmtp({ silent: true });
    const { provider, cleanup } = makeProvider(server.port, { timeoutMs: 250 });
    try {
      const startedAt = Date.now();
      const delivery = await provider.send({ to: "user@example.com", subject: "x", text: "y" });
      const elapsed = Date.now() - startedAt;
      assert.deepEqual(delivery, { delivered: false, reason: "failed" });
      assert.ok(elapsed >= 200 && elapsed < 4000, `unexpected timeout duration: ${elapsed}ms`);
    } finally {
      cleanup();
      await server.close();
    }
  });

  it("returns failed when the server is unreachable", async () => {
    const probe = net.createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", () => resolve()));
    const address = probe.address();
    assert.ok(address !== null && typeof address !== "string");
    const closedPort = address.port;
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    const { provider, cleanup } = makeProvider(closedPort, { timeoutMs: 1500 });
    try {
      const delivery = await provider.send({ to: "user@example.com", subject: "x", text: "y" });
      assert.deepEqual(delivery, { delivered: false, reason: "failed" });
    } finally {
      cleanup();
    }
  });

  it("rejects header and envelope injection before opening a connection", async () => {
    await assert.rejects(
      sendSmtpMail(smtpConfig(1), { to: "user@example.com\r\nBcc: evil@example.com", subject: "x", text: "y" }),
      /Invalid recipient email address/,
    );
    await assert.rejects(
      sendSmtpMail(smtpConfig(1, { from: "no-reply@dynix.test\r\nRCPT TO:<evil@example.com>" }), {
        to: "user@example.com",
        subject: "x",
        text: "y",
      }),
      /Invalid sender email address/,
    );
  });
});

describe("SMTP environment configuration", () => {
  const baseDir = tmpdir();
  const minimal = {
    EMAIL_PROVIDER: "smtp",
    SMTP_HOST: "smtp.example.com",
    EMAIL_FROM: "no-reply@example.com",
  };

  it("defaults to the submission port, STARTTLS required, and no AUTH", () => {
    const env = readEnv(minimal, baseDir);
    assert.equal(env.auth.emailProvider, "smtp");
    assert.deepEqual(env.auth.smtp, {
      host: "smtp.example.com",
      port: 587,
      secure: false,
      requireTls: true,
      user: "",
      pass: "",
      from: "no-reply@example.com",
    });
  });

  it("parses implicit TLS, custom port, explicit insecure relay and credentials", () => {
    const env = readEnv(
      {
        ...minimal,
        SMTP_SECURE: "true",
        SMTP_PORT: "2525",
        SMTP_ALLOW_INSECURE: "true",
        SMTP_USER: "mailer",
        SMTP_PASS: "s3cret",
      },
      baseDir,
    );
    assert.deepEqual(env.auth.smtp, {
      host: "smtp.example.com",
      port: 2525,
      secure: true,
      requireTls: false,
      user: "mailer",
      pass: "s3cret",
      from: "no-reply@example.com",
    });
  });

  it("uses port 465 by default when implicit TLS is enabled", () => {
    const env = readEnv({ ...minimal, SMTP_SECURE: "true" }, baseDir);
    assert.equal(env.auth.smtp?.port, 465);
    assert.equal(env.auth.smtp?.secure, true);
  });

  it("keeps none and file transports unchanged and never populates SMTP", () => {
    assert.equal(readEnv({}, baseDir).auth.emailProvider, "none");
    assert.equal(readEnv({}, baseDir).auth.smtp, null);
    const fileEnv = readEnv({ EMAIL_PROVIDER: "file" }, baseDir);
    assert.equal(fileEnv.auth.emailProvider, "file");
    assert.equal(fileEnv.auth.smtp, null);
  });

  it("rejects incomplete or invalid SMTP configuration instead of downgrading", () => {
    assert.throws(() => readEnv({ ...minimal, SMTP_HOST: "" }, baseDir), /requires SMTP_HOST/);
    assert.throws(() => readEnv({ ...minimal, EMAIL_FROM: "" }, baseDir), /requires EMAIL_FROM/);
    assert.throws(() => readEnv({ ...minimal, EMAIL_FROM: "not-an-address" }, baseDir), /Invalid EMAIL_FROM/);
    assert.throws(() => readEnv({ ...minimal, SMTP_PORT: "0" }, baseDir), /Invalid SMTP_PORT/);
    assert.throws(() => readEnv({ ...minimal, SMTP_PORT: "587a" }, baseDir), /Invalid SMTP_PORT/);
    assert.throws(() => readEnv({ ...minimal, SMTP_USER: "mailer" }, baseDir), /SMTP_USER is set but SMTP_PASS is empty/);
    assert.throws(() => readEnv({ ...minimal, SMTP_PASS: "secret" }, baseDir), /SMTP_PASS is set but SMTP_USER is empty/);
    assert.throws(() => readEnv({ ...minimal, EMAIL_PROVIDER: "sendmail" }, baseDir), /Invalid EMAIL_PROVIDER/);
  });
});

describe("SMTP delivery through the auth service", () => {
  it("reports smtp, delivers a password reset through the mock server, and the link works", async () => {
    const server = await startMockSmtp();
    const ctx = await createTestApp({
      env: {
        EMAIL_PROVIDER: "smtp",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(server.port),
        SMTP_ALLOW_INSECURE: "true",
        SMTP_USER: "mailer",
        SMTP_PASS: "s3cret",
        EMAIL_FROM: "no-reply@dynix.test",
      },
    });
    try {
      const providers = await ctx.app.inject({ method: "GET", url: "/api/auth/providers" });
      assert.equal(providers.statusCode, 200);
      assert.equal(providers.json().emailDelivery, "smtp");

      const email = "smtp-user@example.com";
      const register = await ctx.app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email, password: "initial-password-1" },
      });
      assert.equal(register.statusCode, 201);
      assert.equal(server.messages.length, 0);

      const forgot = await ctx.app.inject({
        method: "POST",
        url: "/api/auth/password/forgot",
        payload: { email },
      });
      assert.equal(forgot.statusCode, 202);
      assert.deepEqual(forgot.json(), { status: "accepted", emailDelivered: true });
      assert.equal(server.messages.length, 1);
      const mail = server.messages[0];
      assert.equal(mail.from, "no-reply@dynix.test");
      assert.equal(mail.to, email);
      const { text } = decodeMessage(mail.raw);
      const tokenMatch = text.match(/#reset\/([^\s]+)/);
      assert.ok(tokenMatch, "reset message does not contain a reset link");
      const token = decodeURIComponent(tokenMatch[1]);

      const reset = await ctx.app.inject({
        method: "POST",
        url: "/api/auth/password/reset",
        payload: { token, password: "brand-new-password" },
      });
      assert.equal(reset.statusCode, 200);
      const login = await ctx.app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email, password: "brand-new-password" },
      });
      assert.equal(login.statusCode, 200);
    } finally {
      await ctx.cleanup();
      await server.close();
    }
  });

  it("reports emailDelivered false when the SMTP server rejects the message", async () => {
    const server = await startMockSmtp({ failAuth: true });
    const ctx = await createTestApp({
      env: {
        EMAIL_PROVIDER: "smtp",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: String(server.port),
        SMTP_ALLOW_INSECURE: "true",
        SMTP_USER: "mailer",
        SMTP_PASS: "s3cret",
        EMAIL_FROM: "no-reply@dynix.test",
      },
    });
    try {
      const email = "smtp-fail@example.com";
      await ctx.app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: { email, password: "initial-password-1" },
      });
      const forgot = await ctx.app.inject({
        method: "POST",
        url: "/api/auth/password/forgot",
        payload: { email },
      });
      assert.equal(forgot.statusCode, 202);
      assert.deepEqual(forgot.json(), { status: "accepted", emailDelivered: false });
      assert.equal(server.messages.length, 0);
    } finally {
      await ctx.cleanup();
      await server.close();
    }
  });
});
