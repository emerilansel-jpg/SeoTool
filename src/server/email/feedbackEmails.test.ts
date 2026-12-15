import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const workerEnv = vi.hoisted(() => ({
  LOOPS_API_KEY: "test-loops-key",
  LOOPS_TRANSACTIONAL_FEEDBACK_OWNER_ID: "tmpl_owner_123",
  ADMIN_NOTIFICATION_EMAIL: "n311311@gmail.com, emerilansel@gmail.com",
  BETTER_AUTH_URL: "https://seotool.im",
}));

vi.mock("cloudflare:workers", () => ({
  env: workerEnv,
}));

import {
  parseNotificationEmails,
  sendFeedbackOwnerEmail,
} from "./feedbackEmails";

describe("parseNotificationEmails", () => {
  it("splits comma/semicolon/whitespace separated addresses and deduplicates", () => {
    expect(
      parseNotificationEmails(
        "n311311@gmail.com, EMERILANSEL@GMAIL.COM; n311311@gmail.com invalid",
      ),
    ).toEqual(["n311311@gmail.com", "emerilansel@gmail.com"]);
    expect(parseNotificationEmails("")).toEqual([]);
    expect(parseNotificationEmails(null)).toEqual([]);
  });
});

describe("sendFeedbackOwnerEmail", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ success: true })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("forwards bug and feature reports with description to all configured admin emails", async () => {
    const sent = await sendFeedbackOwnerEmail({
      reportId: "rep-123",
      displayNumber: 42,
      type: "bug",
      title: "GSC sync hangs",
      description: "Clicking sync spins forever on Safari.",
      reporterEmail: "tester@example.com",
      pageUrl: "https://seotool.im/p/proj-1/settings",
    });

    expect(sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const payloads = fetchMock.mock.calls.map(([, init]) => {
      const rawBody = typeof init?.body === "string" ? init.body : "{}";
      const parsed: unknown = JSON.parse(rawBody);
      return parsed;
    });

    expect(payloads[0]).toMatchObject({
      transactionalId: "tmpl_owner_123",
      email: "n311311@gmail.com",
      dataVariables: {
        reportNumber: "#42",
        reportType: "bug report",
        reportTitle: "GSC sync hangs",
        reportDescription: "Clicking sync spins forever on Safari.",
        reporterEmail: "tester@example.com",
        pageUrl: "https://seotool.im/p/proj-1/settings",
        reportUrl: "https://seotool.im/admin/feedback/rep-123",
      },
    });
    expect(payloads[1]).toMatchObject({
      transactionalId: "tmpl_owner_123",
      email: "emerilansel@gmail.com",
    });
  });
});
