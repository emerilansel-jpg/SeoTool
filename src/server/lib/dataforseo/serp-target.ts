const GOOGLE_WRAPPER_HOST_RE = /^(?:www\.)?google\.[a-z.]+$/i;

function parseHostCandidate(raw: string | null | undefined): {
  host: string | null;
  url: string | null;
} {
  const trimmed = raw?.trim();
  if (!trimmed) return { host: null, url: null };
  try {
    const parsed = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    const host = parsed.hostname.toLowerCase();
    if (!host.includes(".")) return { host: null, url: null };
    return { host, url: `${parsed.protocol}//${host}` };
  } catch {
    return { host: null, url: null };
  }
}

function unwrapGoogleRedirectUrl(
  rawUrl: string | null | undefined,
): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (
      GOOGLE_WRAPPER_HOST_RE.test(parsed.hostname) &&
      (parsed.pathname.startsWith("/goto") ||
        parsed.pathname.startsWith("/url"))
    ) {
      const target =
        parsed.searchParams.get("q") ?? parsed.searchParams.get("url");
      if (target && /^https?:\/\//i.test(target)) {
        return target;
      }
      return null;
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
}

function isGoogleWrapperTarget(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return (
      GOOGLE_WRAPPER_HOST_RE.test(parsed.hostname) &&
      (parsed.pathname === "/" ||
        parsed.pathname.startsWith("/goto") ||
        parsed.pathname.startsWith("/url"))
    );
  } catch {
    return GOOGLE_WRAPPER_HOST_RE.test(raw.trim());
  }
}

/**
 * Resolves an organic SERP item's real domain, clickable URL, and website name.
 * Google increasingly wraps SERP links as `https://google.com/goto?url=...`,
 * reporting `domain: "google.com"` while placing the real site in `breadcrumb`
 * and `website_name`.
 */
export function resolveSerpItemTarget(item: {
  domain?: string | null;
  url?: string | null;
  breadcrumb?: string | null;
  website_name?: string | null;
}): {
  domain: string | null;
  url: string | null;
  websiteName: string | null;
} {
  const unwrappedUrl = unwrapGoogleRedirectUrl(item.url);
  if (unwrappedUrl && !isGoogleWrapperTarget(unwrappedUrl)) {
    const parsedUrl = parseHostCandidate(unwrappedUrl);
    const rawDomain = item.domain?.trim().toLowerCase();
    const chosenHost =
      rawDomain && !GOOGLE_WRAPPER_HOST_RE.test(rawDomain)
        ? rawDomain
        : parsedUrl.host;
    const domain = chosenHost ? chosenHost.replace(/^www\./, "") : null;
    return {
      domain,
      url: unwrappedUrl,
      websiteName: item.website_name?.trim() || domain,
    };
  }

  // Fallback when Google wrapped the URL as `https://google.com/goto?...`:
  // inspect breadcrumb (e.g. "https://thekyb.com › blog › ...") and website_name.
  const breadcrumbHead = item.breadcrumb?.split("›")[0]?.trim().split(/\s+/)[0];
  const fromBreadcrumb = parseHostCandidate(breadcrumbHead);
  if (
    fromBreadcrumb.host &&
    !GOOGLE_WRAPPER_HOST_RE.test(fromBreadcrumb.host)
  ) {
    const domain = fromBreadcrumb.host.replace(/^www\./, "");
    return {
      domain,
      url: fromBreadcrumb.url,
      websiteName: item.website_name?.trim() || domain,
    };
  }

  const websiteCandidate = item.website_name?.trim();
  if (websiteCandidate && !/\s/.test(websiteCandidate)) {
    const fromSiteName = parseHostCandidate(websiteCandidate);
    if (fromSiteName.host && !GOOGLE_WRAPPER_HOST_RE.test(fromSiteName.host)) {
      const domain = fromSiteName.host.replace(/^www\./, "");
      return {
        domain,
        url: fromSiteName.url,
        websiteName: websiteCandidate,
      };
    }
  }

  const rawDomain = item.domain?.trim().toLowerCase() || null;
  const fallbackDomain =
    rawDomain && !GOOGLE_WRAPPER_HOST_RE.test(rawDomain)
      ? rawDomain.replace(/^www\./, "")
      : null;
  return {
    domain: fallbackDomain,
    url: fallbackDomain ? `https://${fallbackDomain}` : (item.url ?? null),
    websiteName: item.website_name?.trim() || fallbackDomain,
  };
}
