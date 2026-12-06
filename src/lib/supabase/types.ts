export type PhotoStatus = "pending" | "approved" | "rejected";
export type PhotoQuality = "fast" | "sharp" | "archive";

// `type` (not `interface`) so these are structurally compatible with
// @supabase/supabase-js's `Record<string, unknown>`-based GenericTable
// constraint below — an interface fails that check even when its shape
// matches, since TS won't treat a declaration-mergeable interface as
// having an implicit index signature.
export type Event = {
  id: string;
  organizer_id: string;
  name: string;
  slug: string;
  description: string | null;
  event_date: string | null;
  upload_starts_at: string | null;
  upload_ends_at: string | null;
  moderation_enabled: boolean;
  slideshow_interval_seconds: number;
  photo_limit: number;
  uploads_paused: boolean;
  // Optional on purpose: the column is absent until the originals migration
  // applies, whatever the database later says. A reader must decide what
  // missing means, and the answer is "fast" (tasks T1.3, T3.3).
  photo_quality?: PhotoQuality;
  created_at: string;
};

export type Photo = {
  id: string;
  event_id: string;
  storage_path: string;
  uploader_name: string | null;
  status: PhotoStatus;
  in_slideshow: boolean;
  width: number | null;
  height: number | null;
  // Server-only: no writer yet (tasks T3P.9). Not in the photos column-level
  // UPDATE grant (Feature 009 design §4), so a client write is refused;
  // Insert/Update below omit it for the same reason. An original's name is
  // in photo_originals, not here (design §3b). Optional: the column is
  // absent until 20261201000000 is applied (T3P.22).
  display_bytes?: number | null;
  created_at: string;
};

type PhotoServerOnly = "display_bytes";

// An original's reserved object name in the private `originals` bucket,
// {event_id}/{uuid}, bucket-relative (design §3b). Only
// submit_photo_with_original() writes it; only the event's owner can read it.
export type PhotoOriginal = {
  photo_id: string;
  original_path: string;
  reserved_at: string;
};

export type EventApproverLink = {
  event_id: string;
  token: string;
  place_limit: number;
  created_at: string;
};

export type EventApprover = {
  event_id: string;
  approver_id: string;
  claimed_at: string;
};

// Minimal hand-written Database type (kept in sync with
// supabase/migrations by hand for this project's size — see
// specs/001-photo-collection-slideshow/design.md §2). Shaped to match
// @supabase/supabase-js's GenericSchema/GenericTable so `.from()`/`.rpc()`
// calls get real row types instead of silently falling back to `never`.
export type Database = {
  public: {
    Tables: {
      events: {
        Row: Event;
        Insert: Partial<Event> &
          Pick<Event, "name" | "slug" | "organizer_id">;
        Update: Partial<Event>;
        Relationships: [];
      };
      photos: {
        Row: Photo;
        Insert: Partial<Omit<Photo, PhotoServerOnly>> &
          Pick<Photo, "event_id" | "storage_path" | "status">;
        // What the database accepts from a client: the column grant is
        // (status, in_slideshow) only (Feature 009 design §4). A write it
        // refuses must not compile; to widen this, widen the grant first.
        Update: Partial<Pick<Photo, "status" | "in_slideshow">>;
        Relationships: [];
      };
      // Rows are made by rotate_approver_link(); there is no client insert
      // path and no insert grant.
      event_approver_links: {
        Row: EventApproverLink;
        Insert: never;
        Update: Partial<EventApproverLink>;
        Relationships: [];
      };
      // No client writes: every insert/delete goes through the functions
      // below (Feature 009 design §2b), so no Insert/Update shape is offered.
      event_approvers: {
        Row: EventApprover;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      // Same: written only by submit_photo_with_original(). A client insert
      // or update must not compile.
      photo_originals: {
        Row: PhotoOriginal;
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      submit_photo: {
        Args: {
          p_event_id: string;
          p_storage_path: string;
          p_uploader_name?: string | null;
          p_width?: number | null;
          p_height?: number | null;
        };
        Returns: Photo;
      };
      // submit_photo's arguments. Returns the reserved name of the original,
      // or null: no original for this photo.
      submit_photo_with_original: {
        Args: {
          p_event_id: string;
          p_storage_path: string;
          p_uploader_name?: string | null;
          p_width?: number | null;
          p_height?: number | null;
        };
        Returns: string | null;
      };
      // The subset of p_names present in the bucket ('photos' or
      // 'originals'). 42501: not the owner of every named event, or the
      // function cannot see storage. PGRST202 until 20261202000000 applies
      // (design §3c, Decision 3).
      owner_objects_present: {
        Args: { p_bucket: string; p_names: string[] };
        Returns: string[];
      };
      // Up to 1,000 originals in the event's folder that no reservation
      // points at, sorted (design §3c, Decision 2). Owner only.
      orphan_originals: {
        Args: { p_event_id: string };
        Returns: string[];
      };
      event_photo_count: {
        Args: { p_event_id: string };
        Returns: number;
      };
      rotate_approver_link: {
        Args: { p_event_id: string };
        Returns: string;
      };
      approver_link_preview: {
        Args: { p_token: string };
        Returns: { event_name: string; places_remaining: number }[];
      };
      claim_approver_place: {
        Args: { p_token: string };
        Returns: { event_id: string; event_slug: string }[];
      };
    };
  };
};
