export default {
  devIndicators: false,
  async headers() {
    return [
      {
        // Capas de la presentación de entrada: el nombre de cada archivo lleva
        // la huella de su contenido (scripts/intro-assets.mjs).
        source: "/intro/:file*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};
