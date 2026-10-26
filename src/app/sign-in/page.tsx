import { redirect } from "next/navigation";
import { isAuthConfigured } from "@/lib/config";
import { safeNext } from "@/lib/validate";
import { getSessionUser } from "@/lib/server/auth";
import { Notice } from "../notice";
import { GoogleButton } from "./google-button";

export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const configured = isAuthConfigured();
  if (configured && (await getSessionUser().catch(() => null))) redirect(next);
  return (
    <>
      <header className="hdr">
        <h1>Family To-Do</h1>
        <p className="sub">Shared lists for the two of you</p>
      </header>
      {configured ? (
        <section className="grp stack">
          <p>Sign in with the Google account you&apos;ll use for the family.</p>
          <GoogleButton next={next} />
        </section>
      ) : (
        <Notice title="Sign-in not configured yet">Google sign-in will turn on once the app&apos;s keys are added.</Notice>
      )}
    </>
  );
}
