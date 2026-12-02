import Login from "./Login";
import Settings from "./Settings";
import Workspace from "./Workspace";

export default function App() {
  if (window.location.pathname === "/login") return <Login />;
  if (window.location.pathname.startsWith("/settings")) return <Settings />;
  return <Workspace />;
}
