import { CanvasGameScene } from "../shared/CanvasGameScene";
import { createCricketEngine } from "./engine";

export class RetroCricketScene extends CanvasGameScene {
  constructor() {
    super("RetroCricket.Game", "retro-cricket", createCricketEngine);
  }
}
