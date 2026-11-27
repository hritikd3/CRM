/** Lets the team "Add to Home screen" on phones and open the CRM like an app. */
export default function manifest() {
  const name = process.env.NEXT_PUBLIC_APP_NAME || "Lead Desk";
  return {
    name,
    short_name: name,
    description: "Simple CRM for Meta leads",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f7f8",
    theme_color: "#4f46e5",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
