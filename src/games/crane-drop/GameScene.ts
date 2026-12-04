import { CanvasGameScene } from "../shared/CanvasGameScene";
import { createCraneEngine } from "./engine";

export class CraneDropScene extends CanvasGameScene {
  constructor() {
    super("CraneDrop.Game", "crane-drop", createCraneEngine);
  }
}
