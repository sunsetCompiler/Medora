"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import {
  saveUser,
  getUser,
} from "@/services/storage";

export default function LoginPage() {
  const router = useRouter();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    const existing = getUser();

    if (existing) {
      router.replace("/dashboard");
    }
  }, [router]);

  function continueApp() {
    if (!name.trim() || !email.trim()) {
      alert("Please enter your name and email.");
      return;
    }

    saveUser({
      name,
      email,
    });

    router.push("/dashboard");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F5F5F3] px-6">

      <div className="w-full max-w-md">

        <Link
          href="/"
          className="mb-8 inline-flex items-center gap-2 text-neutral-500 hover:text-black"
        >
          <ArrowLeft size={18} />
          Back
        </Link>

        <div className="rounded-[36px] bg-white p-10 shadow-xl">

          <p className="text-sm uppercase tracking-[0.35em] text-neutral-500">
            MEDORA
          </p>

          <h1 className="mt-4 text-4xl font-semibold">
            Welcome
          </h1>

          <p className="mt-3 text-neutral-600">
            Enter your details to continue.
          </p>

          <div className="mt-10">

            <label className="text-sm font-medium">
              Full Name
            </label>

            <input
              value={name}
              onChange={(e) =>
                setName(e.target.value)
              }
              className="mt-2 w-full rounded-2xl border border-neutral-300 bg-neutral-50 px-5 py-4 outline-none focus:border-black"
            />

          </div>

          <div className="mt-6">

            <label className="text-sm font-medium">
              Email
            </label>

            <input
              type="email"
              value={email}
              onChange={(e) =>
                setEmail(e.target.value)
              }
              className="mt-2 w-full rounded-2xl border border-neutral-300 bg-neutral-50 px-5 py-4 outline-none focus:border-black"
            />

          </div>

          <button
            onClick={continueApp}
            className="mt-8 w-full rounded-full bg-neutral-900 py-4 text-lg font-medium text-white transition hover:scale-[1.02]"
          >
            Continue
          </button>

        </div>

      </div>

    </main>
  );
}