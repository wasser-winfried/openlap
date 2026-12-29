export interface Telemetry {
  average?: number;
  pitSince?: number;
  pitTimes?: number[];
  fuelPerLap?: number;
  range?: number;
  stops?: number;
}

export class CarTelemetry {
  private pitSince: number;
  private pitTimes: number[] = [];
  private crossings = 0;
  private baseline: number;
  private consumed = 0;
  private samples = 0;
  private previousFuel: number;
  private remainingAtLine: number;

  update(times: number[][], pit: boolean, fuel: number, target: number, remaining: number, now: number): Telemetry {
    if (pit && this.pitSince == null) {
      this.pitSince = now;
    } else if (!pit && this.pitSince != null) {
      this.pitTimes = [...this.pitTimes, Math.max(0, now - this.pitSince)];
      this.pitSince = undefined;
    }

    // Only measure complete laps without a pit visit or an increase in fuel.
    if (pit || fuel > this.previousFuel) {
      this.baseline = undefined;
    }
    this.previousFuel = fuel;
    if (times.length > this.crossings) {
      if (this.baseline != null && this.crossings + 1 == times.length && fuel <= this.baseline) {
        this.consumed += this.baseline - fuel;
        this.samples++;
      }
      this.crossings = times.length;
      this.remainingAtLine = remaining;
      this.baseline = pit ? undefined : fuel;
    }

    const laps = times.length - 1;
    const average = laps > 0 ? (times[laps][0] - times[0][0]) / laps : undefined;
    const data: Telemetry = {average, pitTimes: this.pitTimes, pitSince: this.pitSince};
    if (this.consumed && fuel != null) {
      data.fuelPerLap = this.consumed / this.samples;
      data.range = fuel / data.fuelPerLap;
      const timed = this.remainingAtLine == null ? Infinity : Math.ceil(this.remainingAtLine / average);
      const left = Math.min(target ? target - laps : Infinity, timed);
      if (Number.isFinite(left)) {
        // Compare at the line so fuel used on the current lap isn't charged twice.
        const available = this.baseline ?? fuel;
        data.stops = Math.max(0, Math.ceil((left * this.consumed - available * this.samples) / (15 * this.samples)));
      }
    }
    return data;
  }
}
