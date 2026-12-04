import { CanvasGameScene } from "../shared/CanvasGameScene";
import { createSpiderEngine } from "./engine";

export class SpiderScene extends CanvasGameScene {
  constructor() {
    super("Spider.Game", "spider", createSpiderEngine);
  }
}
