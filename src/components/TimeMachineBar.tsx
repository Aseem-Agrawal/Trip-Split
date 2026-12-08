"use client";

import { Clock3, Radio } from "lucide-react";
import { playMechanicalClick, playReelTick } from "@/lib/retroSfx";

function dateParts(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const parts = match.slice(1).map(Number);
  const [year, month, day] = parts;
  const valid = new Date(Date.UTC(year, month - 1, day));
  if (
    !Number.isInteger(year) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    valid.getUTCFullYear() !== year ||
    valid.getUTCMonth() !== month - 1 ||
    valid.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function getTripDayCount(startDate: string, endDate: string) {
  const start = dateParts(startDate);
  const end = dateParts(endDate);
  if (!start || !end) return 1;
  const startTime = Date.UTC(start.year, start.month - 1, start.day);
  const endTime = Date.UTC(end.year, end.month - 1, end.day);
  return Math.max(1, Math.floor((endTime - startTime) / 86_400_000) + 1);
}

export function getTripDayEnd(startDate: string, day: number) {
  const start = dateParts(startDate);
  if (!start || !Number.isInteger(day) || day < 1) {
    return new Date(Number.NaN);
  }
  return new Date(Date.UTC(start.year, start.month - 1, start.day + day - 1, 18, 29, 59, 999));
}

export function getTripDayNumber(value: string, startDate: string) {
  const date = new Date(value);
  const start = dateParts(startDate);
  if (Number.isNaN(date.getTime()) || !start) return null;
  const datePartsInTripZone = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    timeZone: "Asia/Kolkata",
  }).formatToParts(date);
  const dateValue = (type: "year" | "month" | "day") =>
    Number(datePartsInTripZone.find((part) => part.type === type)?.value);
  const dateStamp = Date.UTC(dateValue("year"), dateValue("month") - 1, dateValue("day"));
  const startStamp = Date.UTC(start.year, start.month - 1, start.day);
  return Math.max(1, Math.floor((dateStamp - startStamp) / 86_400_000) + 1);
}

export default function TimeMachineBar({
  startDate,
  endDate,
  selectedDay,
  onSelectDay,
}: {
  startDate: string;
  endDate: string;
  selectedDay: number | null;
  onSelectDay: (day: number | null) => void;
}) {
  const totalDays = getTripDayCount(startDate, endDate);

  function selectDay(day: number | null, viaSlider = false) {
    if (day !== selectedDay) {
      if (viaSlider) playReelTick();
      else playMechanicalClick();
    }
    onSelectDay(day);
  }

  return (
    <section
      aria-label="Trip time-machine preview"
      className={`time-machine${selectedDay !== null ? " is-previewing" : ""}`}
    >
      <div className="time-machine-heading">
        <span className="time-machine-heading-icon"><Clock3 size={15} /></span>
        <span>TRIP CHRONOMETER</span>
        <span className="time-machine-reel" aria-hidden="true"><i /><i /></span>
      </div>
      <div className="time-machine-controls">
        <button
          aria-pressed={selectedDay === null}
          className={`time-machine-live ${selectedDay === null ? "selected" : ""}`}
          onClick={() => selectDay(null)}
          type="button"
        >
          <Radio size={13} /> LIVE (ALL DAYS)
        </button>
        <div aria-label="Select trip day" className="time-machine-days">
          {Array.from({ length: totalDays }, (_, index) => {
            const day = index + 1;
            return (
              <button
                aria-pressed={selectedDay === day}
                className={selectedDay === day ? "selected" : ""}
                key={day}
                onClick={() => selectDay(day)}
                type="button"
              >
                Day {day}
              </button>
            );
          })}
        </div>
      </div>
      <label className="time-machine-range">
        <span>DAY 1</span>
        <input
          aria-label="Preview trip day"
          max={totalDays}
          min={1}
          onChange={(event) => selectDay(Number(event.target.value), true)}
          type="range"
          value={selectedDay ?? totalDays}
        />
        <span>DAY {totalDays}</span>
      </label>
      {selectedDay !== null && (
        <div className="time-machine-preview" role="status">
          <span><strong>TIME-MACHINE PREVIEW:</strong> Viewing trip state on Day {selectedDay}</span>
          <button onClick={() => selectDay(null)} type="button">Return to Live</button>
        </div>
      )}
    </section>
  );
}
