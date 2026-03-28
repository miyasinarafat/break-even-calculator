"use client";

import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import {
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

// ─── TYPES ────────────────────────────────────────────────────
interface OrderEntry {
  id: string;
  date: string; // ISO string YYYY-MM-DD
  orders: number;
  revenue: number;
}

interface Settings {
  launchDate: string; // ISO YYYY-MM-DD
  fixedCosts: {
    inventory: number;
    fbAds: number;
    influencer: number;
    content: number;
    staff: number;
    website: number;
    prGifting: number;
    tradeLicense: number;
  };
  aovTarget: number;
  grossMarginPercent: number;
  revenueGoal90Day: number;
  cashRecoveryTarget: number;
}

// ─── CONSTANTS / DEFAULTS ────────────────────────────────────
const DEFAULT_SETTINGS: Settings = {
  launchDate: "",
  fixedCosts: {
    inventory: 75000,
    fbAds: 70000,
    influencer: 50000,
    content: 30000,
    staff: 30000,
    website: 20000,
    prGifting: 20000,
    tradeLicense: 5000,
  },
  aovTarget: 475,
  grossMarginPercent: 45,
  revenueGoal90Day: 500000,
  cashRecoveryTarget: 470000,
};

const FIXED_COST_LABELS: Record<keyof Settings["fixedCosts"], string> = {
  inventory: "Initial Inventory",
  fbAds: "Facebook + Instagram Ads",
  influencer: "Influencer Fees",
  content: "Content Creation",
  staff: "Staff & Fixed Costs",
  website: "Website + Tech Tools",
  prGifting: "PR Gifting & Packaging",
  tradeLicense: "Trade License",
};

const TABS = [
  { id: "dashboard", label: "Dashboard", icon: "📊" },
  { id: "log", label: "Log Orders", icon: "📝" },
  { id: "history", label: "History", icon: "📋" },
  { id: "chart", label: "Chart", icon: "📈" },
  { id: "settings", label: "Settings", icon: "⚙️" },
] as const;

type TabId = (typeof TABS)[number]["id"];

// Phase milestone definitions
const PHASES = [
  {
    id: 1,
    name: "Build",
    dayStart: 1,
    dayEnd: 30,
    revenueMin: 0,
    revenueMax: 0,
    description: "Build brand, set up operations, prepare launch",
  },
  {
    id: 2,
    name: "Launch",
    dayStart: 31,
    dayEnd: 60,
    revenueMin: 150000,
    revenueMax: 200000,
    description: "First customers, BDT 1.5–2L revenue target",
  },
  {
    id: 3,
    name: "Scale",
    dayStart: 61,
    dayEnd: 90,
    revenueMin: 300000,
    revenueMax: 350000,
    description: "Scale marketing, BDT 3–3.5L revenue target",
  },
];

// ─── UTILITY FUNCTIONS ───────────────────────────────────────

/** Format number in Bangladeshi comma style: last 3, then groups of 2 */
function formatBDT(amount: number): string {
  const num = Math.round(amount);
  const isNegative = num < 0;
  const abs = Math.abs(num).toString();

  if (abs.length <= 3) return `${isNegative ? "-" : ""}${abs}`;

  const lastThree = abs.slice(-3);
  const rest = abs.slice(0, -3);
  const formatted =
    rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + lastThree;
  return `${isNegative ? "-" : ""}${formatted}`;
}

/** Get day number relative to launch date */
function getDayNumber(launchDate: string, targetDate?: string): number {
  if (!launchDate) return 0;
  const launch = new Date(launchDate);
  const target = targetDate ? new Date(targetDate) : new Date();
  launch.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  return Math.floor((target.getTime() - launch.getTime()) / 86400000) + 1;
}

/** Format date for display */
function formatDate(dateStr: string): string {
  return new Date(dateStr + "T00:00:00").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Generate a unique ID */
function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Today in YYYY-MM-DD */
function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// ─── HOOKS ───────────────────────────────────────────────────

/** Animated number counter hook */
function useAnimatedNumber(target: number, duration = 800): number {
  const [display, setDisplay] = useState(0);
  const prev = useRef(0);
  const raf = useRef<number>(0);

  useEffect(() => {
    const start = prev.current;
    const diff = target - start;
    const startTime = performance.now();

    const animate = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = start + diff * eased;
      setDisplay(Math.round(current));
      if (progress < 1) {
        raf.current = requestAnimationFrame(animate);
      } else {
        prev.current = target;
      }
    };

    raf.current = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf.current);
  }, [target, duration]);

  return display;
}

/** localStorage persistence hook */
function useLocalStorage<T>(
  key: string,
  defaultValue: T
): [T, (val: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(defaultValue);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored) {
        setValue(JSON.parse(stored));
      }
    } catch {
      // Ignore parse errors
    }
    setLoaded(true);
  }, [key]);

  const setAndPersist = useCallback(
    (newVal: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved =
          typeof newVal === "function"
            ? (newVal as (prev: T) => T)(prev)
            : newVal;
        try {
          localStorage.setItem(key, JSON.stringify(resolved));
        } catch {
          // localStorage full or unavailable
        }
        return resolved;
      });
    },
    [key]
  );

  // Return default until loaded to avoid hydration mismatch
  return [loaded ? value : defaultValue, setAndPersist];
}

