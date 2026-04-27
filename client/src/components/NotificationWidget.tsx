import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { listNotifications, markNotificationRead, markAllNotificationsRead, type Notification } from "../lib/api";

function BellIcon({ className }: { className?: string }) {
  return (
    <svg className={className} xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function NotificationWidget() {
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await listNotifications({ limit: 30 });
      setItems(res.items);
    } catch {
      setItems([]);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 45000);
    return () => clearInterval(interval);
  }, [fetchNotifications]);

  const unreadCount = items.filter((n) => !n.read).length;

  const handleMarkRead = async (id: string) => {
    try {
      await markNotificationRead(id);
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch {}
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0) return;
    setLoading(true);
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {}
    setLoading(false);
  };

  const formatDate = (s: string) => {
    const d = new Date(s);
    const now = new Date();
    const today = now.toDateString() === d.toDateString();
    if (today) return d.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleDateString("es", { day: "numeric", month: "short" });
  };

  return (
    <div className="fixed top-4 right-4 z-20 md:top-5 md:right-6">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center justify-center w-9 h-9 rounded-full bg-slate-800/90 text-white shadow-lg hover:bg-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-400"
        aria-label={unreadCount > 0 ? `${unreadCount} notificaciones sin leer` : "Notificaciones"}
      >
        <BellIcon />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="absolute top-12 right-0 w-[min(320px,calc(100vw-2rem))] rounded-lg border border-stone-200 bg-panel shadow-xl overflow-hidden" style={{ maxHeight: "min(320px,60vh)" }}>
            <div className="flex items-center justify-between px-3 py-2 border-b border-stone-200 bg-slate-50">
              <span className="text-xs font-semibold text-slate-700">Notificaciones</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={loading}
                  className="text-xs text-sky-600 hover:underline disabled:opacity-50"
                >
                  Marcar todas leídas
                </button>
              )}
            </div>
            <div className="overflow-y-auto" style={{ maxHeight: "min(280px,50vh)" }}>
              {items.length === 0 ? (
                <p className="px-3 py-4 text-xs text-slate-500 text-center">No hay notificaciones</p>
              ) : (
                items.map((n) => (
                  <div
                    key={n.id}
                    className={`flex gap-2 px-3 py-2 border-b border-stone-100 last:border-0 ${!n.read ? "bg-sky-50/60" : ""}`}
                  >
                    {!n.read && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500" aria-hidden />}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-slate-800 leading-tight">{n.title}</span>
                        <span className="text-[10px] text-slate-400 shrink-0">{formatDate(n.created_at)}</span>
                      </div>
                      {n.message && <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">{n.message}</p>}
                      <div className="mt-1 flex items-center gap-2">
                        {n.link && (
                          <Link
                            to={n.link}
                            onClick={() => { setOpen(false); if (!n.read) handleMarkRead(n.id); }}
                            className="text-[10px] text-sky-600 hover:underline"
                          >
                            Ver
                          </Link>
                        )}
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => handleMarkRead(n.id)}
                            className="text-[10px] text-slate-500 hover:text-slate-700"
                          >
                            Marcar leída
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="fixed inset-0 -z-10"
            aria-label="Cerrar"
          />
        </>
      )}
    </div>
  );
}
