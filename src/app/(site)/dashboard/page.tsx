import { createClient } from "@/lib/supabase/server";
import { DashboardView } from "@/components/DashboardView";
import { isApproverSession, sharedEvents } from "@/lib/approver/access";
import type { Event } from "@/lib/supabase/types";

export default async function DashboardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // One list, chosen by session type, never both merged (Feature 009 design
  // §5a): the two states cannot coexist, and merging would hide it the day a
  // guard weakened. A failed shared query is an empty shared list and cannot
  // reach the owned one, which is today's query, unchanged.
  const approver = isApproverSession(user);
  let events: Event[];
  if (approver) {
    events = await sharedEvents(supabase);
  } else {
    const { data } = await supabase
      .from("events")
      .select("*")
      .eq("organizer_id", user!.id)
      .order("created_at", { ascending: false })
      .returns<Event[]>();
    events = data ?? [];
  }

  return <DashboardView events={events} approver={approver} />;
}
