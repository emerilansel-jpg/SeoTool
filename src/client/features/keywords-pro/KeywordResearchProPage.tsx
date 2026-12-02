import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, KeyRound, Search } from "lucide-react";
import { KeywordResearchLoadingState } from "@/client/features/keywords/page/KeywordResearchLoadingState";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { getByokSettings } from "@/serverFunctions/byok";
import { getMembershipStatus } from "@/serverFunctions/membership";
import { BILLING_ROUTE } from "@/shared/billing";
import { LOCATION_OPTIONS } from "@/shared/keyword-locations";
import {
  estimateKeywordResearchProCost,
  type KeywordResearchProBillingMode,
  type KeywordResearchProMode,
} from "@/shared/keyword-research-pro";
import {
  ProByokStatus,
  ProMembershipGate,
  RecentProRunsStrip,
} from "./KeywordResearchProParts";
import { ResearchResults } from "./KeywordResearchProResults";
import {
  buildProRunSignature,
  useKeywordProHistory,
} from "./useKeywordProHistory";
import { useKeywordProRunner } from "./useKeywordProRunner";

type Props = {
  projectId: string;
};

function parseKeywords(value: string, limit: number) {
  return [
    ...new Set(
      value
        .split(/[\n,]/)
        .map((keyword) => keyword.trim())
        .filter(Boolean),
    ),
  ].slice(0, limit);
}

function money(value: number) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(value);
}