// ─── SUB-COMPONENTS ──────────────────────────────────────────

/** Animated BDT display */
function AnimatedBDT({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  const displayed = useAnimatedNumber(value);
  return <span className={className}>BDT {formatBDT(displayed)}</span>;
}

/** Progress bar component */
function ProgressBar({
  value,
  max,
  label,
  sublabel,
  colorClass = "bg-sage-dark",
  achieved = false,
}: {
  value: number;
  max: number;
  label: string;
  sublabel?: string;
  colorClass?: string;
  achieved?: boolean;
}) {
  const pct = Math.min((value / max) * 100, 100);
  return (
    <div
      className={`rounded-xl p-5 ${achieved ? "gold-glow bg-gold/10 border border-gold/30" : "bg-sage-mist"}`}
    >
      <div className="flex justify-between items-baseline mb-2">
        <span className="font-heading text-lg font-semibold text-charcoal">
          {label}
        </span>
        <span className="text-sm font-medium text-mid">{pct.toFixed(1)}%</span>
      </div>
      {sublabel && <p className="text-xs text-mid/70 mb-2">{sublabel}</p>}
      <div className="w-full h-3 bg-sage-light/40 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-1000 ease-out animate-progress ${achieved ? "bg-gold" : colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between mt-1.5 text-xs text-mid/60">
        <span>BDT {formatBDT(value)}</span>
        <span>BDT {formatBDT(max)}</span>
      </div>
    </div>
  );
}

/** Metric card */
function MetricCard({
  title,
  children,
  highlight = false,
}: {
  title: string;
  children: ReactNode;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl p-5 transition-all ${
        highlight
          ? "gold-glow bg-gold/10 border border-gold/30"
          : "bg-sage-mist border border-sage-light/30"
      }`}
    >
      <p className="text-xs uppercase tracking-wider text-mid/60 mb-1">
        {title}
      </p>
      <div className="font-heading text-2xl font-bold text-charcoal animate-fade-in-up">
        {children}
      </div>
    </div>
  );
}

/** Confetti effect */
function Confetti() {
  const pieces = useMemo(() => {
    const colors = [
      "#C4A962",
      "#5C7359",
      "#8A9E87",
      "#B8C9B5",
      "#FFD700",
      "#FFA500",
    ];
    return Array.from({ length: 50 }, (_, i) => ({
      id: i,
      left: `${Math.random() * 100}%`,
      color: colors[Math.floor(Math.random() * colors.length)],
      delay: `${Math.random() * 2}s`,
      size: `${6 + Math.random() * 8}px`,
    }));
  }, []);

  return (
    <>
      {pieces.map((p) => (
        <div
          key={p.id}
          className="confetti-piece"
          style={{
            left: p.left,
            backgroundColor: p.color,
            animationDelay: p.delay,
            width: p.size,
            height: p.size,
            borderRadius: Math.random() > 0.5 ? "50%" : "2px",
          }}
        />
      ))}
    </>
  );
}

// ─── MAIN APP COMPONENT ──────────────────────────────────────
export default function NuriTracker() {
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [settings, setSettings] = useLocalStorage<Settings>(
    "nuri-settings",
    DEFAULT_SETTINGS
  );
  const [entries, setEntries] = useLocalStorage<OrderEntry[]>(
    "nuri-entries",
    []
  );

  // Order log form state
  const [logOrders, setLogOrders] = useState("");
  const [logRevenue, setLogRevenue] = useState("");
  const [logDate, setLogDate] = useState(todayISO());
  const [logSuccess, setLogSuccess] = useState(false);

  // Settings form state (mirrors the persisted settings for editing)
  const [editSettings, setEditSettings] = useState<Settings>(settings);
  const [settingsSaved, setSettingsSaved] = useState(false);

  // Reset confirm
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Delete entry confirm
  const [deleteEntryId, setDeleteEntryId] = useState<string | null>(null);

  // Celebration state
  const [showConfetti, setShowConfetti] = useState(false);
  const confettiShown = useRef(false);

  // Sync edit settings when persisted settings change
  useEffect(() => {
    setEditSettings(settings);
  }, [settings]);

  // ─── COMPUTED VALUES ────────────────────────────────────────
  const totalFixedCosts = useMemo(
    () => Object.values(settings.fixedCosts).reduce((a, b) => a + b, 0),
    [settings.fixedCosts]
  );

  const trueBreakEven = useMemo(
    () =>
      settings.grossMarginPercent > 0
        ? Math.round(totalFixedCosts / (settings.grossMarginPercent / 100))
        : 0,
    [totalFixedCosts, settings.grossMarginPercent]
  );

  const totalRevenue = useMemo(
    () => entries.reduce((sum, e) => sum + e.revenue, 0),
    [entries]
  );

  const totalOrders = useMemo(
    () => entries.reduce((sum, e) => sum + e.orders, 0),
    [entries]
  );

  const actualAOV = useMemo(
    () => (totalOrders > 0 ? totalRevenue / totalOrders : 0),
    [totalRevenue, totalOrders]
  );

  const grossProfit = useMemo(
    () => totalRevenue * (settings.grossMarginPercent / 100),
    [totalRevenue, settings.grossMarginPercent]
  );

  const remainingBreakEven = useMemo(
    () => Math.max(settings.cashRecoveryTarget - totalRevenue, 0),
    [settings.cashRecoveryTarget, totalRevenue]
  );

  const remainingGoal = useMemo(
    () => Math.max(settings.revenueGoal90Day - totalRevenue, 0),
    [settings.revenueGoal90Day, totalRevenue]
  );

  const currentDay = useMemo(
    () => getDayNumber(settings.launchDate),
    [settings.launchDate]
  );

  const daysRemaining = useMemo(
    () => Math.max(90 - currentDay + 1, 0),
    [currentDay]
  );

  const dailyNeeded = useMemo(
    () => (daysRemaining > 0 ? remainingGoal / daysRemaining : 0),
    [remainingGoal, daysRemaining]
  );

  const breakEvenAchieved = totalRevenue >= settings.cashRecoveryTarget;

  // Trigger confetti once when break-even is achieved
  useEffect(() => {
    if (breakEvenAchieved && !confettiShown.current) {
      confettiShown.current = true;
      setShowConfetti(true);
      const timer = setTimeout(() => setShowConfetti(false), 4000);
      return () => clearTimeout(timer);
    }
  }, [breakEvenAchieved]);

  // ─── CHART DATA ─────────────────────────────────────────────
  const chartData = useMemo(() => {
    if (!settings.launchDate) return [];

    // Group entries by day number
    const byDay: Record<number, number> = {};
    entries.forEach((e) => {
      const day = getDayNumber(settings.launchDate, e.date);
      if (day >= 1 && day <= 90) {
        byDay[day] = (byDay[day] || 0) + e.revenue;
      }
    });

    let cumulative = 0;
    const dailyTarget = settings.revenueGoal90Day / 90;

    return Array.from({ length: 90 }, (_, i) => {
      const day = i + 1;
      const revenue = byDay[day] || 0;
      cumulative += revenue;
      return {
        day: `Day ${day}`,
        dayNum: day,
        revenue,
        cumulative,
        target: Math.round(dailyTarget * day),
      };
    });
  }, [entries, settings.launchDate, settings.revenueGoal90Day]);

  // ─── SORTED ENTRIES FOR HISTORY ─────────────────────────────
  const [sortField, setSortField] = useState<"date" | "orders" | "revenue">(
    "date"
  );
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const sortedEntries = useMemo(() => {
    const sorted = [...entries].sort((a, b) => {
      if (sortField === "date") return a.date.localeCompare(b.date);
      return a[sortField] - b[sortField];
    });
    return sortDir === "desc" ? sorted.reverse() : sorted;
  }, [entries, sortField, sortDir]);

  // Cumulative revenue map by date order for history table
  const cumulativeByEntry = useMemo(() => {
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
    const map = new Map<string, number>();
    let cum = 0;
    sorted.forEach((e) => {
      cum += e.revenue;
      map.set(e.id, cum);
    });
    return map;
  }, [entries]);

  // ─── HANDLERS ───────────────────────────────────────────────
  const handleLogOrder = useCallback(() => {
    const orders = parseInt(logOrders) || 0;
    const revenue = parseFloat(logRevenue) || 0;
    if (orders <= 0 || revenue <= 0) return;

    const entry: OrderEntry = {
      id: uid(),
      date: logDate,
      orders,
      revenue,
    };

    setEntries((prev) => [...prev, entry]);
    setLogOrders("");
    setLogRevenue("");
    setLogDate(todayISO());
    setLogSuccess(true);
    setTimeout(() => setLogSuccess(false), 2500);
  }, [logOrders, logRevenue, logDate, setEntries]);

  const handleDeleteEntry = useCallback(
    (id: string) => {
      setEntries((prev) => prev.filter((e) => e.id !== id));
      setDeleteEntryId(null);
    },
    [setEntries]
  );

  const handleSaveSettings = useCallback(() => {
    setSettings(editSettings);
    setSettingsSaved(true);
    setTimeout(() => setSettingsSaved(false), 2500);
  }, [editSettings, setSettings]);

  const handleResetAll = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    setEntries([]);
    setShowResetConfirm(false);
    confettiShown.current = false;
  }, [setSettings, setEntries]);

  const handleExportCSV = useCallback(() => {
    const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date));
    let cum = 0;
    const rows = sorted.map((e) => {
      cum += e.revenue;
      const day = getDayNumber(settings.launchDate, e.date);
      const pctBE = ((cum / settings.cashRecoveryTarget) * 100).toFixed(1);
      const pctGoal = ((cum / settings.revenueGoal90Day) * 100).toFixed(1);
      return `${e.date},${day},${e.orders},${e.revenue},${cum},${pctBE}%,${pctGoal}%`;
    });
    const csv =
      "Date,Day #,Orders,Revenue (BDT),Cumulative Revenue,% to Break-Even,% to Goal\n" +
      rows.join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nuri-orders-${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [
    entries,
    settings.launchDate,
    settings.cashRecoveryTarget,
    settings.revenueGoal90Day,
  ]);

  const toggleSort = (field: "date" | "orders" | "revenue") => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

  // ─── LAUNCH DATE PROMPT ─────────────────────────────────────
  const needsLaunchDate = !settings.launchDate;

  // ─── PHASE MILESTONES ──────────────────────────────────────
  const currentPhase = useMemo(() => {
    if (!settings.launchDate) return null;
    return (
      PHASES.find(
        (p) => currentDay >= p.dayStart && currentDay <= p.dayEnd
      ) || null
    );
  }, [currentDay, settings.launchDate]);

  // Revenue earned within each phase's date range
  const phaseRevenues = useMemo(() => {
    return PHASES.map((phase) => {
      const rev = entries
        .filter((e) => {
          const day = getDayNumber(settings.launchDate, e.date);
          return day >= phase.dayStart && day <= phase.dayEnd;
        })
        .reduce((s, e) => s + e.revenue, 0);
      return { ...phase, actualRevenue: rev };
    });
  }, [entries, settings.launchDate]);

  // ─── RENDER ─────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-nuri-white font-body">
      {showConfetti && <Confetti />}

      {/* ── HEADER ─────────────────────────────────────────── */}
      <header className="bg-charcoal text-nuri-white">
        <div className="max-w-6xl mx-auto px-4 py-5 flex items-center justify-between">
          <div>
            <h1 className="font-heading text-3xl md:text-4xl font-bold tracking-tight">
              NURI
            </h1>
            <p className="text-sage-light text-xs tracking-widest uppercase mt-0.5">
              90-Day Break-Even Tracker
            </p>
          </div>
          {settings.launchDate && (
            <div className="text-right">
              <p className="text-sage-light text-xs">
                {formatDate(todayISO())}
              </p>
              <p className="font-heading text-xl font-semibold text-gold">
                Day {currentDay}
                <span className="text-sage-light text-sm font-normal">
                  {" "}
                  / 90
                </span>
              </p>
            </div>
          )}
        </div>
      </header>

      {/* ── TAB NAVIGATION ─────────────────────────────────── */}
      <nav className="bg-charcoal/95 border-t border-sage-dark/30 sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4">
          <div className="flex overflow-x-auto gap-1 -mb-px">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors border-b-2 ${
                  activeTab === tab.id
                    ? "border-gold text-gold"
                    : "border-transparent text-sage-light hover:text-nuri-white hover:border-sage/50"
                }`}
              >
                <span className="mr-1.5">{tab.icon}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      </nav>

      {/* ── MAIN CONTENT ───────────────────────────────────── */}
      <main className="max-w-6xl mx-auto px-4 py-8">
        {/* Launch date prompt */}
        {needsLaunchDate && activeTab !== "settings" && (
          <div className="bg-gold/10 border border-gold/30 rounded-xl p-6 mb-8 text-center">
            <p className="font-heading text-xl font-semibold text-charcoal mb-2">
              Welcome to NURI Tracker
            </p>
            <p className="text-mid mb-4">
              Set your launch date to begin tracking your 90-day journey.
            </p>
            <button
              onClick={() => setActiveTab("settings")}
              className="bg-sage-dark text-nuri-white px-6 py-2.5 rounded-lg font-medium hover:bg-sage-dark/90 transition-colors"
            >
              Go to Settings →
            </button>
          </div>
        )}

        {/* ── DASHBOARD TAB ────────────────────────────────── */}
        {activeTab === "dashboard" && (
          <div className="space-y-8">
            {/* Hero progress bars */}
            <div className="space-y-4">
              <ProgressBar
                value={totalRevenue}
                max={settings.cashRecoveryTarget}
                label="Cash Recovery Target"
                sublabel={`Get your BDT ${formatBDT(totalFixedCosts)} investment back`}
                achieved={breakEvenAchieved}
              />
              <ProgressBar
                value={totalRevenue}
                max={settings.revenueGoal90Day}
                label="90-Day Revenue Goal"
                sublabel={`Target: ~1,000 orders at BDT ${formatBDT(settings.aovTarget)} AOV`}
                colorClass="bg-sage"
                achieved={totalRevenue >= settings.revenueGoal90Day}
              />
              <ProgressBar
                value={totalRevenue}
                max={trueBreakEven}
                label="True Break-Even"
                sublabel={`Total Fixed Costs ÷ Gross Margin = BDT ${formatBDT(trueBreakEven)} to start profiting`}
                colorClass="bg-charcoal"
                achieved={totalRevenue >= trueBreakEven}
              />
            </div>

            {/* Metric cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <MetricCard title="Total Revenue" highlight={breakEvenAchieved}>
                <AnimatedBDT value={totalRevenue} />
              </MetricCard>
              <MetricCard title="Total Orders">
                {totalOrders.toLocaleString()}
              </MetricCard>
              <MetricCard title="Actual AOV">
                BDT {formatBDT(Math.round(actualAOV))}
              </MetricCard>
              <MetricCard title="Gross Profit">
                <AnimatedBDT value={grossProfit} />
              </MetricCard>
              <MetricCard title="Remaining to Break-Even">
                <AnimatedBDT value={remainingBreakEven} />
              </MetricCard>
              <MetricCard title="Remaining to 90-Day Goal">
                <AnimatedBDT value={remainingGoal} />
              </MetricCard>
              <MetricCard title="Days Remaining">
                {settings.launchDate ? daysRemaining : "—"}
              </MetricCard>
              <MetricCard title="Daily Revenue Needed">
                {settings.launchDate ? (
                  <AnimatedBDT value={dailyNeeded} />
                ) : (
                  "—"
                )}
              </MetricCard>
            </div>

            {/* Break-even targets info box */}
            <div className="bg-sage-mist rounded-xl p-5 grid md:grid-cols-2 gap-4">
              <div className="border-l-4 border-sage-dark pl-4">
                <p className="text-xs uppercase tracking-wider text-mid/60 mb-1">
                  Cash Recovery Target
                </p>
                <p className="font-heading text-xl font-bold text-charcoal">
                  BDT {formatBDT(settings.cashRecoveryTarget)}
                </p>
                <p className="text-xs text-mid/60 mt-1">
                  Get your money back
                </p>
              </div>
              <div className="border-l-4 border-gold pl-4">
                <p className="text-xs uppercase tracking-wider text-mid/60 mb-1">
                  True Break-Even (Calculated)
                </p>
                <p className="font-heading text-xl font-bold text-charcoal">
                  BDT {formatBDT(trueBreakEven)}
                </p>
                <p className="text-xs text-mid/60 mt-1">
                  BDT {formatBDT(totalFixedCosts)} ÷{" "}
                  {settings.grossMarginPercent}% margin = start making profit
                </p>
              </div>
            </div>

            {/* Phase Milestones */}
            <div>
              <h2 className="font-heading text-2xl font-bold text-charcoal mb-4">
                Phase Milestones
              </h2>
              <div className="grid md:grid-cols-3 gap-4">
                {phaseRevenues.map((phase) => {
                  const isCurrent = currentPhase?.id === phase.id;
                  const pct =
                    phase.revenueMax > 0
                      ? Math.min(
                          (phase.actualRevenue / phase.revenueMax) * 100,
                          100
                        )
                      : phase.id === 1
                        ? 100
                        : 0; // Phase 1 has no revenue target
                  return (
                    <div
                      key={phase.id}
                      className={`rounded-xl p-5 border transition-all ${
                        isCurrent
                          ? "border-gold bg-gold/5 ring-2 ring-gold/20"
                          : "border-sage-light/30 bg-sage-mist"
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span
                          className={`text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            isCurrent
                              ? "bg-gold/20 text-gold"
                              : "bg-sage-light/40 text-mid/60"
                          }`}
                        >
                          Phase {phase.id}
                        </span>
                        {isCurrent && (
                          <span className="text-xs text-gold font-medium">
                            ● Current
                          </span>
                        )}
                      </div>
                      <h3 className="font-heading text-lg font-bold text-charcoal">
                        {phase.name}
                      </h3>
                      <p className="text-xs text-mid/60 mb-3">
                        Day {phase.dayStart}–{phase.dayEnd} ·{" "}
                        {phase.description}
                      </p>
                      {phase.revenueMax > 0 ? (
                        <>
                          <div className="w-full h-2 bg-sage-light/40 rounded-full overflow-hidden mb-1">
                            <div
                              className={`h-full rounded-full transition-all duration-700 ${
                                isCurrent ? "bg-gold" : "bg-sage"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex justify-between text-xs text-mid/60">
                            <span>
                              BDT {formatBDT(phase.actualRevenue)}
                            </span>
                            <span>
                              BDT {formatBDT(phase.revenueMin)}–
                              {formatBDT(phase.revenueMax)}
                            </span>
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-sage-dark font-medium">
                          ✓ Build phase — track readiness, not revenue
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── LOG ORDERS TAB ───────────────────────────────── */}
        {activeTab === "log" && (
          <div className="max-w-lg mx-auto">
            <h2 className="font-heading text-2xl font-bold text-charcoal mb-6">
              Log Today&apos;s Orders
            </h2>

            <div className="bg-sage-mist rounded-xl p-6 space-y-5">
              {/* Date picker */}
              <div>
                <label className="block text-sm font-medium text-charcoal mb-1.5">
                  Date
                </label>
                <input
                  type="date"
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 font-body"
                />
              </div>

              {/* Number of orders */}
              <div>
                <label className="block text-sm font-medium text-charcoal mb-1.5">
                  Number of Orders
                </label>
                <input
                  type="number"
                  min="1"
                  placeholder="e.g. 12"
                  value={logOrders}
                  onChange={(e) => setLogOrders(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 font-body"
                />
              </div>

              {/* Revenue */}
              <div>
                <label className="block text-sm font-medium text-charcoal mb-1.5">
                  Total Revenue (BDT)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="e.g. 5400"
                  value={logRevenue}
                  onChange={(e) => setLogRevenue(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 font-body"
                />
              </div>

              <button
                onClick={handleLogOrder}
                disabled={!logOrders || !logRevenue}
                className="w-full bg-sage-dark text-nuri-white py-3 rounded-lg font-semibold hover:bg-sage-dark/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Log Orders
              </button>

              {logSuccess && (
                <div className="text-center text-sage-dark font-medium animate-fade-in-up">
                  ✓ Orders logged successfully!
                </div>
              )}
            </div>

            {/* Quick stats */}
            <div className="mt-6 grid grid-cols-2 gap-4">
              <MetricCard title="Today's Total Orders">
                {entries
                  .filter((e) => e.date === todayISO())
                  .reduce((s, e) => s + e.orders, 0)
                  .toLocaleString()}
              </MetricCard>
              <MetricCard title="Today's Revenue">
                BDT{" "}
                {formatBDT(
                  entries
                    .filter((e) => e.date === todayISO())
                    .reduce((s, e) => s + e.revenue, 0)
                )}
              </MetricCard>
            </div>
          </div>
        )}

        {/* ── HISTORY TAB ──────────────────────────────────── */}
        {activeTab === "history" && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-heading text-2xl font-bold text-charcoal">
                Order History
              </h2>
              {entries.length > 0 && (
                <button
                  onClick={handleExportCSV}
                  className="bg-sage-dark text-nuri-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-sage-dark/90 transition-colors"
                >
                  📥 Export CSV
                </button>
              )}
            </div>

            {entries.length === 0 ? (
              <div className="bg-sage-mist rounded-xl p-12 text-center">
                <p className="text-mid/60">
                  No orders logged yet. Head to the Log Orders tab to get
                  started.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-sage-light/30">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-charcoal text-sage-light">
                      <th
                        className="px-4 py-3 text-left cursor-pointer hover:text-gold transition-colors"
                        onClick={() => toggleSort("date")}
                      >
                        Date{" "}
                        {sortField === "date"
                          ? sortDir === "asc"
                            ? "↑"
                            : "↓"
                          : ""}
                      </th>
                      <th className="px-4 py-3 text-left">Day #</th>
                      <th
                        className="px-4 py-3 text-right cursor-pointer hover:text-gold transition-colors"
                        onClick={() => toggleSort("orders")}
                      >
                        Orders{" "}
                        {sortField === "orders"
                          ? sortDir === "asc"
                            ? "↑"
                            : "↓"
                          : ""}
                      </th>
                      <th
                        className="px-4 py-3 text-right cursor-pointer hover:text-gold transition-colors"
                        onClick={() => toggleSort("revenue")}
                      >
                        Revenue{" "}
                        {sortField === "revenue"
                          ? sortDir === "asc"
                            ? "↑"
                            : "↓"
                          : ""}
                      </th>
                      <th className="px-4 py-3 text-right">Cumulative</th>
                      <th className="px-4 py-3 text-right">% Break-Even</th>
                      <th className="px-4 py-3 text-right">% Goal</th>
                      <th className="px-4 py-3 text-center w-16"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedEntries.map((entry) => {
                      const dayNum = getDayNumber(
                        settings.launchDate,
                        entry.date
                      );
                      const cumRev = cumulativeByEntry.get(entry.id) || 0;
                      const pctBE = (
                        (cumRev / settings.cashRecoveryTarget) *
                        100
                      ).toFixed(1);
                      const pctGoal = (
                        (cumRev / settings.revenueGoal90Day) *
                        100
                      ).toFixed(1);
                      return (
                        <tr
                          key={entry.id}
                          className="border-t border-sage-light/20 hover:bg-sage-mist/50 transition-colors"
                        >
                          <td className="px-4 py-3">
                            {formatDate(entry.date)}
                          </td>
                          <td className="px-4 py-3">
                            {settings.launchDate ? dayNum : "—"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {entry.orders}
                          </td>
                          <td className="px-4 py-3 text-right font-medium">
                            BDT {formatBDT(entry.revenue)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            BDT {formatBDT(cumRev)}
                          </td>
                          <td className="px-4 py-3 text-right">{pctBE}%</td>
                          <td className="px-4 py-3 text-right">{pctGoal}%</td>
                          <td className="px-4 py-3 text-center">
                            <button
                              onClick={() => setDeleteEntryId(entry.id)}
                              className="text-red-400 hover:text-red-600 transition-colors text-xs"
                              title="Delete entry"
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── CHART TAB ────────────────────────────────────── */}
        {activeTab === "chart" && (
          <div>
            <h2 className="font-heading text-2xl font-bold text-charcoal mb-6">
              Revenue Projection
            </h2>

            {!settings.launchDate ? (
              <div className="bg-sage-mist rounded-xl p-12 text-center">
                <p className="text-mid/60">
                  Set a launch date in Settings to see the projection chart.
                </p>
              </div>
            ) : (
              <div className="bg-sage-mist rounded-xl p-4 md:p-6">
                {/* Legend */}
                <div className="flex flex-wrap gap-4 mb-4 text-xs text-mid">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-sm bg-sage-dark inline-block" />
                    Daily Revenue
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-gold inline-block" />
                    Cumulative Revenue
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="w-6 inline-block"
                      style={{
                        borderTop: "2px dashed #8A9E87",
                        height: 0,
                        verticalAlign: "middle",
                      }}
                    />
                    Target Trajectory
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className="w-6 inline-block"
                      style={{
                        borderTop: "2px solid #C4A962",
                        height: 0,
                        verticalAlign: "middle",
                      }}
                    />
                    Break-Even (BDT {formatBDT(settings.cashRecoveryTarget)})
                  </span>
                </div>

                <ResponsiveContainer width="100%" height={400}>
                  <ComposedChart data={chartData}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="#B8C9B5"
                      opacity={0.4}
                    />
                    <XAxis
                      dataKey="day"
                      tick={{ fontSize: 10, fill: "#5A5A56" }}
                      interval={9}
                    />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 10, fill: "#5A5A56" }}
                      tickFormatter={(v: number) =>
                        `${(v / 1000).toFixed(0)}k`
                      }
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      tick={{ fontSize: 10, fill: "#5A5A56" }}
                      tickFormatter={(v: number) =>
                        `${(v / 1000).toFixed(0)}k`
                      }
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#FAFAF7",
                        border: "1px solid #B8C9B5",
                        borderRadius: "8px",
                        fontFamily: "DM Sans, sans-serif",
                        fontSize: "12px",
                      }}
                      formatter={(value, name) => [
                        `BDT ${formatBDT(Number(value))}`,
                        String(name),
                      ]}
                    />
                    {/* Break-even reference line */}
                    <ReferenceLine
                      yAxisId="right"
                      y={settings.cashRecoveryTarget}
                      stroke="#C4A962"
                      strokeWidth={2}
                      label={{
                        value: `Break-Even: BDT ${formatBDT(settings.cashRecoveryTarget)}`,
                        position: "insideTopRight",
                        fill: "#C4A962",
                        fontSize: 11,
                      }}
                    />
                    {/* Daily revenue bars */}
                    <Bar
                      yAxisId="left"
                      dataKey="revenue"
                      name="Daily Revenue"
                      fill="#5C7359"
                      radius={[2, 2, 0, 0]}
                      opacity={0.8}
                    />
                    {/* Target trajectory (dotted line) */}
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="target"
                      name="Target Trajectory"
                      stroke="#8A9E87"
                      strokeWidth={2}
                      strokeDasharray="8 4"
                      dot={false}
                    />
                    {/* Cumulative revenue line */}
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="cumulative"
                      name="Cumulative Revenue"
                      stroke="#C4A962"
                      strokeWidth={2.5}
                      dot={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {/* ── SETTINGS TAB ─────────────────────────────────── */}
        {activeTab === "settings" && (
          <div className="max-w-2xl mx-auto">
            <h2 className="font-heading text-2xl font-bold text-charcoal mb-6">
              Settings
            </h2>

            <div className="space-y-6">
              {/* Launch date */}
              <div className="bg-sage-mist rounded-xl p-6">
                <h3 className="font-heading text-lg font-semibold text-charcoal mb-4">
                  Launch Date
                </h3>
                <input
                  type="date"
                  value={editSettings.launchDate}
                  onChange={(e) =>
                    setEditSettings({
                      ...editSettings,
                      launchDate: e.target.value,
                    })
                  }
                  className="w-full px-4 py-2.5 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 font-body"
                />
              </div>

              {/* Fixed costs */}
              <div className="bg-sage-mist rounded-xl p-6">
                <h3 className="font-heading text-lg font-semibold text-charcoal mb-4">
                  Fixed Costs (90-Day Period)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(
                    Object.keys(FIXED_COST_LABELS) as Array<
                      keyof Settings["fixedCosts"]
                    >
                  ).map((key) => (
                    <div key={key}>
                      <label className="block text-xs font-medium text-mid mb-1">
                        {FIXED_COST_LABELS[key]}
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-mid/50 text-sm">
                          BDT
                        </span>
                        <input
                          type="number"
                          value={editSettings.fixedCosts[key]}
                          onChange={(e) =>
                            setEditSettings({
                              ...editSettings,
                              fixedCosts: {
                                ...editSettings.fixedCosts,
                                [key]: parseInt(e.target.value) || 0,
                              },
                            })
                          }
                          className="w-full pl-12 pr-4 py-2 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 text-sm font-body"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 pt-4 border-t border-sage-light/40 flex justify-between">
                  <span className="text-sm font-medium text-charcoal">
                    Total Fixed Costs
                  </span>
                  <span className="font-heading text-lg font-bold text-charcoal">
                    BDT{" "}
                    {formatBDT(
                      Object.values(editSettings.fixedCosts).reduce(
                        (a, b) => a + b,
                        0
                      )
                    )}
                  </span>
                </div>
              </div>

              {/* Revenue configuration */}
              <div className="bg-sage-mist rounded-xl p-6">
                <h3 className="font-heading text-lg font-semibold text-charcoal mb-4">
                  Revenue Configuration
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-mid mb-1">
                      AOV Target (BDT)
                    </label>
                    <input
                      type="number"
                      value={editSettings.aovTarget}
                      onChange={(e) =>
                        setEditSettings({
                          ...editSettings,
                          aovTarget: parseInt(e.target.value) || 0,
                        })
                      }
                      className="w-full px-4 py-2 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 text-sm font-body"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-mid mb-1">
                      Gross Margin (%)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={editSettings.grossMarginPercent}
                      onChange={(e) =>
                        setEditSettings({
                          ...editSettings,
                          grossMarginPercent: parseInt(e.target.value) || 0,
                        })
                      }
                      className="w-full px-4 py-2 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 text-sm font-body"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-mid mb-1">
                      90-Day Revenue Goal (BDT)
                    </label>
                    <input
                      type="number"
                      value={editSettings.revenueGoal90Day}
                      onChange={(e) =>
                        setEditSettings({
                          ...editSettings,
                          revenueGoal90Day: parseInt(e.target.value) || 0,
                        })
                      }
                      className="w-full px-4 py-2 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 text-sm font-body"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-mid mb-1">
                      Cash Recovery Target (BDT)
                    </label>
                    <input
                      type="number"
                      value={editSettings.cashRecoveryTarget}
                      onChange={(e) =>
                        setEditSettings({
                          ...editSettings,
                          cashRecoveryTarget: parseInt(e.target.value) || 0,
                        })
                      }
                      className="w-full px-4 py-2 rounded-lg border border-sage-light bg-nuri-white text-charcoal focus:outline-none focus:ring-2 focus:ring-sage-dark/30 text-sm font-body"
                    />
                  </div>
                </div>

                {/* Show calculated true break-even */}
                <div className="mt-4 pt-4 border-t border-sage-light/40">
                  <p className="text-xs text-mid/60">
                    Calculated True Break-Even: BDT{" "}
                    {formatBDT(
                      editSettings.grossMarginPercent > 0
                        ? Math.round(
                            Object.values(editSettings.fixedCosts).reduce(
                              (a, b) => a + b,
                              0
                            ) /
                              (editSettings.grossMarginPercent / 100)
                          )
                        : 0
                    )}{" "}
                    (Total Fixed Costs ÷ Gross Margin %)
                  </p>
                </div>
              </div>

              {/* Save / Reset */}
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={handleSaveSettings}
                  className="flex-1 bg-sage-dark text-nuri-white py-3 rounded-lg font-semibold hover:bg-sage-dark/90 transition-colors"
                >
                  Save Settings
                </button>
                <button
                  onClick={() => setShowResetConfirm(true)}
                  className="flex-1 bg-red-50 text-red-600 py-3 rounded-lg font-semibold border border-red-200 hover:bg-red-100 transition-colors"
                >
                  Reset All Data
                </button>
              </div>

              {settingsSaved && (
                <div className="text-center text-sage-dark font-medium animate-fade-in-up">
                  ✓ Settings saved!
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ── DELETE ENTRY CONFIRMATION MODAL ────────────────── */}
      {deleteEntryId && (
        <div className="fixed inset-0 z-[100] bg-charcoal/60 flex items-center justify-center p-4">
          <div className="bg-nuri-white rounded-2xl p-8 max-w-sm w-full shadow-xl">
            <h3 className="font-heading text-xl font-bold text-charcoal mb-3">
              Delete This Entry?
            </h3>
            <p className="text-sm text-mid mb-6">
              This will permanently remove the order entry. This action cannot
              be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteEntryId(null)}
                className="flex-1 py-2.5 rounded-lg border border-sage-light text-mid font-medium hover:bg-sage-mist transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteEntry(deleteEntryId)}
                className="flex-1 py-2.5 rounded-lg bg-red-500 text-white font-medium hover:bg-red-600 transition-colors"
              >
                Yes, Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── RESET CONFIRMATION MODAL ───────────────────────── */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-[100] bg-charcoal/60 flex items-center justify-center p-4">
          <div className="bg-nuri-white rounded-2xl p-8 max-w-sm w-full shadow-xl">
            <h3 className="font-heading text-xl font-bold text-charcoal mb-3">
              Reset All Data?
            </h3>
            <p className="text-sm text-mid mb-6">
              This will permanently delete all logged orders and reset all
              settings to defaults. This action cannot be undone.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowResetConfirm(false)}
                className="flex-1 py-2.5 rounded-lg border border-sage-light text-mid font-medium hover:bg-sage-mist transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleResetAll}
                className="flex-1 py-2.5 rounded-lg bg-red-500 text-white font-medium hover:bg-red-600 transition-colors"
              >
                Yes, Reset Everything
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── FOOTER ─────────────────────────────────────────── */}
      <footer className="mt-auto border-t border-sage-light/30 bg-sage-mist/50">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between text-xs text-mid/50">
          <span>NURI — 100% Authentic K-Beauty</span>
          <span>Bangladesh 🇧🇩</span>
        </div>
      </footer>
    </div>
  );
}
