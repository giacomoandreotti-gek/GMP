import { describe, expect, it } from "vitest";
import { STARTUP_BEFORE_TAKEOFF_MIN, TAXI_BEFORE_TAKEOFF_MIN, fmtClock } from "./timing";
describe("startup e taxi", () => {
  it("decollo 15:15Z → startup 14:45Z, taxi 15:05Z", () => {
    const t = 15 * 60 + 15;
    expect(fmtClock(t - STARTUP_BEFORE_TAKEOFF_MIN)).toBe("14:45Z");
    expect(fmtClock(t - TAXI_BEFORE_TAKEOFF_MIN)).toBe("15:05Z");
  });
  it("attraversa la mezzanotte", () => { expect(fmtClock(10 - STARTUP_BEFORE_TAKEOFF_MIN)).toBe("23:40Z"); });
});
