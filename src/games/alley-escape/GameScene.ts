import { CanvasGameScene } from "../shared/CanvasGameScene";
import { createAlleyEngine } from "./engine";

export class AlleyEscapeScene extends CanvasGameScene {
  constructor() {
    super("AlleyEscape.Game", "alley-escape", createAlleyEngine);
  }
}
