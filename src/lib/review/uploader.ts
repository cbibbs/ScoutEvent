/** Who uploaded a photo, as a card shows it (Feature 013 §16c). */
export type UploaderLabel = { text: string; guest: boolean };

/** The trimmed name, or { text: "Guest", guest: true } when it is null, empty or blank. */
export function uploaderLabel(name: string | null): UploaderLabel {
  const text = name?.trim() ?? "";
  return text === "" ? { text: "Guest", guest: true } : { text, guest: false };
}
