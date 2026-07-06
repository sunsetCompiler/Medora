"use client";

import { useEffect, useRef, useState } from "react";
import { Search, Loader2, ChevronDown } from "lucide-react";

export interface MedicineSuggestion {
  id: string;
  name: string;
  manufacturer: string;
  generic: string[];
  strengths: string[];
}

interface MedicineAutocompleteProps {
  value: string;
  onChange: (name: string) => void;
  onSelect: (medicine: MedicineSuggestion) => void;
  placeholder?: string;
}

/**
 * Free-text input with live suggestions pulled from the real ~250k
 * medicine database (GET /api/medicines/search). Picking a suggestion
 * autofills manufacturer + generic composition elsewhere in the form;
 * typing without picking one keeps whatever the user wrote, so this
 * never blocks entering a medicine that isn't in the database.
 */
export default function MedicineAutocomplete({
  value,
  onChange,
  onSelect,
  placeholder,
}: MedicineAutocompleteProps) {
  const [suggestions, setSuggestions] = useState<MedicineSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!value.trim() || value.trim().length < 2) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    setLoading(true);

    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/medicines/search?q=${encodeURIComponent(value)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        setSuggestions(data.results ?? []);
        setOpen(true);
      } catch {
        // Ignore aborted requests from rapid typing.
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [value]);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search
          size={16}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400"
        />
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => value.trim().length >= 2 && setOpen(true)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-neutral-300 py-3 pl-10 pr-10 outline-none focus:border-neutral-900"
        />
        {loading ? (
          <Loader2
            size={16}
            className="absolute right-4 top-1/2 -translate-y-1/2 animate-spin text-neutral-400"
          />
        ) : suggestions.length > 0 ? (
          <ChevronDown
            size={16}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-neutral-400"
          />
        ) : null}
      </div>

      {open && suggestions.length > 0 && (
        <div className="absolute z-20 mt-2 max-h-72 w-full overflow-auto rounded-2xl border border-neutral-200 bg-white shadow-xl">
          {suggestions.map((suggestion) => (
            <button
              key={suggestion.id}
              type="button"
              onClick={() => {
                onSelect(suggestion);
                setOpen(false);
              }}
              className="flex w-full flex-col items-start gap-0.5 border-b border-neutral-100 px-4 py-3 text-left last:border-0 hover:bg-neutral-50"
            >
              <span className="font-medium text-neutral-900">
                {suggestion.name}
              </span>
              <span className="text-sm text-neutral-500">
                {[suggestion.manufacturer, suggestion.generic.join(", ")]
                  .filter(Boolean)
                  .join(" • ")}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
