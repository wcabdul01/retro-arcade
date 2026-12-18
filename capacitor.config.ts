import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.retroarcade.app",
  appName: "Retro Arcade",
  webDir: "dist",
  ios: {
    // The web page runs edge to edge, under the status bar, and the native
    // view behind it has the LCD colour, so no other colour shows anywhere.
    contentInset: "never",
    backgroundColor: "#abb18c",
  },
};

export default config;
