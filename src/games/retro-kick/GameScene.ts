import { CanvasGameScene } from "../shared/CanvasGameScene";
import { createKickEngine } from "./engine";

export class RetroKickScene extends CanvasGameScene {
  constructor() {
    super("RetroKick.Game", "retro-kick", createKickEngine);
  }
}
