import { CanvasGameScene } from "../shared/CanvasGameScene";
import { createBrickYardEngine } from "./engine";

export class BrickYardScene extends CanvasGameScene {
  constructor() {
    super("BrickYard.Game", "brick-yard", createBrickYardEngine);
  }
}
