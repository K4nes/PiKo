import { lazy, Suspense } from "react";
import { usePathname } from "./router";

const Login = lazy(() => import("./Login"));
const Settings = lazy(() => import("./Settings"));
const Workspace = lazy(() => import("./Workspace"));

export default function App() {
  const pathname = usePathname();
  return (
    <Suspense
      fallback={
        <div className="boot" aria-busy="true">
          <span className="boot-mark">π</span>
        </div>
      }
    >
      {pathname === "/login" ? <Login /> : pathname.startsWith("/settings") ? <Settings /> : <Workspace />}
    </Suspense>
  );
}
