"use client";

import Link from "next/link";

export default function Footer() {
  return (
    <footer className="border-t border-neutral-200 bg-white">
      <div className="mx-auto max-w-7xl px-6 py-20">

        <div className="grid gap-16 lg:grid-cols-2">

          {/* Left */}

          <div>

            <h2 className="text-3xl font-bold tracking-tight">
              Medora
            </h2>

            <p className="mt-6 max-w-md leading-8 text-neutral-600">
              Helping individuals, caregivers and families
              simplify medication management through thoughtful
              design, intelligent reminders and clear schedules.
            </p>

          </div>

          {/* Right */}

          <div className="grid grid-cols-2 gap-10">

            <div>

              <h3 className="font-semibold">
                Product
              </h3>

              <div className="mt-6 flex flex-col gap-4">

                <a
                  href="#problem"
                  className="text-neutral-600 hover:text-black transition"
                >
                  Problem
                </a>

                <a
                  href="#solution"
                  className="text-neutral-600 hover:text-black transition"
                >
                  Solution
                </a>

                <a
                  href="#app"
                  className="text-neutral-600 hover:text-black transition"
                >
                  App
                </a>

                <a
                  href="#mission"
                  className="text-neutral-600 hover:text-black transition"
                >
                  Mission
                </a>

              </div>

            </div>

            <div>

              <h3 className="font-semibold">
                Launch
              </h3>

              <div className="mt-6 flex flex-col gap-4">

                <Link
                  href="/login"
                  className="text-neutral-600 hover:text-black transition"
                >
                  Open Medora
                </Link>

                <button
                  onClick={() =>
                    window.scrollTo({
                      top: 0,
                      behavior: "smooth",
                    })
                  }
                  className="text-left text-neutral-600 transition hover:text-black"
                >
                  Back to Top
                </button>

              </div>

            </div>

          </div>

        </div>

        <div className="mt-20 flex flex-col gap-4 border-t border-neutral-200 pt-8 text-sm text-neutral-500 md:flex-row md:items-center md:justify-between">

          <p>
            © {new Date().getFullYear()} Medora.
            All rights reserved.
          </p>

          <p>
            Built to simplify medication management.
          </p>

        </div>

      </div>
    </footer>
  );
}