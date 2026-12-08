"use client";

import { useEffect, useState } from "react";

export function useCurrentTime() {
  const [timestamp, setTimestamp] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setTimestamp(Date.now()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  return timestamp;
}
