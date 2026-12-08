"use client";

import { useId, useMemo, useState } from "react";
import { formatMoney } from "@/components/ui";
import { playMechanicalClick } from "@/lib/retroSfx";
import {
  calculateBalancesAndSettlement,
  calculateRawPairwiseDebts,
  type SettlementTransfer,
} from "@/lib/settlement";
import type { ExpenseSplit, TripExpense, TripMember } from "@/lib/trip-types";

type NetworkNode = {
  member: TripMember;
  x: number;
  y: number;
};

type NetworkEdge = {
  transfer: SettlementTransfer;
  path: string;
  labelX: number;
  labelY: number;
};

type LabelBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

const viewWidth = 640;
const viewHeight = 480;
const centerX = viewWidth / 2;
const centerY = 236;
const orbitRadius = 153;
const nodeRadius = 30;

function shortName(name: string) {
  return name.length > 12 ? `${name.slice(0, 10)}…` : name;
}

function getEdgeGeometry(
  transfer: SettlementTransfer,
  hasReverse: boolean,
  from: NetworkNode,
  to: NetworkNode,
  nodes: NetworkNode[],
  occupiedLabels: LabelBox[],
): NetworkEdge {
  const deltaX = to.x - from.x;
  const deltaY = to.y - from.y;
  const distance = Math.hypot(deltaX, deltaY);
  const directionX = deltaX / distance;
  const directionY = deltaY / distance;
  const startX = from.x + directionX * nodeRadius;
  const startY = from.y + directionY * nodeRadius;
  const endX = to.x - directionX * nodeRadius;
  const endY = to.y - directionY * nodeRadius;
  const curve = hasReverse ? 48 : 26;
  const controlX = (startX + endX) / 2 - directionY * curve;
  const controlY = (startY + endY) / 2 + directionX * curve;
  const pointAt = (progress: number) => {
    const remaining = 1 - progress;
    return {
      x: remaining ** 2 * startX +
        2 * remaining * progress * controlX +
        progress ** 2 * endX,
      y: remaining ** 2 * startY +
        2 * remaining * progress * controlY +
        progress ** 2 * endY,
    };
  };
  const candidates = [.5, .38, .62, .28, .72, .44, .56, .2, .8, .33, .67, .15, .85]
    .flatMap((progress) => {
      const point = pointAt(progress);
      const tangentX = 2 * (1 - progress) * (controlX - startX) +
        2 * progress * (endX - controlX);
      const tangentY = 2 * (1 - progress) * (controlY - startY) +
        2 * progress * (endY - controlY);
      const tangentLength = Math.hypot(tangentX, tangentY);
      const normalX = -tangentY / tangentLength;
      const normalY = tangentX / tangentLength;
      return [0, 26, -26, 52, -52, 76, -76].map((offset) => ({
        x: point.x + normalX * offset,
        y: point.y + normalY * offset,
        width: 88,
        height: 24,
      }));
    });
  const nodeObstacles = nodes.flatMap(({ member, x, y }) => [
    { x, y, width: 68, height: 68 },
    {
      x,
      y: y + 43,
      width: Math.min(120, Math.max(52, shortName(member.display_name).length * 9)),
      height: 20,
    },
  ]);
  const overlaps = (left: LabelBox, right: LabelBox) =>
    Math.abs(left.x - right.x) * 2 < left.width + right.width + 6 &&
    Math.abs(left.y - right.y) * 2 < left.height + right.height + 6;
  const scoredCandidates = candidates.map((candidate) => ({
    candidate,
    collisions: [...occupiedLabels, ...nodeObstacles].filter((box) => overlaps(candidate, box)).length,
  }));
  const label = scoredCandidates.find(({ collisions }) => collisions === 0)?.candidate ??
    scoredCandidates.reduce((best, candidate) =>
      candidate.collisions < best.collisions ? candidate : best,
    ).candidate;
  occupiedLabels.push(label);

  return {
    transfer,
    path: `M ${startX} ${startY} Q ${controlX} ${controlY} ${endX} ${endY}`,
    labelX: label.x,
    labelY: label.y,
  };
}

