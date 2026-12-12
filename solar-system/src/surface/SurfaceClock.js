import { simulationElapsed, simulationRates, defaultSimulationRate } from '../simulation-time.js';

// The date and selected real-time rate carry over from the orbit view.
// Hidden tabs and long stalls do not catch up on resume.
export class SurfaceClock {
  constructor(epoch, rate = defaultSimulationRate, onTimeChange, eventWindow = null) {
    this.epoch = typeof epoch === 'number' ? epoch : Date.parse(epoch);
    if (!Number.isFinite(this.epoch)) throw new RangeError('Invalid surface epoch');
    // A short observation can opt into 1× without introducing that speed
    // into the shared orbit clock or changing its persisted rate list.
    if (eventWindow && !(eventWindow.start <= this.epoch && this.epoch <= eventWindow.end))
      throw new RangeError('Surface epoch outside observation window');
    this.eventWindow = eventWindow;
    this.time = this.epoch;
    this.onTimeChange = onTimeChange;
    this.setRate(rate);
    this.direction = 1;
    this.playing = true;
    this.previous = null;
    this.canAdvance = () => true;
  }
  tick(now, active = true) {
    const elapsed = this.previous === null ? 0 : Math.max(0, now - this.previous);
    this.previous = active ? now : null;
    if (active && this.playing && elapsed > 0 && elapsed <= 1000) {
      const raw = this.time + simulationElapsed(elapsed, this.rate, this.direction);
      const bounds = this.eventWindow;
      const candidate = bounds ? Math.min(bounds.end, Math.max(bounds.start, raw)) : raw;
      if (this.canAdvance(candidate)) {
        this.time = candidate;
        if (bounds && (candidate === bounds.start || candidate === bounds.end)) this.playing = false;
        this.onTimeChange?.(this.time);
      } else this.previous = null;
    }
    return this.time;
  }
  setRate(rate) {
    if (this.eventWindow ? rate !== 1 : !simulationRates.includes(rate))
      throw new RangeError('Unsupported surface rate');
    this.rate = rate;
  }
  setDirection(direction) {
    if(direction!==1 && direction!==-1)throw new RangeError('Unsupported time direction');
    this.direction=direction;
    this.suspend();
  }
  setTime(time) {
    if (!Number.isFinite(time)) throw new RangeError('Invalid surface date');
    if (this.eventWindow && (time < this.eventWindow.start || time > this.eventWindow.end)) return false;
    if (!this.canAdvance(time)) return false;
    this.time = time; this.previous = null; this.onTimeChange?.(this.time); return true;
  }
  reset() { return this.setTime(this.epoch); }
  suspend() { this.previous = null; }
}
