import Link from "next/link";
import { auth } from "@/auth";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";

/** Page d'accueil publique. */
export default async function HomePage() {
  const session = await auth();

  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex items-center justify-between px-6 py-4">
        <span className="text-lg font-semibold tracking-tight">Discutons</span>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {session ? (
            <Button asChild>
              <Link href="/chat">Ouvrir le chat</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost">
                <Link href="/login">Connexion</Link>
              </Button>
              <Button asChild>
                <Link href="/register">Créer un compte</Link>
              </Button>
            </>
          )}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 pb-24">
        <p className="mb-3 text-sm font-medium uppercase tracking-[0.2em] text-teal-700 dark:text-teal-400">
          Temps réel
        </p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          Discutez en direct, dans des salons ou en privé.
        </h1>
        <p className="mt-4 max-w-xl text-lg text-zinc-600 dark:text-zinc-400">
          Discutons combine salons publics et privés, messages directs, présence,
          indicateur de frappe et notifications navigateur.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <Link href={session ? "/chat" : "/register"}>Commencer</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/login">J&apos;ai déjà un compte</Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
