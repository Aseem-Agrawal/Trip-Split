"use client";

import { X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

const emptySubscribe = () => () => {};

export function Brand({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <Link aria-label="TripSplit home" className={className ? `brand ${className}` : "brand"} href="/">
      <Image
        alt=""
        aria-hidden="true"
        className="brand-logo-icon"
        height={32}
        src="/brand/logo-icon.png?v=3"
        unoptimized
        width={32}
      />
      {!compact && <span>tripsplit</span>}
    </Link>
  );
}

export function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  if (!isClient) return null;

  return createPortal(
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        aria-labelledby="modal-title"
        aria-modal="true"
        className="modal-card"
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
      >
        <button aria-label="Close dialog" className="icon-button modal-close" onClick={onClose}>
          <X size={18} />
        </button>
        <h2 id="modal-title">{title}</h2>
        <p className="muted">{description}</p>
        {children}
      </section>
    </div>,
    document.body,
  );
}

export function AlertMessage({
  children,
  kind = "error",
}: {
  children: ReactNode;
  kind?: "error" | "success" | "info";
}) {
  return <p className={`alert-message alert-${kind}`}>{children}</p>;
}

export function formatDate(value: string, options?: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...options,
    timeZone: options?.timeZone ?? "Asia/Kolkata",
  }).format(
    new Date(value),
  );
}

export function formatMoney(paise: number, currency = "INR") {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}
