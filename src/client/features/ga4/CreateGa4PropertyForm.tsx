import * as React from "react";
import { getIsoCountryCode } from "@/shared/keyword-locations";
import type { ProjectSummary } from "@/client/features/projects/types";
import {
  getDefaultCurrencyCode,
  getDefaultTimeZone,
  normalizeWebsiteUrl,
} from "./ga4-provision-draft";

const CREATE_NEW_GA_ACCOUNT_VALUE = "__create_new__";

const COMMON_TIME_ZONES = [
  "UTC",
  "Asia/Jakarta",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Kolkata",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Toronto",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Europe/Amsterdam",
  "Australia/Sydney",
];

const COMMON_CURRENCIES = [
  { code: "USD", label: "USD — US Dollar" },
  { code: "IDR", label: "IDR — Indonesian Rupiah" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "AUD", label: "AUD — Australian Dollar" },
  { code: "SGD", label: "SGD — Singapore Dollar" },
  { code: "CAD", label: "CAD — Canadian Dollar" },
  { code: "INR", label: "INR — Indian Rupee" },
  { code: "JPY", label: "JPY — Japanese Yen" },
  { code: "MYR", label: "MYR — Malaysian Ringgit" },
  { code: "PHP", label: "PHP — Philippine Peso" },
];

const COMMON_COUNTRIES = [
  { code: "ID", label: "Indonesia" },
  { code: "US", label: "United States" },
  { code: "GB", label: "United Kingdom" },
  { code: "AU", label: "Australia" },
  { code: "SG", label: "Singapore" },
  { code: "CA", label: "Canada" },
  { code: "DE", label: "Germany" },
  { code: "FR", label: "France" },
  { code: "NL", label: "Netherlands" },
  { code: "IN", label: "India" },
  { code: "JP", label: "Japan" },
  { code: "MY", label: "Malaysia" },
  { code: "PH", label: "Philippines" },
];

export type Ga4CreationAccountOption = {
  accountId: string;
  email: string | null;
  hasEditScope: boolean;
  gaAccounts: Array<{ accountId: string; displayName: string }>;
};

export type CreateGa4FormSubmission = {
  googleAccountId: string;
  googleAccountEmail: string | null;
  hasEditScope: boolean;
  gaAccountId?: string;
  existingAccountIds: string[];
  accountDisplayName?: string;
  regionCode: string;
  propertyName: string;
  websiteUrl: string;
  timeZone: string;
  currencyCode: string;
};

