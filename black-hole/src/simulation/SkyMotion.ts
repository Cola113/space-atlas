import { mod } from './model';

const PERIOD = 120;
export interface SkyState { moving: boolean; seconds: number }

/** Presentation only: a short, closed path through a synthetic background.
 * Time is reduced before subtraction to keep sub-frame precision at 1e12s.
 * A held sky stays at the selected epoch; resuming does not jump ahead. */
export class SkyMotion {
  private reference = 0;
  private moving = true;

  private at(time: number) {
    return this.moving ? mod(mod(time,PERIOD) + this.reference,PERIOD) : this.reference;
  }

  state(time: number): SkyState { return {moving:this.moving, seconds:this.at(time)}; }

  set(moving: boolean, time: number, seconds = this.at(time)) {
    this.reference = mod(seconds - (moving ? mod(time,PERIOD) : 0),PERIOD);
    this.moving = moving;
  }

  offset(time: number, target: { set(x: number,y: number,z: number): unknown }) {
    const phase = this.at(time) * (2*Math.PI/PERIOD);
    const a = Math.sin(phase), b = .5*(1-Math.cos(phase));
    target.set(.91*a+.275*b, .25*a-.958*b, -.31*a+.047*b);
  }
}
