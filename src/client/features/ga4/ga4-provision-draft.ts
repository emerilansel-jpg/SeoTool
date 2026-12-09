import { z } from "zod";

const DRAFT_STORAGE_PREFIX = "seotool:ga4-provision-draft:";
const CREATED_TAG_STORAGE_PREFIX = "seotool:ga4-created-tag:";

const ga4CreateDraftSchema = z.object({
  projectId: z.string().min(1),
  googleAccountId: z.string().min(1).optional(),
  gaAccountId: z.string().min(1).optional(),
  existingAccountIds: z.array(z.string()).optional(),
  accountDisplayName: z.string().optional(),
  regionCode: z.string().optional(),
  propertyName: z.string().min(1),
  websiteUrl: z.string().min(1),
  timeZone: z.string().min(1),
  currencyCode: z.string().min(1),
});

const createdGa4TagSchema = z.object({
  propertyId: z.string().min(1),
  propertyName: z.string().min(1),
  measurementId: z.string().nullable(),
  defaultUri: z.string().nullable(),
});

export type Ga4CreateDraft = z.infer<typeof ga4CreateDraftSchema>;
export type CreatedGa4TagInfo = z.infer<typeof createdGa4TagSchema>;

export function normalizeWebsiteUrl(raw: string | null | undefined): string {
  const trimmed = raw?.trim();
  if (!trimmed) return "https://";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/+/, "")}`;
}

export function getDefaultTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

const REGION_TO_CURRENCY: Record<string, string> = {
  ID: "IDR",
  US: "USD",
  GB: "GBP",
  AU: "AUD",
  SG: "SGD",
  CA: "CAD",
  IN: "INR",
  JP: "JPY",
  MY: "MYR",
  PH: "PHP",
  DE: "EUR",
  FR: "EUR",
  NL: "EUR",
  ES: "EUR",
  IT: "EUR",
};

export function getDefaultCurrencyCode(regionCode?: string): string {
  const normalized = regionCode?.trim().toUpperCase();
  if (normalized && REGION_TO_CURRENCY[normalized]) {
    return REGION_TO_CURRENCY[normalized];
  }
  return "USD";
}

export function buildGtagSnippet(measurementId: string): string {
  return [
    `<!-- Google tag (gtag.js) -->`,
    `<script async src="https://www.googletagmanager.com/gtag/js?id=${measurementId}"></script>`,
    `<script>`,
    `  window.dataLayer = window.dataLayer || [];`,
    `  function gtag(){dataLayer.push(arguments);}`,
    `  gtag('js', new Date());`,
    `  gtag('config', '${measurementId}');`,
    `</script>`,
  ].join("\n");
}

export function buildGa4ProvisionCallbackUrl(href: string): string {
  const url = new URL(href);
  url.searchParams.set("ga4_provision", "scope");
  url.searchParams.delete("ga4_account_id");
  return url.toString();
}

export function saveGa4CreateDraft(draft: Ga4CreateDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${DRAFT_STORAGE_PREFIX}${draft.projectId}`,
      JSON.stringify(draft),
    );
  } catch {
    // Ignore storage quota or private-browsing failures.
  }
}

export function readGa4CreateDraft(projectId: string): Ga4CreateDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${DRAFT_STORAGE_PREFIX}${projectId}`,
    );
    if (!raw) return null;
    const parsed = ga4CreateDraftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.projectId !== projectId) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function clearGa4CreateDraft(projectId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${projectId}`);
  } catch {
    // Ignore
  }
}

export function saveCreatedGa4Tag(
  projectId: string,
  tag: CreatedGa4TagInfo,
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${CREATED_TAG_STORAGE_PREFIX}${projectId}`,
      JSON.stringify(tag),
    );
  } catch {
    // Ignore
  }
}

export function readCreatedGa4Tag(projectId: string): CreatedGa4TagInfo | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(
      `${CREATED_TAG_STORAGE_PREFIX}${projectId}`,
    );
    if (!raw) return null;
    const parsed = createdGa4TagSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function clearCreatedGa4Tag(projectId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(
      `${CREATED_TAG_STORAGE_PREFIX}${projectId}`,
    );
  } catch {
    // Ignore
  }
}

export type ProvisionReturnState = {
  mode: "scope" | "tos";
  accountId?: string;
};

export function readProvisionReturnParams(): ProvisionReturnState | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("ga4_provision");
  if (mode !== "scope" && mode !== "tos") return null;
  const accountId = params.get("ga4_account_id")?.trim() || undefined;
  return { mode, accountId };
}

export function clearProvisionReturnParamsFromUrl(): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (
    !url.searchParams.has("ga4_provision") &&
    !url.searchParams.has("ga4_account_id")
  ) {
    return;
  }
  url.searchParams.delete("ga4_provision");
  url.searchParams.delete("ga4_account_id");
  window.history.replaceState({}, "", url.toString());
}