export function CreateGa4PropertyForm({
  accounts,
  project,
  pending,
  onSubmit,
  onCancel,
}: {
  accounts: Ga4CreationAccountOption[];
  project: ProjectSummary | null;
  pending: boolean;
  onSubmit: (values: CreateGa4FormSubmission) => void;
  onCancel: () => void;
}) {
  const defaultRegion = React.useMemo(() => {
    const iso = project
      ? getIsoCountryCode(project.locationCode).toUpperCase()
      : "US";
    return /^[A-Z]{2}$/.test(iso) ? iso : "US";
  }, [project]);

  const [selectedGoogleAccountId, setSelectedGoogleAccountId] = React.useState(
    () => accounts[0]?.accountId ?? "",
  );
  const activeAccount =
    accounts.find((entry) => entry.accountId === selectedGoogleAccountId) ??
    accounts[0];

  const availableGaAccounts = React.useMemo(
    () => activeAccount?.gaAccounts ?? [],
    [activeAccount],
  );
  const [selectedGaAccount, setSelectedGaAccount] = React.useState<string>(
    () => availableGaAccounts[0]?.accountId ?? CREATE_NEW_GA_ACCOUNT_VALUE,
  );
  React.useEffect(() => {
    if (
      availableGaAccounts.length > 0 &&
      selectedGaAccount !== CREATE_NEW_GA_ACCOUNT_VALUE &&
      !availableGaAccounts.some(
        (entry) => entry.accountId === selectedGaAccount,
      )
    ) {
      setSelectedGaAccount(availableGaAccounts[0].accountId);
    } else if (
      availableGaAccounts.length === 0 &&
      selectedGaAccount !== CREATE_NEW_GA_ACCOUNT_VALUE
    ) {
      setSelectedGaAccount(CREATE_NEW_GA_ACCOUNT_VALUE);
    }
  }, [availableGaAccounts, selectedGaAccount]);

  const detectedTimeZone = React.useMemo(() => getDefaultTimeZone(), []);
  const timeZoneOptions = React.useMemo(() => {
    const set = new Set([detectedTimeZone, ...COMMON_TIME_ZONES]);
    return Array.from(set);
  }, [detectedTimeZone]);

  const [accountDisplayName, setAccountDisplayName] = React.useState(
    () => project?.name?.trim() || "My Business",
  );
  const [regionCode, setRegionCode] = React.useState(defaultRegion);
  const [propertyName, setPropertyName] = React.useState(
    () => project?.name?.trim() || project?.domain?.trim() || "My Website",
  );
  const [websiteUrl, setWebsiteUrl] = React.useState(() =>
    normalizeWebsiteUrl(project?.domain),
  );
  const [timeZone, setTimeZone] = React.useState(detectedTimeZone);
  const [currencyCode, setCurrencyCode] = React.useState(() =>
    getDefaultCurrencyCode(defaultRegion),
  );

  const needsNewGaAccount =
    availableGaAccounts.length === 0 ||
    selectedGaAccount === CREATE_NEW_GA_ACCOUNT_VALUE;

  const countryOptions = React.useMemo(() => {
    if (COMMON_COUNTRIES.some((c) => c.code === regionCode)) {
      return COMMON_COUNTRIES;
    }
    return [{ code: regionCode, label: regionCode }, ...COMMON_COUNTRIES];
  }, [regionCode]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeAccount) return;

    onSubmit({
      googleAccountId: activeAccount.accountId,
      googleAccountEmail: activeAccount.email,
      hasEditScope: activeAccount.hasEditScope,
      gaAccountId: needsNewGaAccount ? undefined : selectedGaAccount,
      existingAccountIds: availableGaAccounts.map((a) => a.accountId),
      accountDisplayName: needsNewGaAccount
        ? accountDisplayName.trim() || propertyName.trim()
        : undefined,
      regionCode,
      propertyName: propertyName.trim(),
      websiteUrl: normalizeWebsiteUrl(websiteUrl),
      timeZone,
      currencyCode,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="rounded-lg border border-base-300 bg-base-200/40 p-3 text-xs leading-relaxed text-base-content/75">
        {needsNewGaAccount ? (
          <p>
            This Google login has no Google Analytics Account yet. After
            authorizing access, Google will briefly ask you to accept the Google
            Analytics Terms of Service before creating your property
            automatically.
          </p>
        ) : (
          <p>
            Creates a new GA4 property and Web Data Stream inside your selected
            Google Analytics Account and connects it to this project.
          </p>
        )}
        {activeAccount && !activeAccount.hasEditScope ? (
          <p className="mt-1.5 font-medium text-base-content">
            Submitting will ask Google once for Analytics management permission
            (<code className="font-mono">analytics.edit</code>).
          </p>
        ) : null}
      </div>

      {accounts.length > 1 ? (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-base-content/80">
            Google login
          </span>
          <select
            className="select select-bordered select-sm w-full"
            value={activeAccount?.accountId ?? ""}
            onChange={(event) => setSelectedGoogleAccountId(event.target.value)}
          >
            {accounts.map((entry) => (
              <option key={entry.accountId} value={entry.accountId}>
                {entry.email ?? entry.accountId}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {availableGaAccounts.length > 0 ? (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-base-content/80">
            Google Analytics Account
          </span>
          <select
            className="select select-bordered select-sm w-full"
            value={selectedGaAccount}
            onChange={(event) => setSelectedGaAccount(event.target.value)}
          >
            {availableGaAccounts.map((entry) => (
              <option key={entry.accountId} value={entry.accountId}>
                {entry.displayName} ({entry.accountId})
              </option>
            ))}
            <option value={CREATE_NEW_GA_ACCOUNT_VALUE}>
              + Create a new Google Analytics Account
            </option>
          </select>
        </label>
      ) : null}

      {needsNewGaAccount ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-base-content/80">
              Analytics Account name
            </span>
            <input
              type="text"
              required
              maxLength={100}
              className="input input-bordered input-sm w-full"
              value={accountDisplayName}
              onChange={(event) => setAccountDisplayName(event.target.value)}
              placeholder="My Business"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-base-content/80">
              Country
            </span>
            <select
              className="select select-bordered select-sm w-full"
              value={regionCode}
              onChange={(event) => {
                const nextRegion = event.target.value;
                setRegionCode(nextRegion);
                setCurrencyCode(getDefaultCurrencyCode(nextRegion));
              }}
            >
              {countryOptions.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-base-content/80">
            GA4 Property name
          </span>
          <input
            type="text"
            required
            maxLength={100}
            className="input input-bordered input-sm w-full"
            value={propertyName}
            onChange={(event) => setPropertyName(event.target.value)}
            placeholder="My Website"
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-base-content/80">
            Website URL
          </span>
          <input
            type="url"
            required
            className="input input-bordered input-sm w-full"
            value={websiteUrl}
            onChange={(event) => setWebsiteUrl(event.target.value)}
            placeholder="https://example.com"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-base-content/80">
            Reporting time zone
          </span>
          <select
            className="select select-bordered select-sm w-full"
            value={timeZone}
            onChange={(event) => setTimeZone(event.target.value)}
          >
            {timeZoneOptions.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-base-content/80">
            Currency
          </span>
          <select
            className="select select-bordered select-sm w-full"
            value={currencyCode}
            onChange={(event) => setCurrencyCode(event.target.value)}
          >
            {COMMON_CURRENCIES.map((currency) => (
              <option key={currency.code} value={currency.code}>
                {currency.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={pending || !activeAccount}
        >
          {pending
            ? "Creating GA4 property…"
            : activeAccount?.hasEditScope
              ? "Create & connect GA4 property"
              : "Authorize & create property"}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onCancel}
          disabled={pending}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
