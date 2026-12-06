import { describe, expect, it } from "vitest";
import type { Photo } from "@/lib/supabase/types";
import {
  matchesSlideshow,
  reconcileSection,
  type SectionState,
} from "./sections";

// Feature 004 design §3, as amended by Feature 011 T4.5: a photo that joins a
// section is inserted when its (created_at, id) lies within the held cards;
// otherwise the section's cards are left alone.

const at = (min: number) =>
  `2026-12-05T10:${String(min).padStart(2, "0")}:00+00:00`;
const photo = (id: string, min: number, over: Partial<Photo> = {}): Photo =>
  ({
    id,
    event_id: "e1",
    status: "approved",
    in_slideshow: true,
    created_at: at(min),
    ...over,
  }) as Photo;

const section = (items: Photo[], count = items.length): SectionState => ({
  items,
  count,
});
const ids = (s: SectionState) => s.items.map((p) => p.id);

describe("reconcileSection: a photo that joins within the held range", () => {
  it("is inserted in place, in ascending order, and counted", () => {
    const prev = section([photo("a", 1), photo("c", 3), photo("e", 5)], 5);
    const next = reconcileSection(prev, [photo("d", 4)], matchesSlideshow);
    expect(ids(next)).toEqual(["a", "c", "d", "e"]);
    expect(next.count).toBe(6);
  });

  it("is inserted in place in a descending section (the Library's newest first)", () => {
    const prev = section([photo("e", 5), photo("c", 3), photo("a", 1)]);
    const next = reconcileSection(prev, [photo("d", 4)], matchesSlideshow, "desc");
    expect(ids(next)).toEqual(["e", "d", "c", "a"]);
  });

  it("breaks a tie on created_at by id", () => {
    const prev = section([photo("a", 1), photo("c", 3), photo("g", 3), photo("z", 5)]);
    const next = reconcileSection(prev, [photo("e", 3)], matchesSlideshow);
    expect(ids(next)).toEqual(["a", "c", "e", "g", "z"]);
  });

  it("reads timestamps as instants, not text", () => {
    const prev = section([
      photo("a", 1, { created_at: "2026-12-05 10:01:00+00" }),
      photo("z", 5, { created_at: "2026-12-05 10:05:00+00" }),
    ]);
    const next = reconcileSection(
      prev,
      [photo("m", 3, { created_at: "2026-12-05T10:03:00.000000+00:00" })],
      matchesSlideshow,
    );
    expect(ids(next)).toEqual(["a", "m", "z"]);
  });

  it("applied twice (own write, then its echo) gives the same section as once", () => {
    const prev = section([photo("a", 1), photo("e", 5)], 3);
    const once = reconcileSection(prev, [photo("d", 4)], matchesSlideshow);
    const twice = reconcileSection(once, [photo("d", 4)], matchesSlideshow);
    expect(twice).toEqual(once);
    expect(twice.count).toBe(4);
  });

  it("takes several rows in one call, each in its place", () => {
    const prev = section([photo("a", 1), photo("e", 5)]);
    const next = reconcileSection(
      prev,
      [photo("d", 4), photo("b", 2)],
      matchesSlideshow,
    );
    expect(ids(next)).toEqual(["a", "b", "d", "e"]);
  });

  it("sits at the edge when its key equals the first or last held card's range end", () => {
    // Not equal to a held card (that is a replace); just inside the ends.
    const prev = section([photo("b", 1), photo("y", 5)]);
    const next = reconcileSection(
      prev,
      [photo("c", 1), photo("x", 5)],
      matchesSlideshow,
    );
    expect(ids(next)).toEqual(["b", "c", "x", "y"]);
  });
});

