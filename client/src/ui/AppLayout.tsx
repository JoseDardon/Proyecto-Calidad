import { useEffect, useState, useCallback } from "react";
import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { clearToken } from "../lib/auth";
import { getDashboardSummary, type AuditTodayItem } from "../lib/api";
import { NotificationWidget } from "../components/NotificationWidget";

const navItems = [
  { to: "/", end: true, label: "Monitoreo en tiempo real" },
  { to: "/encuestas", end: false, label: "Mediciones por encuesta" },
  { to: "/estandares", end: false, label: "Medición de estándares" },
  { to: "/mediciones-guardadas", end: false, label: "Mediciones guardadas" },
  { to: "/encuestas-resultados", end: false, label: "Resultados de encuestas" },
  { to: "/programacion", end: false, label: "Calendario" },
  { to: "/reportes", end: false, label: "Reportes" },
];

const pageVariants = {
  initial: { opacity: 0, y: 20, scale: 0.98 },
  animate: { 
    opacity: 1, 
    y: 0, 
    scale: 1,
    transition: {
      type: "spring",
      stiffness: 100,
      damping: 20,
      staggerChildren: 0.1
    }
  },
  exit: { 
    opacity: 0, 
    y: -10, 
    scale: 0.98,
    transition: {
      duration: 0.2
    }
  },
};

const sidebarVariants = {
  hidden: { x: -260, opacity: 0 },
  visible: { 
    x: 0, 
    opacity: 1,
    transition: {
      type: "spring",
      stiffness: 100,
      damping: 20,
      staggerChildren: 0.05,
      delayChildren: 0.1
    }
  }
};

const navItemVariants = {
  hidden: { opacity: 0, x: -20 },
  visible: { 
    opacity: 1, 
    x: 0,
    transition: {
      type: "spring",
      stiffness: 120,
      damping: 15
    }
  }
};

const BANNER_DISMISS_KEY = "audit-banner-dismissed";

