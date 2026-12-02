import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

type Scheme = "light" | "dark";

const STORAGE_KEY = "color-scheme";

function readStoredScheme(): Scheme | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

function getSystemScheme(): Scheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function syncMeta(scheme: Scheme | null) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = scheme ?? "light dark";
  }
}

export function ThemeToggle() {
  const [stored, setStored] = useState<Scheme | null>(() => readStoredScheme());
  const [system, setSystem] = useState<Scheme>(() => getSystemScheme());

  useEffect(() => {
    syncMeta(stored);
  }, [stored]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMediaChange = () => {
      // Update tracked OS preference without clearing any explicit stored override
      setSystem(mq.matches ? "dark" : "light");
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setStored(readStoredScheme());
      }
    };

    mq.addEventListener("change", onMediaChange);
    window.addEventListener("storage", onStorage);
    return () => {
      mq.removeEventListener("change", onMediaChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const rendered: Scheme = stored ?? system;

  const handleToggle = () => {
    const currentSystem = getSystemScheme();
    const currentRendered: Scheme = stored ?? currentSystem;
    const target: Scheme = currentRendered === "dark" ? "light" : "dark";

    const nextStored: Scheme | null = target !== currentSystem ? target : null;
    try {
      if (nextStored) {
        localStorage.setItem(STORAGE_KEY, nextStored);
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // Still update UI in memory even if storage is blocked
    }
    setStored(nextStored);
    syncMeta(nextStored);
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-pressed={rendered === "dark"}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
    >
      <span className="if-dark inline-flex items-center gap-1.5">
        <Sun className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        <span>Light</span>
        <span className="visually-hidden">Switch to light theme</span>
      </span>
      <span className="if-light inline-flex items-center gap-1.5">
        <Moon className="h-3.5 w-3.5 text-sky-600" aria-hidden="true" />
        <span>Dark</span>
        <span className="visually-hidden">Switch to dark theme</span>
      </span>
    </button>
  );
}
