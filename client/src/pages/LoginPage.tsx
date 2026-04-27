import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { setToken } from "../lib/auth";
import * as api from "../lib/api";

type Panel = "choice" | "login" | "register";

const BRAND = "Ministerio de Salud · Calidad";

export function LoginPage() {
  const navigate = useNavigate();
  const [panel, setPanel] = useState<Panel>("choice");
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [ministryCode, setMinistryCode] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regRole, setRegRole] = useState<"lectura" | "calidad" | "admin">("lectura");
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  const canLogin = useMemo(
    () => loginUsername.trim().length > 0 && loginPassword.trim().length > 0,
    [loginUsername, loginPassword]
  );
  const canRegister = useMemo(
    () =>
      ministryCode.trim().length > 0 &&
      regUsername.trim().length >= 2 &&
      regPassword.length >= 6,
    [ministryCode, regUsername, regPassword]
  );

  const handleLogin = async () => {
    setLoginLoading(true);
    setLoginError(null);
    try {
      const res = await api.login(loginUsername, loginPassword);
      setToken(res.token);
      navigate("/");
    } catch (e) {
      setLoginError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleRegister = async () => {
    setRegLoading(true);
    setRegError(null);
    try {
      const res = await api.register({
        ministry_code: ministryCode.trim(),
        username: regUsername.trim(),
        password: regPassword,
        role: regRole,
      });
      setToken(res.token);
      navigate("/");
    } catch (e) {
      setRegError(e instanceof Error ? e.message : "Error");
    } finally {
      setRegLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-slate-900">
      {/* Fondo: pon tu imagen en client/public/ (ej. fondo-login.jpg) y usa la ruta abajo */}
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat"
        style={{
          backgroundImage: "url(/fondo-login.jpg)",
        }}
      />
      <div className="absolute inset-0 z-[1] bg-slate-900/55" aria-hidden />
      {/* Línea central animada: se abre en dos paneles */}
      <motion.div
        className="absolute inset-y-0 left-1/2 z-20 w-1 bg-gradient-to-b from-sky-400 via-sky-500 to-sky-600 shadow-[0_0_30px_rgba(14,165,233,0.5)]"
        initial={{ scaleY: 0, opacity: 1 }}
        animate={{
          scaleY: panel === "choice" ? 1 : 0,
          opacity: panel === "choice" ? 1 : 0,
        }}
        transition={{
          type: "spring",
          stiffness: 120,
          damping: 20,
        }}
        style={{ transformOrigin: "center top" }}
      />

      <AnimatePresence mode="sync">
      {/* Panel izquierdo: Iniciar sesión (visible en choice y login) */}
      {(panel === "choice" || panel === "login") && (
      <motion.div
        key="left"
        className="relative z-10 flex flex-1 flex-col items-center justify-center px-8 py-12"
        initial={{ x: "-100%" }}
        animate={{ x: 0 }}
        exit={{ x: "-100%" }}
        transition={{
          type: "spring",
          stiffness: 80,
          damping: 22,
        }}
        style={{ willChange: "transform" }}
      >
        <div className="w-full max-w-sm">
          <AnimatePresence mode="wait">
            {panel === "choice" ? (
              <motion.div
                key="choice-left"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="text-center"
              >
                <p className="text-sm font-medium uppercase tracking-widest text-sky-400/90">
                  Acceso al tablero
                </p>
                <motion.button
                  type="button"
                  className="mt-6 w-full rounded-2xl border-2 border-sky-500/60 bg-sky-500/10 px-6 py-4 text-lg font-semibold text-white shadow-lg transition-colors hover:border-sky-400 hover:bg-sky-500/20"
                  onClick={() => setPanel("login")}
                  whileHover={{ scale: 1.02, boxShadow: "0 0 30px rgba(14,165,233,0.2)" }}
                  whileTap={{ scale: 0.98 }}
                >
                  Iniciar sesión
                </motion.button>
              </motion.div>
            ) : (
              <motion.div
                key="login-form"
                initial={{ opacity: 0, x: -30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -30 }}
                transition={{ type: "spring", stiffness: 200 }}
              >
                <div className="mb-6 flex items-center justify-between">
                  <h2 className="text-xl font-semibold text-white">Iniciar sesión</h2>
                  <motion.button
                    type="button"
                    className="rounded-lg px-3 py-1.5 text-sm text-slate-400 hover:bg-white/10 hover:text-white"
                    onClick={() => setPanel("choice")}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                  >
                    ← Volver
                  </motion.button>
                </div>
                <div className="flex flex-col gap-4">
                  <label className="flex flex-col gap-1.5">
                    <input
                      className="rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-3 text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      autoComplete="username"
                      aria-label="Nombre de usuario"
                      autoFocus
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <input
                      className="rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-3 text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                      type="password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      autoComplete="current-password"
                      aria-label="Contraseña"
                    />
                  </label>
                  {loginError && (
                    <motion.div
                      className="rounded-xl bg-red-500/20 px-3 py-2 text-sm text-red-300"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                    >
                      {loginError}
                    </motion.div>
                  )}
                  <motion.button
                    type="button"
                    className="mt-2 w-full rounded-xl bg-sky-500 py-3 font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
                    disabled={!canLogin || loginLoading}
                    onClick={handleLogin}
                    whileHover={canLogin && !loginLoading ? { scale: 1.02 } : {}}
                    whileTap={canLogin && !loginLoading ? { scale: 0.98 } : {}}
                  >
                    {loginLoading ? "Ingresando…" : "Entrar"}
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
      )}

      {/* Línea vertical central (solo en choice) */}
      {panel === "choice" && (
        <div className="absolute left-1/2 top-0 z-10 hidden h-full w-px -translate-x-1/2 bg-slate-700/50 md:block" aria-hidden />
      )}

      {/* Panel derecho: Registro (solo ministerio) (visible en choice y register) */}
      {(panel === "choice" || panel === "register") && (
      <motion.div
        key="right"
        className="relative z-10 flex flex-1 flex-col items-center justify-center px-8 py-12"
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{
          type: "spring",
          stiffness: 80,
          damping: 22,
        }}
        style={{ willChange: "transform" }}
      >
        <div className="w-full max-w-sm">
          <AnimatePresence mode="wait">
            {panel === "choice" ? (
              <motion.div
                key="choice-right"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="text-center"
              >
                <p className="text-sm font-medium uppercase tracking-widest text-amber-400/90">
                  Solo personal del ministerio
                </p>
                <motion.button
                  type="button"
                  className="mt-6 w-full rounded-2xl border-2 border-amber-500/50 bg-amber-500/10 px-6 py-4 text-lg font-semibold text-white shadow-lg transition-colors hover:border-amber-400 hover:bg-amber-500/20"
                  onClick={() => setPanel("register")}
                  whileHover={{ scale: 1.02, boxShadow: "0 0 30px rgba(245,158,11,0.15)" }}
                  whileTap={{ scale: 0.98 }}
                >
                  Registrarse
                </motion.button>
                <p className="muted mt-4 text-xs text-slate-500">
                  Requiere código de acceso del ministerio
                </p>
              </motion.div>
            ) : (
              <motion.div
                key="register-form"
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 30 }}
                transition={{ type: "spring", stiffness: 200 }}
              >
                <div className="mb-6 flex items-center justify-between">
                  <h2 className="text-xl font-semibold text-white">Registro (ministerio)</h2>
                  <motion.button
                    type="button"
                    className="rounded-lg px-3 py-1.5 text-sm text-slate-400 hover:bg-white/10 hover:text-white"
                    onClick={() => setPanel("choice")}
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                  >
                    ← Volver
                  </motion.button>
                </div>
                <div className="flex flex-col gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                      Código de acceso ministerio *
                    </span>
                    <input
                      className="rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-3 text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/30"
                      type="password"
                      value={ministryCode}
                      onChange={(e) => {
                        setMinistryCode(e.target.value);
                        setRegError(null);
                      }}
                      placeholder="Código proporcionado por el ministerio"
                      autoComplete="off"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Usuario</span>
                    <input
                      className="rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-3 text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value)}
                      placeholder="Mínimo 2 caracteres"
                      minLength={2}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Contraseña</span>
                    <input
                      className="rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-3 text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                      type="password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      minLength={6}
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Rol</span>
                    <select
                      className="rounded-xl border border-slate-600 bg-slate-800/80 px-4 py-3 text-white focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
                      value={regRole}
                      onChange={(e) => setRegRole(e.target.value as "lectura" | "calidad" | "admin")}
                    >
                      <option value="lectura">Lectura</option>
                      <option value="calidad">Calidad</option>
                      <option value="admin">Administrador</option>
                    </select>
                  </label>
                  {regError && (
                    <motion.div
                      className="rounded-xl bg-red-500/20 px-3 py-2 text-sm text-red-300"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                    >
                      {regError}
                    </motion.div>
                  )}
                  <motion.button
                    type="button"
                    className="mt-2 w-full rounded-xl bg-amber-500 py-3 font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
                    disabled={!canRegister || regLoading}
                    onClick={handleRegister}
                    whileHover={canRegister && !regLoading ? { scale: 1.02 } : {}}
                    whileTap={canRegister && !regLoading ? { scale: 0.98 } : {}}
                  >
                    {regLoading ? "Creando cuenta…" : "Crear cuenta"}
                  </motion.button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
      )}
      </AnimatePresence>

      {/* Marca central flotante (solo en choice) */}
      <AnimatePresence>
        {panel === "choice" && (
          <motion.div
            className="absolute left-1/2 top-8 z-30 -translate-x-1/2 text-center"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ delay: 0.2, type: "spring", stiffness: 100 }}
          >
            <h1 className="text-lg font-bold tracking-wide text-white/95 md:text-xl">
              {BRAND}
            </h1>
            <p className="mt-0.5 text-xs text-slate-500">
              Tablero de comando · Estrategia Nacional de Salud Digital
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
