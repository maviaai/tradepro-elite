import { createFileRoute } from "@tanstack/react-router";
import { MetalDesk } from "@/components/metal-desk";

export const Route = createFileRoute("/_app/gold")({
  component: function GoldPage() {
    return <MetalDesk symbol="XAUUSD" />;
  },
});
