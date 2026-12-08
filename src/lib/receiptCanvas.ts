import type { ExpeditionAward } from "@/lib/awards";
import type { SettlementTransfer } from "@/lib/settlement";
import type { TripExpense, TripMember, TripStop } from "@/lib/trip-types";

const palette = {
  background: "#14151B",
  surface: "#181A22",
  cream: "#F4EFE6",
  red: "#E7363C",
  orange: "#F56438",
  gold: "#FCAB20",
  teal: "#59AC99",
  blue: "#3E446E",
  ink: "#090A0F",
  border: "#2D324D",
};
const stripeColors = [palette.red, palette.orange, palette.gold, palette.teal, palette.blue];

export type TripReceiptCanvasData = {
  trip: {
    name: string;
    origin: string;
    destination: string;
    start_date: string;
    end_date: string;
    status: "active" | "closed";
  };
  currency: string;
  stops: readonly TripStop[];
  expenses: readonly TripExpense[];
  members: readonly TripMember[];
  awards: readonly ExpeditionAward[];
  transfers: readonly SettlementTransfer[];
  averageSpendPaise: number;
};

function fitText(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  if (context.measureText(value).width <= maxWidth) return value;
  let shortened = value;
  while (shortened.length > 1 && context.measureText(`${shortened}…`).width > maxWidth) {
    shortened = shortened.slice(0, -1);
  }
  return `${shortened}…`;
}

function wrapText(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  const words = value.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = "";
  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (currentLine && context.measureText(candidate).width > maxWidth) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = candidate;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines.length ? lines : [""];
}

function formatAmount(amountPaise: number, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: amountPaise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amountPaise / 100);
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "DATE UNAVAILABLE";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date).toLocaleUpperCase("en");
}

function drawReceiptShape(context: CanvasRenderingContext2D, width: number, height: number) {
  const teethHeight = 14;
  const toothWidth = 18;
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(width, 0);
  context.lineTo(width, height - teethHeight);
  for (let x = width; x > 0; x -= toothWidth) {
    context.lineTo(Math.max(0, x - toothWidth / 2), height);
    context.lineTo(Math.max(0, x - toothWidth), height - teethHeight);
  }
  context.closePath();
}