describe("reconcileSection: a photo that joins after the last held card", () => {
  it("leaves the cards and the count alone (the count comes from the server)", () => {
    const prev = section([photo("c", 3), photo("e", 5)], 9);
    expect(reconcileSection(prev, [photo("z", 8)], matchesSlideshow)).toEqual(prev);
    expect(reconcileSection(prev, [photo("a", 1)], matchesSlideshow, "desc")).toEqual(prev);
  });

  it("an empty section holds no range: nothing is inserted", () => {
    const prev = section([], 4);
    expect(reconcileSection(prev, [photo("a", 1)], matchesSlideshow)).toEqual(prev);
  });
});

// Feature 011 T4.7 item 1: held cards are always the start of the set, so a row
// that sorts before the first held card could never be reached by "Load more".
describe("reconcileSection: a photo that sorts before the first held card", () => {
  it("is inserted first in an ascending section, and counted", () => {
    const prev = section([photo("c", 3), photo("e", 5)], 9);
    const next = reconcileSection(prev, [photo("a", 1)], matchesSlideshow);
    expect(ids(next)).toEqual(["a", "c", "e"]);
    expect(next.count).toBe(10);
  });

  it("applied twice gives the same as once", () => {
    const prev = section([photo("c", 3), photo("e", 5)], 9);
    const once = reconcileSection(prev, [photo("a", 1)], matchesSlideshow);
    expect(reconcileSection(once, [photo("a", 1)], matchesSlideshow)).toEqual(once);
  });

  it("is not inserted in a newest-first section: it is a fresh arrival, listed by id and not counted", () => {
    const prev = section([photo("e", 5), photo("c", 3)], 9);
    const next = reconcileSection(prev, [photo("z", 8)], matchesSlideshow, "desc");
    expect(ids(next)).toEqual(["e", "c"]);
    expect(next.count).toBe(9);
    expect(next.fresh).toEqual(["z"]);
  });

  it("a fresh arrival applied twice is listed once, and leaves the list when it stops matching", () => {
    const prev = section([photo("e", 5), photo("c", 3)], 9);
    const once = reconcileSection(prev, [photo("z", 8)], matchesSlideshow, "desc");
    const twice = reconcileSection(once, [photo("z", 8)], matchesSlideshow, "desc");
    expect(twice.fresh).toEqual(["z"]);
    const gone = reconcileSection(twice, [photo("z", 8, { in_slideshow: false })], matchesSlideshow, "desc");
    expect(gone.fresh ?? []).toEqual([]);
  });

  it("a newest-first section still inserts a row inside its range", () => {
    const prev = section([photo("e", 5), photo("a", 1)]);
    const next = reconcileSection(prev, [photo("c", 3)], matchesSlideshow, "desc");
    expect(ids(next)).toEqual(["e", "c", "a"]);
    expect(next.fresh ?? []).toEqual([]);
  });
});

describe("reconcileSection: what it already did", () => {
  it("replaces a held row that still matches, in place", () => {
    const prev = section([photo("a", 1), photo("c", 3)]);
    const row = photo("c", 3, { uploader_name: "New" });
    const next = reconcileSection(prev, [row], matchesSlideshow);
    expect(next.items[1]).toBe(row);
    expect(next.count).toBe(2);
  });

  it("removes a held row that no longer matches, and counts it", () => {
    const prev = section([photo("a", 1), photo("c", 3)]);
    const next = reconcileSection(prev, [photo("c", 3, { in_slideshow: false })], matchesSlideshow);
    expect(ids(next)).toEqual(["a"]);
    expect(next.count).toBe(1);
  });

  it("ignores a row that does not match and is not held, even within the range", () => {
    const prev = section([photo("a", 1), photo("e", 5)]);
    const next = reconcileSection(prev, [photo("d", 4, { in_slideshow: false })], matchesSlideshow);
    expect(next).toEqual(prev);
  });

  it("remove, then add back: the photo is where it was", () => {
    const start = section([photo("a", 1), photo("c", 3), photo("e", 5)]);
    const removed = reconcileSection(start, [photo("c", 3, { in_slideshow: false })], matchesSlideshow);
    const back = reconcileSection(removed, [photo("c", 3)], matchesSlideshow);
    expect(back).toEqual(start);
  });
});
