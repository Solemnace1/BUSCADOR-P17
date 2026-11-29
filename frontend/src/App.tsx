import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Marco } from "@/components/Marco";
import { Cargando } from "@/components/ui/basicos";
import { t, useIdioma } from "@/lib/idioma";
import { useSesion } from "@/lib/sesion";
import { Alertas } from "@/pages/Alertas";
import { Auditoria } from "@/pages/Auditoria";
import { Buscar } from "@/pages/Buscar";
import { Coleccion, Colecciones } from "@/pages/Colecciones";
import { Configuracion } from "@/pages/Configuracion";
import { Historial } from "@/pages/Historial";
import { Ley, Leyes } from "@/pages/Leyes";
import { Login, Restablecer } from "@/pages/Login";
import { ArticuloPagina, Tesis } from "@/pages/Tesis";

function Protegida({ children, permiso }: { children: React.ReactNode; permiso?: string }) {
  const { usuario, cargando, puede } = useSesion();
  const loc = useLocation();
  if (cargando) return <div className="grid min-h-dvh place-items-center"><Cargando texto={t("Abriendo tu despacho…")} /></div>;
  if (!usuario) return <Navigate to="/entrar" replace state={{ de: loc.pathname + loc.search }} />;
  if (permiso && !puede(permiso)) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  useIdioma();
  return (
    <Routes>
      <Route path="/entrar" element={<Login />} />
      <Route path="/restablecer" element={<Restablecer />} />
      <Route element={<Protegida><Marco /></Protegida>}>
        <Route index element={<Buscar />} />
        <Route path="tesis/:id" element={<Tesis />} />
        <Route path="articulos/:id" element={<ArticuloPagina />} />
        <Route path="leyes" element={<Leyes />} />
        <Route path="leyes/:ley" element={<Ley />} />
        <Route path="colecciones" element={<Colecciones />} />
        <Route path="colecciones/:id" element={<Coleccion />} />
        <Route path="alertas" element={<Alertas />} />
        <Route path="historial" element={<Historial />} />
        <Route path="auditoria" element={<Protegida permiso="auditoria:ver"><Auditoria /></Protegida>} />
        <Route path="configuracion" element={<Configuracion />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
