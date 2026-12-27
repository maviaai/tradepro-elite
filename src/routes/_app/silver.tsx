import { createFileRoute } from "@tanstack/react-router";
import { MetalDesk } from "@/components/metal-desk";

export const Route = createFileRoute("/_app/silver")({
  component: function SilverPage() {
    return <MetalDesk symbol="XAGUSD" />;
  },
});
