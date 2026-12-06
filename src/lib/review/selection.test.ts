import { describe, expect, it } from "vitest";
import { offerAllMatching, selectShown } from "./selection";

describe("selectShown (§3, P4)", () => {
  it("selects the held ids whose image is shown, and counts the rest", () => {
    const shown = new Set(["a", "c"]);
    const r = selectShown(["a", "b", "c", "d"], (id) => shown.has(id));
    expect([...r.ids].sort()).toEqual(["a", "c"]);
    expect(r.notShown).toBe(2);
  });
  it("selects everything when everything is shown", () => {
    const r = selectShown(["a", "b"], () => true);
    expect(r.ids.size).toBe(2);
    expect(r.notShown).toBe(0);
  });
  it("selects nothing, and says so, when nothing is shown", () => {
    const r = selectShown(["a", "b", "c"], () => false);
    expect(r.ids.size).toBe(0);
    expect(r.notShown).toBe(3);
  });
  it("handles an empty grid", () => {
    expect(selectShown([], () => true)).toEqual({ ids: new Set(), notShown: 0 });
  });
});

describe("offerAllMatching (US-63, P2)", () => {
  const base = { owner: true, selected: 48, shown: 48, count: 212 };
  it("is offered to the owner once every shown photo is selected and more match", () => {
    expect(offerAllMatching(base)).toBe(true);
  });
  it("is never offered to anyone but the owner", () => {
    expect(offerAllMatching({ ...base, owner: false })).toBe(false);
  });
  it("is not offered while some shown photo is unselected", () => {
    expect(offerAllMatching({ ...base, selected: 47 })).toBe(false);
  });
  it("is not offered when nothing more matches", () => {
    expect(offerAllMatching({ ...base, count: 48 })).toBe(false);
    expect(offerAllMatching({ ...base, count: 30 })).toBe(false);
  });
  it("is not offered with nothing shown or selected", () => {
    expect(offerAllMatching({ owner: true, selected: 0, shown: 0, count: 10 })).toBe(false);
  });
});
