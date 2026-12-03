import { lazy, Suspense } from "react";

const Login = lazy(() => import("./Login"));
const Settings = lazy(() => import("./Settings"));
const Workspace = lazy(() => import("./Workspace"));

export default function App() {
  const page = window.location.pathname === "/login"
    ? <Login />
    : window.location.pathname.startsWith("/settings")
      ? <Settings />
      : <Workspace />;
  return <Suspense fallback={null}>{page}</Suspense>;
}
