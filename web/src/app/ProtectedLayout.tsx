import { useEffect } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { endSigningOut, isSigningOut, useSession } from "../lib/session";
import { ChatShell } from "../features/chats/ChatShell";
import { DelayedLoader } from "../components/Spinner";

export default function ProtectedLayout() {
  const location = useLocation();
  const { data: user, isLoading } = useSession();

  useEffect(() => () => endSigningOut(), []);

  if (isLoading) {
    return (
      <div className="route-loading">
        <DelayedLoader active label="Checking your session…" />
      </div>
    );
  }

  if (!user) {
    if (isSigningOut()) return null;
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  return <ChatShell user={user} />;
}
