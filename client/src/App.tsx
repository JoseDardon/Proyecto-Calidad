import { Navigate, Route, Routes } from "react-router-dom";
import { getToken } from "./lib/auth";
import { AppLayout } from "./ui/AppLayout";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { SurveysPage } from "./pages/SurveysPage";
import { ProgramacionPage } from "./pages/ProgramacionPage";
import { ReportesPage } from "./pages/ReportesPage";
import { StandardsPage } from "./pages/StandardsPage";
import { MedicionesGuardadasPage } from "./pages/MedicionesGuardadasPage";
import { EncuestasResultadosPage } from "./pages/EncuestasResultadosPage";

function Protected({ children }: { children: React.ReactNode }) {
  const token = getToken();
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <Protected>
            <AppLayout />
          </Protected>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="encuestas" element={<SurveysPage />} />
        <Route path="programacion" element={<ProgramacionPage />} />
        <Route path="reportes" element={<ReportesPage />} />
        <Route path="estandares" element={<StandardsPage />} />
        <Route path="mediciones-guardadas" element={<MedicionesGuardadasPage />} />
        <Route path="encuestas-resultados" element={<EncuestasResultadosPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
