import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { sendSmtpMail, type SmtpConfig } from "./smtp.ts";

/**
 * Phase 6A - the email delivery interface.
 *
 * No mail provider is configured by default. The service never claims a
 * message was delivered unless a provider actually accepted it: every send
 * returns an explicit delivery result and the API reports it to the caller.
 *
 * Three transports exist:
 * - `none`  - nothing is delivered; the API reports `not_configured`.
 * - `file`  - a development outbox on the local disk. It is refused when
 *             NODE_ENV=production, so a production deployment cannot silently
 *             write verification tokens to a file.
 * - `smtp`  - live delivery through an SMTP submission server (TLS required
 *             unless explicitly relaxed for a local relay). Credentials come
 *             from the server environment and are never returned by the API.
 */

export type EmailProviderName = "none" | "file" | "smtp";

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
};

export type EmailDeliveryReason = "sent" | "not_configured" | "failed";

export type EmailDelivery = {
  delivered: boolean;
  reason: EmailDeliveryReason;
};

export type EmailProvider = {
  name: EmailProviderName;
  configured: boolean;
  send(message: EmailMessage): Promise<EmailDelivery>;
};

export type EmailProviderConfig = {
  provider: EmailProviderName;
  dataDir: string;
  isProduction: boolean;
  smtp?: SmtpConfig | null;
};

export const NOT_CONFIGURED: EmailDelivery = { delivered: false, reason: "not_configured" };

export function createEmailProvider(config: EmailProviderConfig): EmailProvider {
  if (config.provider === "smtp" && config.smtp) {
    const smtp = config.smtp;
    return {
      name: "smtp",
      configured: true,
      async send(message) {
        try {
          await sendSmtpMail(smtp, message);
          return { delivered: true, reason: "sent" };
        } catch {
          return { delivered: false, reason: "failed" };
        }
      },
    };
  }
  if (config.provider === "file" && !config.isProduction) {
    const outboxPath = join(config.dataDir, "dev-mail", "outbox.jsonl");
    return {
      name: "file",
      configured: true,
      async send(message) {
        try {
          await mkdir(join(config.dataDir, "dev-mail"), { recursive: true });
          await appendFile(
            outboxPath,
            `${JSON.stringify({ at: new Date().toISOString(), ...message })}\n`,
            { encoding: "utf8", mode: 0o600 },
          );
          return { delivered: true, reason: "sent" };
        } catch {
          return { delivered: false, reason: "failed" };
        }
      },
    };
  }
  return {
    name: "none",
    configured: false,
    async send() {
      return NOT_CONFIGURED;
    },
  };
}

export function verificationMessage(
  appOrigin: string,
  email: string,
  token: string,
  ttlHours: number,
): EmailMessage {
  const link = `${appOrigin.replace(/\/+$/, "")}/#verify/${encodeURIComponent(token)}`;
  return {
    to: email,
    subject: "Verify your DYNIX TRACE email address",
    text: [
      "Verify this email address to finish setting up your DYNIX TRACE account.",
      "",
      link,
      "",
      `This link expires in ${ttlHours} hours and can be used once.`,
      "If you did not create this account, ignore this message.",
    ].join("\n"),
  };
}

export function passwordResetMessage(
  appOrigin: string,
  email: string,
  token: string,
  ttlMinutes: number,
): EmailMessage {
  const link = `${appOrigin.replace(/\/+$/, "")}/#reset/${encodeURIComponent(token)}`;
  return {
    to: email,
    subject: "Reset your DYNIX TRACE password",
    text: [
      "A password reset was requested for your DYNIX TRACE account.",
      "",
      link,
      "",
      `This link expires in ${ttlMinutes} minutes and can be used once.`,
      "If you did not request this, no action is needed.",
    ].join("\n"),
  };
}
