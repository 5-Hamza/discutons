"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type Mode = "login" | "register";

/** Formulaire de connexion ou d'inscription e-mail / mot de passe. */
export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, setPending] = useState(false);

  async function onSubmit(formData: FormData) {
    setPending(true);
    const email = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");
    const name = String(formData.get("name") ?? "");

    try {
      if (mode === "register") {
        const res = await fetch("/api/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password }),
        });
        const data = (await res.json()) as { error?: string };
        if (!res.ok) {
          toast.error(data.error ?? "Inscription impossible");
          return;
        }
      }

      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        toast.error("Identifiants incorrects");
        return;
      }

      router.push(searchParams.get("callbackUrl") || "/chat");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>{mode === "login" ? "Connexion" : "Créer un compte"}</CardTitle>
        <CardDescription>
          {mode === "login"
            ? "Accédez à vos salons et messages privés."
            : "Inscription par e-mail, sans réseau social."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={onSubmit} className="space-y-4">
          {mode === "register" ? (
            <div className="space-y-2">
              <Label htmlFor="name">Nom affiché</Label>
              <Input id="name" name="name" required minLength={2} maxLength={40} />
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" name="email" type="email" required autoComplete="email" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Mot de passe</Label>
            <Input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
            />
          </div>
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Patientez…" : mode === "login" ? "Se connecter" : "S'inscrire"}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-zinc-500">
          {mode === "login" ? (
            <>
              Pas encore de compte ?{" "}
              <Link className="text-teal-700 underline dark:text-teal-400" href="/register">
                S&apos;inscrire
              </Link>
            </>
          ) : (
            <>
              Déjà inscrit ?{" "}
              <Link className="text-teal-700 underline dark:text-teal-400" href="/login">
                Se connecter
              </Link>
            </>
          )}
        </p>
      </CardContent>
    </Card>
  );
}
