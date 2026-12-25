import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/gerencia/$token")({
  beforeLoad: () => {
    throw redirect({ to: "/painel" });
  },
  head: () => ({
    meta: [{ name: "robots", content: "noindex, nofollow, noarchive" }],
  }),
});