export function KeywordResearchProPage({ projectId }: Props) {
  const hosted = isHostedClientAuthMode();
  const isE2EBypass =
    import.meta.env.BYPASS_AUTH === "true" ||
    (typeof window !== "undefined" &&
      Reflect.get(window, "__E2E_BYPASS_AUTH") === true);
  const membership = useQuery({
    queryKey: ["membership-status"],
    queryFn: () => getMembershipStatus(),
    enabled: hosted && !isE2EBypass,
  });

  const byokQuery = useQuery({
    queryKey: ["byok-settings"],
    queryFn: () => getByokSettings(),
    enabled: hosted && !isE2EBypass,
  });

  const [keywordText, setKeywordText] = useState("");
  const [mode, setMode] = useState<KeywordResearchProMode>("basic");
  const [billingMode, setBillingMode] =
    useState<KeywordResearchProBillingMode>("standard");

  useEffect(() => {
    if (byokQuery.data?.dataforseoConfigured) {
      setBillingMode("byok");
    }
  }, [byokQuery.data?.dataforseoConfigured]);

  const [locationCode, setLocationCode] = useState<number | undefined>();
  const {
    history: runHistory,
    isLoaded: historyLoaded,
    addRun,
    removeRun,
  } = useKeywordProHistory(projectId);
  const [activeRunSignature, setActiveRunSignature] = useState<string | null>(
    null,
  );
  const hasAutoSelectedHistoryRef = useRef(false);

  useEffect(() => {
    if (!historyLoaded || hasAutoSelectedHistoryRef.current) return;
    hasAutoSelectedHistoryRef.current = true;
    if (runHistory[0]) {
      setActiveRunSignature(runHistory[0].signature);
    }
  }, [historyLoaded, runHistory]);

  const keywordLimit = mode === "basic" ? 25 : 10;
  const keywords = useMemo(
    () => parseKeywords(keywordText, keywordLimit),
    [keywordLimit, keywordText],
  );
  const estimate = estimateKeywordResearchProCost(
    Math.max(1, keywords.length),
    mode,
    billingMode,
  );

  const {
    latestResult,
    setLatestResult,
    isResearching,
    progressLabel,
    researchError,
    runProResearch,
  } = useKeywordProRunner({
    projectId,
    keywords,
    mode,
    billingMode,
    locationCode,
    byokConfigured: Boolean(byokQuery.data?.dataforseoConfigured),
    addRun,
    onSelectSignature: setActiveRunSignature,
  });

  const activeResult = useMemo(() => {
    if (!activeRunSignature) return null;
    if (
      latestResult &&
      buildProRunSignature(latestResult) === activeRunSignature
    ) {
      return latestResult;
    }
    return (
      runHistory.find((item) => item.signature === activeRunSignature)
        ?.result ?? null
    );
  }, [activeRunSignature, latestResult, runHistory]);

  const handleCloseRunTab = (signature: string, timestamp: number) => {
    if (activeRunSignature === signature) {
      const index = runHistory.findIndex(
        (item) => item.signature === signature,
      );
      const next = runHistory[index + 1] ?? runHistory[index - 1] ?? null;
      setActiveRunSignature(next ? next.signature : null);
      if (!next) setLatestResult(null);
    }
    removeRun(timestamp);
  };

  if (hosted && !isE2EBypass && membership.isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center">
        <span className="loading loading-spinner loading-md" />
      </div>
    );
  }

  if (hosted && !isE2EBypass && !membership.data?.hasFeatureAccess) {
    return <ProMembershipGate projectId={projectId} />;
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void runProResearch();
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={submit}
        className="rounded-2xl border border-base-300 bg-base-100 p-4 shadow-sm md:p-6"
      >
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <div className="space-y-2">
            <label className="text-sm font-semibold" htmlFor="krp-keywords">
              Keywords{" "}
              <span className="font-normal text-base-content/50">
                (up to {keywordLimit})
              </span>
            </label>
            <textarea
              id="krp-keywords"
              value={keywordText}
              onChange={(event) => setKeywordText(event.target.value)}
              className="textarea textarea-bordered min-h-40 w-full"
              placeholder={
                "best seo tools for agencies\nlocal rank tracker\nkeyword research software"
              }
            />
            <p className="text-xs text-base-content/50">
              One keyword per line. Duplicate keywords are removed
              automatically.
            </p>
          </div>

          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">Research depth</legend>
              <label className="flex cursor-pointer gap-3 rounded-xl border border-base-300 p-3 has-checked:border-primary has-checked:bg-primary/5">
                <input
                  type="radio"
                  className="radio radio-primary radio-sm mt-0.5"
                  checked={mode === "basic"}
                  onChange={() => setMode("basic")}
                />
                <span>
                  <span className="block text-sm font-medium">Basic</span>
                  <span className="text-xs text-base-content/60">
                    KGR, title gaps, Forum/UGC &amp; low-DA weak spots, and
                    website Domain Authority (DA).
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer gap-3 rounded-xl border border-base-300 p-3 has-checked:border-primary has-checked:bg-primary/5">
                <input
                  type="radio"
                  className="radio radio-primary radio-sm mt-0.5"
                  checked={mode === "full"}
                  onChange={() => setMode("full")}
                />
                <span>
                  <span className="block text-sm font-medium">
                    Full + backlinks
                  </span>
                  <span className="text-xs text-base-content/60">
                    Adds page/domain rank, links, referring domains and spam.
                  </span>
                </span>
              </label>
            </fieldset>

            <label className="form-control gap-1">
              <span className="text-sm font-semibold">Market</span>
              <select
                className="select select-bordered w-full"
                value={locationCode ?? ""}
                onChange={(event) =>
                  setLocationCode(
                    event.target.value ? Number(event.target.value) : undefined,
                  )
                }
              >
                <option value="">Project default</option>
                {LOCATION_OPTIONS.map((location) => (
                  <option key={location.code} value={location.code}>
                    {location.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="mt-5 grid gap-4 border-t border-base-300 pt-5 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={`btn btn-sm ${billingMode === "standard" ? "btn-primary" : "btn-ghost border-base-300"}`}
                onClick={() => setBillingMode("standard")}
              >
                Standard Credits
              </button>
              <button
                type="button"
                className={`btn btn-sm ${billingMode === "byok" ? "btn-primary" : "btn-ghost border-base-300"}`}
                onClick={() => setBillingMode("byok")}
              >
                <KeyRound className="size-4" /> BYOK (Discounted Credits)
              </button>
            </div>
            {billingMode === "byok" ? (
              <ProByokStatus
                configured={Boolean(byokQuery.data?.dataforseoConfigured)}
                prefix={byokQuery.data?.dataforseoPrefix}
              />
            ) : null}
            <p className="text-xs text-base-content/60">
              Estimated total: <strong>{money(estimate.totalOutlay)}</strong>
              {billingMode === "byok"
                ? ` (${money(estimate.raw)} paid directly on your API account + ${money(estimate.seoToolCharge)} SeoTool fee)`
                : " from SeoTool credits"}
              . Actual billing follows the provider's task cost.
            </p>
          </div>
          <button
            type="submit"
            className="btn btn-primary min-w-40"
            disabled={
              isResearching ||
              keywords.length === 0 ||
              (billingMode === "byok" && !byokQuery.data?.dataforseoConfigured)
            }
          >
            {isResearching ? (
              <span className="loading loading-spinner loading-sm" />
            ) : (
              <Search className="size-4" />
            )}
            {isResearching ? "Researching…" : "Run research"}
          </button>
        </div>
      </form>

      <RecentProRunsStrip
        runs={runHistory}
        activeSignature={activeRunSignature}
        onSelect={setActiveRunSignature}
        onClose={handleCloseRunTab}
      />

      {researchError ? (
        <div
          role="alert"
          className="rounded-xl border border-error/30 bg-error/10 p-4 text-error space-y-3"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <p className="text-sm">{researchError.message}</p>
          </div>
          {researchError.isCreditsError ? (
            <Link to={BILLING_ROUTE} className="btn btn-sm">
              Go to Billing
            </Link>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void runProResearch()}
              disabled={isResearching || keywords.length === 0}
            >
              Try again
            </button>
          )}
        </div>
      ) : null}

      {isResearching && !activeResult ? (
        <div className="space-y-3">
          {progressLabel ? (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-primary/25 bg-primary/[0.05] px-4 py-2.5 text-sm text-base-content"
            >
              <span className="loading loading-spinner loading-xs text-primary shrink-0" />
              <span className="font-medium">{progressLabel}</span>
            </div>
          ) : null}
          <KeywordResearchLoadingState />
        </div>
      ) : activeResult ? (
        <ResearchResults
          projectId={projectId}
          result={activeResult}
          progressLabel={isResearching ? progressLabel : null}
        />
      ) : null}
    </div>
  );
}
