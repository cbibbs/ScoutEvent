import { requireFixtureMode } from "@/lib/fixtures";

export const dynamic = "force-dynamic";

export default function SmokeFixturePage() {
  requireFixtureMode();
  return (
    <main className="p-6">
      <p>Fixture build is running.</p>
      <p data-testid="supabase-url">{process.env.NEXT_PUBLIC_SUPABASE_URL}</p>
    </main>
  );
}
