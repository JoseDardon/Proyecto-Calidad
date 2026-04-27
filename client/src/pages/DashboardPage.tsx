import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { getDashboardSummary, type DashboardSummary } from "../lib/api";

const container = { 
  hidden: { opacity: 0 }, 
  show: { 
    opacity: 1, 
    transition: { 
      staggerChildren: 0.08,
      delayChildren: 0.1
    } 
  } 
};

const item = { 
  hidden: { opacity: 0, y: 20, scale: 0.95 }, 
  show: { 
    opacity: 1, 
    y: 0, 
    scale: 1,
    transition: {
      type: "spring",
      stiffness: 100,
      damping: 15
    }
  } 
};

export function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const sum = await getDashboardSummary();
        if (!alive) return;
        setSummary(sum);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Error");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
        <h1 className="text-2xl font-semibold text-slate-800">Monitoreo en tiempo real</h1>
      </motion.div>

      {error && (
        <motion.div
          className="card border-red-200 bg-red-50 text-red-800"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
        >
          <b>Error</b>: {error}
        </motion.div>
      )}

      {summary != null && (
        <motion.div
          className="grid gap-4 grid-cols-1 sm:grid-cols-3 lg:grid-cols-3 grid-kpis"
          variants={container}
          initial="hidden"
          animate="show"
        >
          {[
            { label: "Encuestas (mediciones)", value: summary.surveys_count, border: "" },
            { label: "Visitas o actividades programadas (calendario)", value: summary.audits_scheduled, border: "" },
          ].map((k) => (
            <motion.div
              key={k.label}
              className={`card ${k.border}`}
              variants={item}
              whileHover={{ 
                y: -4, 
                scale: 1.02,
                boxShadow: "0 8px 25px rgba(0, 0, 0, 0.1)",
                transition: { 
                  type: "spring", 
                  stiffness: 300,
                  damping: 20
                }
              }}
              whileTap={{ scale: 0.98 }}
            >
              <motion.div 
                className="text-xs font-medium uppercase tracking-wide text-slate-500"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.1 }}
              >
                {k.label}
              </motion.div>
              <motion.div 
                className="mt-1 text-2xl font-bold text-slate-800"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ 
                  delay: 0.2,
                  type: "spring",
                  stiffness: 150
                }}
              >
                {k.value}
              </motion.div>
            </motion.div>
          ))}
        </motion.div>
      )}

    </div>
  );
}
