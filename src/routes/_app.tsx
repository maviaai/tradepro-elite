import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ShellFrame } from "@/components/app-shell";

export const Route = createFileRoute("/_app")({
  component: function DeskLayout() {
    return (
      <ShellFrame>
        <Outlet />
      </ShellFrame>
    );
  },
});
