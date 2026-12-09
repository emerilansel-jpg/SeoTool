import { describe, expect, it } from "vitest";
import { GA4_EDIT_SCOPE, hasGa4EditScope } from "@/shared/ga4";
import {
  normalizeProvisionAccountId,
  readCookieValue,
  resolveProvisionReturnPath,
  validateStoredProvisionReturnPath,
} from "./provisionCallback";

describe("GA4 provision callback helpers", () => {
  it("parses analytics.edit scope from comma or space separated strings", () => {
    expect(hasGa4EditScope(undefined)).toBe(false);
    expect(
      hasGa4EditScope("https://www.googleapis.com/auth/analytics.readonly"),
    ).toBe(false);
    expect(
      hasGa4EditScope(
        `openid,https://www.googleapis.com/auth/analytics.readonly,${GA4_EDIT_SCOPE}`,
      ),
    ).toBe(true);
    expect(hasGa4EditScope(`openid ${GA4_EDIT_SCOPE}`)).toBe(true);
  });

  it("restricts provision return paths to same-project routes", () => {
    expect(resolveProvisionReturnPath("/p/proj-1/ga4-insights", "proj-1")).toBe(
      "/p/proj-1/ga4-insights",
    );
    expect(resolveProvisionReturnPath("https://evil.example", "proj-1")).toBe(
      "/p/proj-1/settings",
    );
    expect(resolveProvisionReturnPath("/p/other-proj/settings", "proj-1")).toBe(
      "/p/proj-1/settings",
    );
    expect(validateStoredProvisionReturnPath("/p/proj-1/settings")).toBe(
      "/p/proj-1/settings",
    );
    expect(validateStoredProvisionReturnPath("//evil.example")).toBe(
      "/projects",
    );
  });

  it("normalizes GA account IDs from Google ToS callbacks", () => {
    expect(normalizeProvisionAccountId("123456")).toBe("accounts/123456");
    expect(normalizeProvisionAccountId("accounts/7890")).toBe("accounts/7890");
    expect(normalizeProvisionAccountId("invalid/path")).toBeUndefined();
    expect(normalizeProvisionAccountId("")).toBeUndefined();
  });

  it("extracts named cookie values safely", () => {
    expect(
      readCookieValue(
        "session=abc; ga4_provision_return=%2Fp%2Fproj-1%2Fsettings",
        "ga4_provision_return",
      ),
    ).toBe("/p/proj-1/settings");
    expect(readCookieValue(null, "ga4_provision_return")).toBeUndefined();
  });
});
