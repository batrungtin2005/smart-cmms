import { reliability } from "./reliability";
describe("Reliability metrics", () => {
  it("uses totals instead of averaging per-machine ratios", () => {
    expect(reliability(4, 10, 600)).toEqual({
      mttrHours: 2.5,
      mtbfHours: 150,
      availabilityPercentage: 98.36,
      quality: "CALCULATED",
    });
  });
  it("does not invent intervals for assets without failures", () => {
    expect(reliability(0, 0, 500)).toMatchObject({
      mttrHours: null,
      mtbfHours: null,
      availabilityPercentage: null,
      quality: "NO_FAILURES",
    });
  });
  it("keeps repair metrics when period meter coverage is missing", () => {
    expect(reliability(2, 8, null)).toMatchObject({
      mttrHours: 4,
      mtbfHours: null,
      quality: "MISSING_METER_BOUNDARIES",
    });
    expect(reliability(2, 8, -10).mtbfHours).toBeNull();
  });
});
