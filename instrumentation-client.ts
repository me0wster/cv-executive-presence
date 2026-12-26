import posthog from "posthog-js";

const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;

if (posthogKey) {
  posthog.init(posthogKey, {
    api_host: "/ingest",
    ui_host: "https://us.posthog.com",
    // This runs before hydration, so scripts PostHog adds must stay out of <body>.
    external_scripts_inject_target: "head",
  });
}
