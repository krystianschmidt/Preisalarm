import type { MetadataRoute } from "next";

/**
 * What a phone needs to put this on its home screen like an app.
 *
 * The pictures are made from `app/icon.svg`: some phones take nothing but PNG.
 * The colour is the canvas from `app/globals.css`, which cannot be read here.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Preiswächter",
    lang: "de",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f6f3",
    theme_color: "#f6f6f3",
    icons: [
      { src: "/symbol-192.png", sizes: "192x192", type: "image/png" },
      { src: "/symbol-512.png", sizes: "512x512", type: "image/png" },
      {
        // Filled to the edge, for phones that cut every icon to one shape.
        src: "/symbol-rand-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