export default function DebtNetworkGraph({
  members,
  expenses,
  splits,
  currency,
}: {
  members: TripMember[];
  expenses: TripExpense[];
  splits: ExpenseSplit[];
  currency: string;
}) {
  const uniqueId = useId().replace(/:/g, "");
  const rawArrowId = `${uniqueId}-raw-arrow`;
  const simpleArrowId = `${uniqueId}-simple-arrow`;
  const [view, setView] = useState<"raw" | "simplified">("raw");
  const [hoveredMemberId, setHoveredMemberId] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  const rawDebts = useMemo(
    () => calculateRawPairwiseDebts(expenses, splits),
    [expenses, splits],
  );
  const simplifiedDebts = useMemo(
    () => calculateBalancesAndSettlement(members, expenses, splits).transfers,
    [expenses, members, splits],
  );
  const nodes = useMemo<NetworkNode[]>(() => members.map((member, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / Math.max(members.length, 1);
    return {
      member,
      x: centerX + orbitRadius * Math.cos(angle),
      y: centerY + orbitRadius * Math.sin(angle),
    };
  }), [members]);
  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.member.id, node])),
    [nodes],
  );

  const transfers = view === "raw" ? rawDebts : simplifiedDebts;
  const arrowId = view === "raw" ? rawArrowId : simpleArrowId;
  const activeMemberId = hoveredMemberId ?? selectedMemberId;
  const eliminatedCount = Math.max(0, rawDebts.length - simplifiedDebts.length);
  const occupiedLabels: LabelBox[] = [];
  const transferPairs = new Set(
    transfers.map((transfer) => `${transfer.fromMemberId}->${transfer.toMemberId}`),
  );
  const edges = transfers.flatMap((transfer) => {
    const from = nodeById.get(transfer.fromMemberId);
    const to = nodeById.get(transfer.toMemberId);
    const hasReverse = transferPairs.has(`${transfer.toMemberId}->${transfer.fromMemberId}`);
    return from && to
      ? [getEdgeGeometry(transfer, hasReverse, from, to, nodes, occupiedLabels)]
      : [];
  });

  return (
    <section aria-label="Before and after debt simplification" className="debt-network-card">
      <div className="debt-network-heading">
        <div>
          <span className="eyebrow">THE ATLAS OF IOUS</span>
          <h3>Debt simplification</h3>
          <p>See how direct expense debts collapse into a shorter settlement plan.</p>
        </div>
        <span className="debt-eliminated-badge">
          Eliminated {eliminatedCount} redundant {eliminatedCount === 1 ? "transfer" : "transfers"}!
        </span>
      </div>
      <div className="debt-network-controls">
        <div aria-label="Debt network view" className="debt-network-toggle" role="group">
          <button
            aria-pressed={view === "raw"}
            className={view === "raw" ? "selected" : ""}
            onClick={() => { if (view !== "raw") playMechanicalClick(); setView("raw"); }}
            type="button"
          >
            RAW IOUs ({rawDebts.length} transfers)
          </button>
          <button
            aria-pressed={view === "simplified"}
            className={view === "simplified" ? "selected" : ""}
            onClick={() => { if (view !== "simplified") playMechanicalClick(); setView("simplified"); }}
            type="button"
          >
            SIMPLIFIED ({simplifiedDebts.length} transfers)
          </button>
        </div>
        <span className={`debt-network-mode ${view}`}>
          {view === "raw" ? "BEFORE" : "AFTER"}
        </span>
      </div>
      <div className="debt-network-canvas">
        <svg
          aria-label={`${view === "raw" ? "Raw direct IOUs" : "Simplified settlement"} network with ${transfers.length} transfers`}
          className="debt-network-svg"
          role="group"
          viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        >
          <defs>
            <marker
              id={rawArrowId}
              markerHeight="8"
              markerUnits="strokeWidth"
              markerWidth="8"
              orient="auto"
              refX="7"
              refY="4"
              viewBox="0 0 8 8"
            >
              <path d="M0 0 8 4 0 8Z" fill="#E7363C" />
            </marker>
            <marker
              id={simpleArrowId}
              markerHeight="8"
              markerUnits="strokeWidth"
              markerWidth="8"
              orient="auto"
              refX="7"
              refY="4"
              viewBox="0 0 8 8"
            >
              <path d="M0 0 8 4 0 8Z" fill="#59AC99" />
            </marker>
          </defs>
          <circle cx={centerX} cy={centerY} fill="#14151B" r="190" stroke="#2D324D" strokeWidth="2" />
          {[148, 105, 61].map((radius) => (
            <circle
              className="debt-radar-ring"
              cx={centerX}
              cy={centerY}
              key={radius}
              r={radius}
            />
          ))}
          <path
            className="debt-radar-crosshair"
            d={`M ${centerX} ${centerY - 184} V ${centerY + 184} M ${centerX - 184} ${centerY} H ${centerX + 184}`}
          />
          {edges.map((edge) => {
            const { transfer } = edge;
            const isRelated = activeMemberId === null ||
              transfer.fromMemberId === activeMemberId ||
              transfer.toMemberId === activeMemberId;
            const color = view === "raw" ? "#E7363C" : "#59AC99";
            return (
              <g
                className="debt-network-edge"
                key={`${transfer.fromMemberId}->${transfer.toMemberId}`}
                opacity={isRelated ? 1 : .12}
              >
                <title>
                  {members.find((member) => member.id === transfer.fromMemberId)?.display_name ?? "Member"} pays{" "}
                  {members.find((member) => member.id === transfer.toMemberId)?.display_name ?? "Member"}{" "}
                  {formatMoney(transfer.amountPaise, currency)}
                </title>
                <path
                  d={edge.path}
                  fill="none"
                  markerEnd={`url(#${arrowId})`}
                  stroke={color}
                  strokeDasharray={view === "raw" ? "8 6" : undefined}
                  strokeLinecap="round"
                  strokeWidth={view === "raw" ? 2.5 : 3.5}
                />
                <rect
                  fill="#181A22"
                  height="22"
                  rx="4"
                  stroke={color}
                  strokeWidth="1.5"
                  width="86"
                  x={edge.labelX - 43}
                  y={edge.labelY - 11}
                />
                <text
                  className="debt-network-amount"
                  textAnchor="middle"
                  x={edge.labelX}
                  y={edge.labelY + 3}
                >
                  {formatMoney(transfer.amountPaise, currency)}
                </text>
              </g>
            );
          })}
          {transfers.length === 0 && (
            <text className="debt-network-empty" textAnchor="middle" x={centerX} y={centerY + 44}>
              NO TRANSFERS
            </text>
          )}
          {nodes.map(({ member, x, y }) => {
            const selected = activeMemberId === member.id;
            const memberColor = member.role === "admin" ? "#FCAB20" : "#3E446E";
            return (
              <g
                aria-label={`Highlight IOUs for ${member.display_name}`}
                aria-pressed={selectedMemberId === member.id}
                className={`debt-network-node ${selected ? "active" : ""}`}
                key={member.id}
                onBlur={() => setHoveredMemberId(null)}
                onClick={() => setSelectedMemberId((current) => current === member.id ? null : member.id)}
                onFocus={() => setHoveredMemberId(member.id)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedMemberId((current) => current === member.id ? null : member.id);
                  }
                }}
                onMouseEnter={() => setHoveredMemberId(member.id)}
                onMouseLeave={() => setHoveredMemberId(null)}
                role="button"
                tabIndex={0}
                transform={`translate(${x} ${y})`}
              >
                <circle className="debt-network-medallion-shadow" r="31" />
                <circle fill={memberColor} r="29" stroke="#090A0F" strokeWidth="2.2" />
                <circle className="debt-network-medallion-inner" r="23" />
                <text className="debt-network-initial" textAnchor="middle" x="0" y="5">
                  {member.display_name.trim().charAt(0).toUpperCase()}
                </text>
                <text className="debt-network-name" textAnchor="middle" x="0" y="43">
                  {shortName(member.display_name)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <p className="debt-network-hint">Hover, focus, or tap a medallion to trace that traveler’s incoming and outgoing arrows.</p>
    </section>
  );
}
