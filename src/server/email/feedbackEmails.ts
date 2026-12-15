import { env } from "cloudflare:workers";
import { APP_VERSION } from "@/shared/appVersion";

const LOOPS_TRANSACTIONAL_URL = "https://app.loops.so/api/v1/transactional";

function getOptionalEnv(name: string) {
  const value: unknown = Reflect.get(env, name);
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function formatReceiptTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return `${new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(parsed)} UTC`;
}

function getAppUrl(): string {
  const authUrl = getOptionalEnv("BETTER_AUTH_URL");
  return authUrl || "https://seotool.im";
}

/**
 * Send a Loops transactional email. Feedback emails are best-effort: a
 * missing template id (not yet configured in Loops) or a provider outage is
 * logged, never thrown — the report itself is already safely stored.
 */
async function sendLoopsTransactional(input: {
  templateIdEnv: string;
  email: string;
  dataVariables: Record<string, string>;
}): Promise<boolean> {
  const apiKey = getOptionalEnv("LOOPS_API_KEY");
  const transactionalId = getOptionalEnv(input.templateIdEnv);
  if (!apiKey || !transactionalId) {
    console.warn(
      `[feedback-email] skipped ${input.templateIdEnv}: env not configured`,
    );
    return false;
  }

  try {
    const response = await fetch(LOOPS_TRANSACTIONAL_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        transactionalId,
        email: input.email,
        addToAudience: false,
        dataVariables: input.dataVariables,
      }),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      console.error(
        `[feedback-email] Loops responded ${response.status} for ${input.templateIdEnv}${detail ? `: ${detail}` : ""}`,
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error("[feedback-email] Loops request failed:", error);
    return false;
  }
}

export function sendFeedbackConfirmEmail(input: {
  email: string;
  displayNumber: number;
  type: "bug" | "feature";
  title: string;
  description: string;
  pageUrl: string | null;
  submittedAt: string;
}): Promise<boolean> {
  return sendLoopsTransactional({
    templateIdEnv: "LOOPS_TRANSACTIONAL_FEEDBACK_CONFIRM_ID",
    email: input.email,
    dataVariables: {
      reportNumber: `#${input.displayNumber}`,
      reportType: input.type === "bug" ? "bug report" : "feature request",
      reportTitle: input.title,
      reportDescription: input.description,
      reporterEmail: input.email,
      pageUrl: input.pageUrl || "unknown page",
      submittedAt: formatReceiptTimestamp(input.submittedAt),
      appVersion: APP_VERSION,
      appUrl: getAppUrl(),
    },
  });
}

export function sendFeedbackResolvedEmail(input: {
  email: string;
  displayNumber: number;
  title: string;
  messageToUser: string | null;
}): Promise<boolean> {
  return sendLoopsTransactional({
    templateIdEnv: "LOOPS_TRANSACTIONAL_FEEDBACK_RESOLVED_ID",
    email: input.email,
    dataVariables: {
      reportNumber: `#${input.displayNumber}`,
      reportTitle: input.title,
      adminMessage: input.messageToUser || "Thanks for helping us improve.",
      resolvedVersion: APP_VERSION,
      appUrl: getAppUrl(),
    },
  });
}

export function parseNotificationEmails(
  raw: string | null | undefined,
): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const emails: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const normalized = part.trim().toLowerCase();
    if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      continue;
    }
    if (!seen.has(normalized)) {
      seen.add(normalized);
      emails.push(normalized);
    }
  }
  return emails;
}

/** Notify configured admin emails about a newly submitted report (best-effort). */
export async function sendFeedbackOwnerEmail(input: {
  reportId: string;
  displayNumber: number;
  type: "bug" | "feature";
  title: string;
  description: string;
  reporterEmail: string;
  pageUrl: string | null;
}): Promise<boolean> {
  const recipients = parseNotificationEmails(
    getOptionalEnv("ADMIN_NOTIFICATION_EMAIL"),
  );
  if (recipients.length === 0) {
    console.warn(
      "[feedback-email] ADMIN_NOTIFICATION_EMAIL not set; owner notification skipped",
    );
    return false;
  }

  const appUrl = getAppUrl();
  const dataVariables: Record<string, string> = {
    reportNumber: `#${input.displayNumber}`,
    reportType: input.type === "bug" ? "bug report" : "feature request",
    reportTitle: input.title,
    reportDescription: input.description,
    reporterEmail: input.reporterEmail,
    pageUrl: input.pageUrl || "unknown page",
    reportUrl: `${appUrl}/admin/feedback/${input.reportId}`,
    appVersion: APP_VERSION,
  };

  const outcomes = await Promise.all(
    recipients.map((email) =>
      sendLoopsTransactional({
        templateIdEnv: "LOOPS_TRANSACTIONAL_FEEDBACK_OWNER_ID",
        email,
        dataVariables,
      }),
    ),
  );
  return outcomes.some(Boolean);
}
