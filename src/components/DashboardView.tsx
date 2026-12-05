import Link from "next/link";
import type { Event } from "@/lib/supabase/types";

// The dashboard's list (Feature 009 design §5). One list, chosen by session
// type: an account session's own events, or an approver session's shared
// ones. An approver cannot create events (the database refuses it), so the
// button is not offered.
export function DashboardView({ events, approver }: { events: Event[]; approver: boolean }) {
  return (
    <div className="mx-auto max-w-4xl px-6 py-12">
      <div className="mb-8 flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl">{approver ? "Events shared with you" : "Your events"}</h1>
        {!approver && (
          <Link href="/dashboard/new" className="btn btn-primary btn-sm">
            New event
          </Link>
        )}
      </div>

      {events.length === 0 ? (
        <div className="card p-8 text-center">
          <p className="text-ink-soft">
            {approver
              ? "You don't hold a place on any event yet. Open the reviewer link you were given."
              : "No events yet. Create your first one to get a guest upload link and a slideshow."}
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {events.map((event) => (
            <li key={event.id}>
              <Link
                href={`/dashboard/${event.slug}`}
                className="card flex items-center justify-between px-5 py-4 hover:border-ink-faint"
              >
                <div>
                  <p className="font-semibold">{event.name}</p>
                  <p className="text-sm text-ink-soft">{event.event_date ?? "No date set"}</p>
                </div>
                <span className="text-sm font-semibold text-primary">{approver ? "Review →" : "Manage →"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
