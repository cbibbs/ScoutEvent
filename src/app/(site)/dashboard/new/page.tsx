import { redirect } from "next/navigation";
import { NewEventForm } from "@/components/NewEventForm";
import { newEventRedirect } from "@/lib/approver/access";
import { createClient } from "@/lib/supabase/server";

export default async function NewEventPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // An approver session cannot create events (the database refuses it), so
  // it goes to its dashboard instead of meeting the raw RLS message
  // (Feature 009 T3.6 item 4).
  const to = newEventRedirect(user);
  if (to) redirect(to);
  return <NewEventForm />;
}