export function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [auditsToday, setAuditsToday] = useState<AuditTodayItem[]>([]);
  const [bannerDismissed, setBannerDismissed] = useState(() => {
    try {
      const stored = sessionStorage.getItem(BANNER_DISMISS_KEY);
      if (!stored) return false;
      const [date] = stored.split(":");
      return date === new Date().toISOString().slice(0, 10);
    } catch {
      return false;
    }
  });

  // Banner: 8:00–17:00 (hasta 4pm inclusive); a las 22:00 solo ~1 de cada 3 días (misma semilla que server/src/index.ts)
  const [isBannerTimeWindow, setIsBannerTimeWindow] = useState(() => {
    const d = new Date();
    const h = d.getHours();
    if (h >= 8 && h < 17) return true;
    if (h >= 22 && h < 23) {
      const seed = d.getDate() + d.getMonth() * 31 + d.getFullYear();
      return seed % 3 === 0;
    }
    return false;
  });

  useEffect(() => {
    const update = () => {
      const d = new Date();
      const h = d.getHours();
      if (h >= 8 && h < 17) setIsBannerTimeWindow(true);
      else if (h >= 22 && h < 23) {
        const seed = d.getDate() + d.getMonth() * 31 + d.getFullYear();
        setIsBannerTimeWindow(seed % 3 === 0);
      } else setIsBannerTimeWindow(false);
    };
    update();
    const id = setInterval(update, 60_000);
    return () => clearInterval(id);
  }, []);

  const fetchAuditsToday = useCallback(() => {
    getDashboardSummary()
      .then((s) => setAuditsToday(s.audits_today ?? []))
      .catch(() => setAuditsToday([]));
  }, []);

  useEffect(() => {
    fetchAuditsToday();
  }, [fetchAuditsToday]);

  useEffect(() => {
    const handler = () => fetchAuditsToday();
    window.addEventListener("refresh-dashboard", handler);
    return () => window.removeEventListener("refresh-dashboard", handler);
  }, [fetchAuditsToday]);

  const dismissBanner = useCallback(() => {
    const today = new Date().toISOString().slice(0, 10);
    sessionStorage.setItem(BANNER_DISMISS_KEY, `${today}:1`);
    setBannerDismissed(true);
  }, []);

  return (
    <div className="relative grid min-h-screen grid-cols-1 md:grid-cols-[260px_1fr]">
      {/* Fondo de toda la página (segmentos principales: dashboard, encuestas, estándares, etc.) */}
      <div
        className="fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url(/fondo-app.jpg)" }}
      />
      <div className="fixed inset-0 z-[1] bg-[#faf5ec]/18" aria-hidden />
      <motion.aside
        className="relative z-10 flex flex-col border-r border-white/10 bg-slate-900/95 px-4 py-5 text-slate-200 backdrop-blur-sm"
        variants={sidebarVariants}
        initial="hidden"
        animate="visible"
      >
        <motion.div
          className="font-semibold tracking-wide text-white"
          variants={navItemVariants}
        >
          Ministerio de Salud · Calidad
        </motion.div>
        <motion.p 
          className="mt-1 text-xs text-slate-400"
          variants={navItemVariants}
        >
          Tablero de comando digital · Estrategia Nacional de Salud Digital 2022-2032
        </motion.p>
        <motion.nav 
          className="mt-4 flex flex-col gap-1"
          variants={navItemVariants}
        >
          {navItems.map((item, i) => (
            <motion.div
              key={item.to}
              variants={navItemVariants}
              whileHover={{ x: 4 }}
              transition={{ type: "spring", stiffness: 300 }}
            >
              <NavLink
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `block rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-300 ${
                    isActive
                      ? "bg-sky-500/20 text-sky-300 shadow-lg shadow-sky-500/10"
                      : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                  }`
                }
              >
                {item.label}
              </NavLink>
            </motion.div>
          ))}
        </motion.nav>
        <motion.div 
          className="mt-6"
          variants={navItemVariants}
        >
          <motion.button
            type="button"
            className="btn btn-secondary w-full border-slate-600 bg-slate-800/50 text-slate-300 hover:bg-slate-700/50 hover:text-white focus:ring-slate-500"
            onClick={() => {
              clearToken();
              navigate("/login");
            }}
            whileHover={{ 
              scale: 1.02,
              boxShadow: "0 4px 12px rgba(0, 0, 0, 0.15)"
            }}
            whileTap={{ scale: 0.98 }}
            transition={{ type: "spring", stiffness: 300 }}
          >
            Cerrar sesión
          </motion.button>
        </motion.div>
      </motion.aside>
      <main className="relative z-10 content overflow-auto">
        <NotificationWidget />
        {auditsToday.length > 0 && !bannerDismissed && isBannerTimeWindow && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0 }}
            className="mx-4 mt-4 mb-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 shadow-sm relative"
          >
            <button
              type="button"
              onClick={dismissBanner}
              className="absolute top-2 right-2 text-amber-600 hover:text-amber-800 text-lg leading-none p-1"
              aria-label="Cerrar anuncio"
              title="Cerrar (se ocultará hasta mañana)"
            >
              ×
            </button>
            <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
              <div>
                <p className="font-semibold text-amber-900">
                  Hoy tienes {auditsToday.length} {auditsToday.length === 1 ? "actividad" : "actividades"} programada{auditsToday.length === 1 ? "" : "s"}
                </p>
                <p className="text-sm text-amber-800 mt-0.5">
                  {auditsToday.map((a) => (
                    <span key={a.id} className="mr-3">
                      {a.type === "visita"
                        ? "Visita programada"
                        : a.type === "medicion"
                          ? "Medición"
                          : a.type === "seguimiento"
                            ? "Seguimiento"
                            : a.type === "auditoria"
                              ? "Auditoría"
                              : a.type === "supervision"
                                ? "Supervisión"
                                : a.type}
                      : {a.title} — {new Date(a.scheduled_at).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}
                    </span>
                  ))}
                </p>
              </div>
              <NavLink
                to="/programacion"
                className="btn btn-primary text-sm py-1.5"
              >
                Ver calendario →
              </NavLink>
            </div>
          </motion.div>
        )}
        <AnimatePresence mode="wait">
          <motion.div
            key={location.key || location.pathname}
            variants={pageVariants}
            initial="initial"
            animate="animate"
            exit="exit"
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
