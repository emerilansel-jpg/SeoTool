import * as React from "react";
import { Check, Copy, X } from "lucide-react";
import { toast } from "sonner";
import {
  buildGtagSnippet,
  type CreatedGa4TagInfo,
} from "./ga4-provision-draft";

export function CreatedGa4TagNotice({
  tag,
  onDismiss,
}: {
  tag: CreatedGa4TagInfo;
  onDismiss: () => void;
}) {
  const [copiedId, setCopiedId] = React.useState(false);
  const [copiedSnippet, setCopiedSnippet] = React.useState(false);

  if (!tag.measurementId) return null;

  const snippet = buildGtagSnippet(tag.measurementId);

  async function copyText(text: string, which: "id" | "snippet") {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "id") {
        setCopiedId(true);
        window.setTimeout(() => setCopiedId(false), 1800);
      } else {
        setCopiedSnippet(true);
        window.setTimeout(() => setCopiedSnippet(false), 1800);
      }
      toast.success(
        which === "id" ? "Measurement ID copied" : "Google tag snippet copied",
      );
    } catch {
      toast.error("Couldn't copy to clipboard");
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-primary/25 bg-primary/5 p-3.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-base-content">
            Install tracking tag on your website
          </p>
          <p className="mt-0.5 text-base-content/70">
            GA4 data will start appearing once this Google tag is added inside{" "}
            <code className="font-mono">&lt;head&gt;</code> on{" "}
            {tag.defaultUri ?? "your website"}.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-xs btn-square shrink-0"
          aria-label="Dismiss setup instructions"
          onClick={onDismiss}
        >
          <X className="size-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-base-300 bg-base-100 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-base-content/60">Measurement ID:</span>
          <code className="font-mono text-sm font-semibold text-base-content">
            {tag.measurementId}
          </code>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-xs gap-1"
          onClick={() => void copyText(tag.measurementId ?? "", "id")}
        >
          {copiedId ? (
            <Check className="size-3.5 text-success" />
          ) : (
            <Copy className="size-3.5" />
          )}
          {copiedId ? "Copied" : "Copy ID"}
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="font-medium text-base-content/75">
            Google tag (gtag.js)
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-xs gap-1"
            onClick={() => void copyText(snippet, "snippet")}
          >
            {copiedSnippet ? (
              <Check className="size-3.5 text-success" />
            ) : (
              <Copy className="size-3.5" />
            )}
            {copiedSnippet ? "Copied snippet" : "Copy snippet"}
          </button>
        </div>
        <pre className="overflow-x-auto rounded-md border border-base-300 bg-base-100 p-2.5 font-mono text-[11px] leading-relaxed text-base-content/85">
          {snippet}
        </pre>
      </div>
    </div>
  );
}
