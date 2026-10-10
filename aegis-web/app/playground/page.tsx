import type { Metadata } from "next";
import Playground from "@/components/playground/Playground";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Playground · Operation Aegis" };
export const dynamic = "force-dynamic";

export default async function PlaygroundPage() {
  const session = await getSession();
  return (
    <main>
      <div className="flex h-[calc(100vh-3.5rem)] items-center justify-center p-6 text-center text-sm text-mute md:hidden">
        The circuit playground needs a larger screen. Please open it on a laptop or desktop.
      </div>
      <div className="hidden md:block">
        <Playground loggedIn={!!session} />
      </div>
    </main>
  );
}
