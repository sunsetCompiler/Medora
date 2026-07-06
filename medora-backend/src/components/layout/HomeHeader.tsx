"use client";

import { useEffect, useState } from "react";

export default function HomeHeader() {
  const [now, setNow] = useState(new Date());

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(new Date());
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const hour = now.getHours();

  const greeting =
    hour < 12
      ? "Good Morning"
      : hour < 18
      ? "Good Afternoon"
      : "Good Evening";

  const date = now.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const time = now.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });

  
  return (
  <div>

    <p className="text-xs uppercase tracking-[0.25em] text-neutral-500">
      {date}
    </p>

    <h1 className="mt-2 text-4xl font-bold tracking-tight">
      {greeting} 👋
    </h1>

    <p className="mt-2 text-neutral-500">
      Here's what you need to take today.
    </p>

    <div className="mt-6 rounded-3xl bg-neutral-900 p-6 text-white">

      <p className="text-sm opacity-70">
        Current Time
      </p>

      <h2 className="mt-2 text-4xl font-semibold tabular-nums">
        {time}
      </h2>

    </div>

  </div>
);
}