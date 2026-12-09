import type { ReactNode } from "react";
import { GoogleGlyph } from "@/client/features/gsc/GoogleGlyph";
import { CreatedGa4TagNotice } from "@/client/features/ga4/CreatedGa4TagNotice";
import type { CreatedGa4TagInfo } from "@/client/features/ga4/ga4-provision-draft";

export type Ga4CardStatus = "connected" | "disconnected" | "setup_required";

export function Ga4IntegrationCard({
  status,
  children,
}: {
  status?: Ga4CardStatus;
  children: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-base-300 bg-base-100">
      <div className="flex items-start justify-between gap-4 p-5 sm:p-6">
        <h2 className="text-base font-semibold leading-tight">
          Google Analytics 4
        </h2>
        {status ? <Ga4StatusPill status={status} /> : null}
      </div>
      <div className="border-t border-base-300 p-5 sm:p-6">{children}</div>
    </div>
  );
}

function Ga4StatusPill({ status }: { status: Ga4CardStatus }) {
  const connected = status === "connected";
  const setupRequired = status === "setup_required";
  return (
    <span
      className={[
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        connected
          ? "border-success/30 bg-success/10 text-success"
          : setupRequired
            ? "border-warning/30 bg-warning/10 text-warning"
            : "border-base-300 bg-base-200 text-base-content/60",
      ].join(" ")}
    >
      <span
        className={[
          "size-1.5 rounded-full",
          connected
            ? "bg-success"
            : setupRequired
              ? "bg-warning"
              : "bg-base-content/40",
        ].join(" ")}
      />
      {connected
        ? "Connected"
        : setupRequired
          ? "Setup required"
          : "Not connected"}
    </span>
  );
}

export function Ga4ConnectedState({
  propertyName,
  propertyId,
  connectedByEmail,
  createdTag,
  onDismissTag,
  onChange,
  onDisconnect,
  disconnecting,
}: {
  propertyName: string;
  propertyId: string;
  connectedByEmail: string | null;
  createdTag: CreatedGa4TagInfo | null;
  onDismissTag: () => void;
  onChange: () => void;
  onDisconnect: () => void;
  disconnecting: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 rounded-lg border border-base-300 bg-base-200/40 p-3.5">
        <div className="grid size-9 shrink-0 place-items-center rounded-md border border-base-300 bg-base-100">
          <GoogleGlyph className="size-[18px]" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{propertyName}</p>
          <p className="truncate font-mono text-xs text-base-content/55">
            {propertyId}
          </p>
          {connectedByEmail ? (
            <p className="truncate text-xs text-base-content/55">
              Connected by {connectedByEmail}
            </p>
          ) : null}
        </div>
      </div>
      {createdTag && createdTag.propertyId === propertyId ? (
        <CreatedGa4TagNotice tag={createdTag} onDismiss={onDismissTag} />
      ) : null}
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={onChange}
        >
          Change property
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm text-error hover:bg-error/10"
          onClick={onDisconnect}
          disabled={disconnecting}
        >
          Disconnect
        </button>
      </div>
    </div>
  );
}
