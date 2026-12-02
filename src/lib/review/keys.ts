// The review screen's keyboard shortcuts (Feature 010 T5.2a item 6). Pure, so
// the rule is a unit test. Auto-repeat and Ctrl/Alt/Meta combinations do
// nothing: holding A must not decide a run of photos, and Ctrl+A or Cmd+R
// belong to the browser.

export type ReviewKeyAction = "approve" | "reject" | "skip";

export type KeyLike = {
  key: string;
  repeat: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
};

export function reviewKeyAction(e: KeyLike): ReviewKeyAction | null {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return null;
  if (e.key === "r" || e.key === "R") return "reject";
  if (e.key === "a" || e.key === "A") return "approve";
  if (e.key === "ArrowRight") return "skip";
  return null;
}
