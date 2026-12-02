import { describe, expect, it } from "vitest";
import { resolveSerpItemTarget } from "./serp-target";

describe("resolveSerpItemTarget", () => {
  it("extracts real website domain, url, and website_name when Google wraps link as google.com/goto", () => {
    const resolved = resolveSerpItemTarget({
      domain: "google.com",
      url: "https://google.com/goto?url=CAESkAEBx...&gsessionid=abc",
      breadcrumb: "https://thekyb.com › blog › supply-chain-compliance-for...",
      website_name: "The KYB",
    });

    expect(resolved).toEqual({
      domain: "thekyb.com",
      url: "https://thekyb.com",
      websiteName: "The KYB",
    });
  });

  it("strips www and preserves website_name when direct subdomain breadcrumb exists", () => {
    const resolved = resolveSerpItemTarget({
      domain: "google.com",
      url: "https://google.com/goto?url=CAES...",
      breadcrumb:
        "https://www.davisforestinvestigations.com › blog › vendor-due-diligence",
      website_name: "Davis & Forest Investigative Group",
    });

    expect(resolved).toEqual({
      domain: "davisforestinvestigations.com",
      url: "https://www.davisforestinvestigations.com",
      websiteName: "Davis & Forest Investigative Group",
    });
  });

  it("unwraps google.com/url?q= redirects directly", () => {
    const resolved = resolveSerpItemTarget({
      domain: "www.google.com",
      url: "https://www.google.com/url?q=https://sourcingbytes.com/b2b-verify&sa=U",
      breadcrumb: null,
      website_name: "SourcingBytes",
    });

    expect(resolved).toEqual({
      domain: "sourcingbytes.com",
      url: "https://sourcingbytes.com/b2b-verify",
      websiteName: "SourcingBytes",
    });
  });

  it("preserves direct non-google SERP URLs and normalizes domain", () => {
    const resolved = resolveSerpItemTarget({
      domain: "www.reddit.com",
      url: "https://www.reddit.com/r/seo/comments/123",
      breadcrumb: "https://www.reddit.com › r › seo",
      website_name: "Reddit",
    });

    expect(resolved).toEqual({
      domain: "reddit.com",
      url: "https://www.reddit.com/r/seo/comments/123",
      websiteName: "Reddit",
    });
  });
});
