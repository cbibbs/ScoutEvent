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
  photo_quality: PhotoQuality;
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
  // Written only by attach_photo_original() (security definer). Not in the
  // photos column-level UPDATE grant (Feature 009 design §4), so a client
  // write is refused; Insert/Update below omit them for the same reason.
  original_path: string | null;
  original_bytes: number | null;
  display_bytes: number | null;
  created_at: string;
};

type PhotoServerOnly = "original_path" | "original_bytes" | "display_bytes";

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
        Update: Partial<Omit<Photo, PhotoServerOnly>>;
        Relationships: [];
      };
      event_approver_links: {
        Row: EventApproverLink;
        Insert: Partial<EventApproverLink> & Pick<EventApproverLink, "event_id" | "token">;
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
      attach_photo_original: {
        Args: { p_photo_id: string; p_storage_path: string; p_bytes: number };
        Returns: undefined;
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
