import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  getErrorCode,
  getStandardErrorMessage,
} from "@/client/lib/error-messages";
import {
  researchKeywordsProBacklinks,
  researchKeywordsProOverview,
  researchKeywordsProSerpChunk,
} from "@/serverFunctions/keyword-research-pro";
import type {
  KeywordResearchProBillingMode,
  KeywordResearchProMode,
  KeywordResearchProResult,
} from "@/shared/keyword-research-pro";
import {
  chunkProKeywords,
  markPendingProRowsFailed,
  mergeProBacklinks,
  mergeProSerpChunk,
} from "./keywordResearchProState";
import { buildProRunSignature } from "./useKeywordProHistory";

const SERP_CHUNK_SIZE = 3;

export type ProResearchError = {
  message: string;
  isCreditsError: boolean;
};

type UseKeywordProRunnerParams = {
  projectId: string;
  keywords: string[];
  mode: KeywordResearchProMode;
  billingMode: KeywordResearchProBillingMode;
  locationCode: number | undefined;
  byokConfigured: boolean;
  addRun: (result: KeywordResearchProResult) => void;
  onSelectSignature: (signature: string) => void;
};

export function useKeywordProRunner({
  projectId,
  keywords,
  mode,
  billingMode,
  locationCode,
  byokConfigured,
  addRun,
  onSelectSignature,
}: UseKeywordProRunnerParams) {
  const [latestResult, setLatestResult] =
    useState<KeywordResearchProResult | null>(null);
  const [isResearching, setIsResearching] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [researchError, setResearchError] = useState<ProResearchError | null>(
    null,
  );
  const runTokenRef = useRef(0);

  const runProResearch = async () => {
    if (keywords.length === 0) return;
    if (billingMode === "byok" && !byokConfigured) {
      toast.error(
        "Please configure your Search API key in Settings > BYOK Integrations",
      );
      return;
    }

    const token = ++runTokenRef.current;
    const isStale = () => runTokenRef.current !== token;

    setIsResearching(true);
    setResearchError(null);
    setProgressLabel(
      `Fetching search volume, trends, CPC & intent for ${keywords.length} keyword${keywords.length === 1 ? "" : "s"}…`,
    );

    let workingResult: KeywordResearchProResult | null = null;
    try {
      const overviewResult = await researchKeywordsProOverview({
        data: {
          projectId,
          keywords,
          mode,
          billingMode,
          locationCode,
        },
      });
      if (isStale()) return;

      workingResult = overviewResult;
      const runSig = buildProRunSignature(overviewResult);
      setLatestResult(overviewResult);
      onSelectSignature(runSig);

      const chunks = chunkProKeywords(keywords, SERP_CHUNK_SIZE);
      let completedCount = 0;
      for (const chunk of chunks) {
        if (isStale()) return;
        setProgressLabel(
          `Checking live SERP & KGR: ${completedCount} / ${keywords.length} keywords completed…`,
        );
        const chunkEntries = await researchKeywordsProSerpChunk({
          data: {
            projectId,
            keywords: chunk,
            locationCode: overviewResult.locationCode ?? locationCode,
            languageCode: overviewResult.languageCode,
            billingMode,
          },
        });
        if (isStale()) return;

        workingResult = mergeProSerpChunk(workingResult, chunkEntries);
        completedCount += chunk.length;
        setLatestResult(workingResult);
      }

      const rowsWithCompetitors = workingResult.rows.filter(
        (row) => row.competitors.length > 0,
      );
      if (rowsWithCompetitors.length > 0) {
        if (isStale()) return;
        setProgressLabel(
          mode === "full"
            ? "Enriching live DA & backlink metrics (PR, DA, links, RD, spam)…"
            : "Checking competitor Domain Authority (DA) & low-DA Weak Spots…",
        );
        const enrichments = await researchKeywordsProBacklinks({
          data: {
            projectId,
            mode,
            billingMode,
            rows: rowsWithCompetitors.map((row) => ({
              keyword: row.keyword,
              kgr: row.kgr,
              keywordDifficulty: row.keywordDifficulty,
              contentScore: row.contentScore,
              weakSerpCount: row.weakSerpCount,
              competitors: row.competitors.map((competitor) => ({
                position: competitor.position,
                title: competitor.title,
                websiteName: competitor.websiteName,
                url: competitor.url,
                domain: competitor.domain,
                exactTitleMatch: competitor.exactTitleMatch,
                isWeak: competitor.isWeak,
                weakReasons: competitor.weakReasons,
              })),
            })),
          },
        });
        if (isStale()) return;

        workingResult = mergeProBacklinks(workingResult, enrichments);
      }

      const sortedFinal: KeywordResearchProResult = {
        ...workingResult,
        rows: workingResult.rows.toSorted(
          (left, right) => left.totalScore - right.totalScore,
        ),
      };
      setLatestResult(sortedFinal);
      addRun(sortedFinal);
      onSelectSignature(buildProRunSignature(sortedFinal));
    } catch (error) {
      if (isStale()) return;
      const message = getStandardErrorMessage(
        error,
        "Keyword research could not be completed",
      );
      const isCreditsError = getErrorCode(error) === "INSUFFICIENT_CREDITS";
      setResearchError({ message, isCreditsError });
      toast.error(message);

      if (workingResult) {
        const partialResult = markPendingProRowsFailed(workingResult);
        setLatestResult(partialResult);
        addRun(partialResult);
      }
    } finally {
      if (!isStale()) {
        setIsResearching(false);
        setProgressLabel(null);
      }
    }
  };

  return {
    latestResult,
    setLatestResult,
    isResearching,
    progressLabel,
    researchError,
    runProResearch,
  };
}