export function renderTripReceiptCanvas(data: TripReceiptCanvasData) {
  if (typeof document === "undefined" || typeof window === "undefined") {
    throw new Error("The souvenir receipt can only be rendered in a browser.");
  }

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not create the receipt canvas.");

  const width = 760;
  const margin = 30;
  const contentWidth = width - margin * 2;
  context.font = '12px "Space Mono", monospace';
  const route = [
    data.trip.origin,
    ...[...data.stops].sort((left, right) => left.order_index - right.order_index).map((stop) => stop.name),
    data.trip.destination,
  ].join("  →  ");
  const routeLines = wrapText(context, route, contentWidth - 28);
  const headerHeight = 184 + Math.max(0, routeLines.length - 1) * 19;
  const awards = data.awards.slice(0, 3);
  const awardsHeight = awards.length ? 116 : 74;
  const settlementHeight = 67 + Math.max(1, data.transfers.length) * 35;
  const summaryY = headerHeight + 16;
  const awardsY = summaryY + 112 + 20;
  const settlementY = awardsY + awardsHeight + 18;
  const footerY = settlementY + settlementHeight + 18;
  const height = footerY + 73 + 14;
  const resolutionScale = Math.max(1, window.devicePixelRatio || 1) * 2;

  canvas.width = width * resolutionScale;
  canvas.height = height * resolutionScale;
  context.setTransform(resolutionScale, 0, 0, resolutionScale, 0, 0);
  context.textBaseline = "alphabetic";

  drawReceiptShape(context, width, height);
  context.fillStyle = palette.surface;
  context.fill();
  context.strokeStyle = palette.blue;
  context.lineWidth = 2;
  context.stroke();

  const stripeWidth = width / stripeColors.length;
  stripeColors.forEach((color, index) => {
    context.fillStyle = color;
    context.fillRect(index * stripeWidth, 0, stripeWidth + 1, 10);
  });

  context.fillStyle = palette.background;
  context.fillRect(margin, 24, contentWidth, headerHeight - 36);
  context.strokeStyle = palette.blue;
  context.lineWidth = 1.5;
  context.strokeRect(margin, 24, contentWidth, headerHeight - 36);

  let headerTextY = 48;
  context.fillStyle = palette.gold;
  context.font = '700 10px "Space Mono", monospace';
  context.fillText("TRIPSPLIT // OFFICIAL EXPEDITION LEDGER", margin + 16, headerTextY);
  headerTextY += 36;
  context.fillStyle = palette.cream;
  context.font = '800 27px "Space Grotesk", sans-serif';
  context.fillText(fitText(context, data.trip.name, contentWidth - 32), margin + 16, headerTextY);

  headerTextY += 29;
  context.fillStyle = palette.teal;
  context.font = '700 8px "Space Mono", monospace';
  context.fillText("ROUTE", margin + 16, headerTextY);
  headerTextY += 19;
  context.fillStyle = palette.cream;
  context.font = '12px "Space Mono", monospace';
  for (const line of routeLines) {
    context.fillText(fitText(context, line, contentWidth - 32), margin + 16, headerTextY);
    headerTextY += 18;
  }
  headerTextY += 7;
  context.fillStyle = palette.gold;
  context.font = '700 9px "Space Mono", monospace';
  const dateStatus = `${formatDate(data.trip.start_date)} — ${formatDate(data.trip.end_date)}  //  ${data.trip.status.toUpperCase()}`;
  context.fillText(fitText(context, dateStatus, contentWidth - 32), margin + 16, headerTextY);

  const totalSpend = data.expenses.reduce((total, expense) => total + expense.amount_paise, 0);
  const summaryCards = [
    { label: "TOTAL TRIP SPEND", value: formatAmount(totalSpend, data.currency), color: palette.orange },
    { label: "PER-PERSON AVERAGE", value: formatAmount(data.averageSpendPaise, data.currency), color: palette.teal },
    { label: "TOTAL STOPS", value: String(data.stops.length), color: palette.gold },
  ];
  const summaryGap = 9;
  const summaryCardWidth = (contentWidth - summaryGap * 2) / 3;
  summaryCards.forEach((card, index) => {
    const x = margin + index * (summaryCardWidth + summaryGap);
    context.fillStyle = palette.background;
    context.fillRect(x, summaryY, summaryCardWidth, 92);
    context.strokeStyle = palette.border;
    context.lineWidth = 1;
    context.strokeRect(x, summaryY, summaryCardWidth, 92);
    context.fillStyle = card.color;
    context.font = '700 8px "Space Mono", monospace';
    context.fillText(card.label, x + 10, summaryY + 22);
    context.fillStyle = palette.cream;
    context.font = '700 17px "Space Mono", monospace';
    context.fillText(fitText(context, card.value, summaryCardWidth - 20), x + 10, summaryY + 57);
  });

  context.fillStyle = palette.gold;
  context.font = '700 10px "Space Mono", monospace';
  context.fillText("EXPEDITION AWARDS", margin, awardsY + 12);
  if (awards.length) {
    const awardGap = 9;
    const awardWidth = (contentWidth - awardGap * 2) / 3;
    awards.forEach((award, index) => {
      const x = margin + index * (awardWidth + awardGap);
      const y = awardsY + 24;
      context.fillStyle = palette.background;
      context.fillRect(x, y, awardWidth, 78);
      context.strokeStyle = award.accentColor;
      context.setLineDash([4, 3]);
      context.strokeRect(x, y, awardWidth, 78);
      context.setLineDash([]);
      context.fillStyle = award.accentColor;
      context.font = '700 7px "Space Mono", monospace';
      context.fillText(fitText(context, award.badgeCode, awardWidth - 18), x + 9, y + 15);
      context.fillStyle = palette.cream;
      context.font = '700 9px "Space Grotesk", sans-serif';
      context.fillText(fitText(context, award.title, awardWidth - 18), x + 9, y + 32);
      context.font = '700 9px "Space Mono", monospace';
      context.fillText(fitText(context, award.winnerName, awardWidth - 18), x + 9, y + 49);
      context.fillStyle = palette.cream;
      context.font = '8px "Space Mono", monospace';
      context.fillText(fitText(context, award.detail, awardWidth - 18), x + 9, y + 66);
    });
  } else {
    context.fillStyle = palette.cream;
    context.font = '9px "Space Mono", monospace';
    context.fillText("Awards unlock when the first expense is recorded.", margin, awardsY + 42);
  }

  context.fillStyle = palette.gold;
  context.font = '700 10px "Space Mono", monospace';
  context.fillText("MINIMIZED SETTLEMENT PLAN", margin, settlementY + 13);
  const memberById = new Map(data.members.map((member) => [member.id, member]));
  if (data.transfers.length === 0) {
    const stampY = settlementY + 56;
    context.save();
    context.translate(width / 2, stampY);
    context.rotate(-0.055);
    context.strokeStyle = palette.teal;
    context.lineWidth = 2.5;
    context.strokeRect(-92, -19, 184, 38);
    context.fillStyle = palette.teal;
    context.font = '800 13px "Space Mono", monospace';
    context.textAlign = "center";
    context.fillText("ALL SETTLED", 0, 5);
    context.restore();
  } else {
    data.transfers.forEach((transfer, index) => {
      const y = settlementY + 43 + index * 35;
      const fromName = memberById.get(transfer.fromMemberId)?.display_name ?? "Member";
      const toName = memberById.get(transfer.toMemberId)?.display_name ?? "Member";
      const routeLabel = fitText(context, `${fromName}  →  ${toName}`, contentWidth * 0.55);
      const amountLabel = formatAmount(transfer.amountPaise, data.currency);
      context.font = '10px "Space Mono", monospace';
      context.fillStyle = palette.cream;
      context.textAlign = "left";
      context.fillText(routeLabel, margin, y);
      const amountWidth = context.measureText(amountLabel).width;
      context.textAlign = "right";
      context.fillText(amountLabel, width - margin, y);
      const leaderStart = margin + context.measureText(routeLabel).width + 12;
      const leaderEnd = width - margin - amountWidth - 12;
      if (leaderEnd > leaderStart) {
        context.beginPath();
        context.strokeStyle = palette.blue;
        context.setLineDash([2, 4]);
        context.moveTo(leaderStart, y - 3);
        context.lineTo(leaderEnd, y - 3);
        context.stroke();
        context.setLineDash([]);
      }
      context.textAlign = "left";
    });
  }

  context.save();
  context.translate(width - margin - 105, footerY + 32);
  context.rotate(-0.075);
  context.strokeStyle = palette.teal;
  context.lineWidth = 2.5;
  context.strokeRect(-102, -19, 204, 38);
  context.fillStyle = palette.teal;
  context.font = '700 10px "Space Mono", monospace';
  context.textAlign = "center";
  context.fillText("VERIFIED · ZERO DRIFT", 0, 4);
  context.restore();

  context.fillStyle = palette.cream;
  context.font = '8px "Space Mono", monospace';
  context.fillText("A TRIPSPLIT SOUVENIR  ·  KEEP THE GOOD STORIES", margin, footerY + 39);
  return canvas;
}
