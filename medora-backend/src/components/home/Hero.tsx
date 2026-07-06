"use client";

import Link from "next/link";
import { motion } from "framer-motion";

export default function Hero() {
  return (
    <section className="relative overflow-hidden bg-[#F5F5F3] pt-32 pb-24 lg:pt-40 lg:pb-32">

      {/* Background glow */}

      <div className="absolute left-1/2 top-40 h-[700px] w-[700px] -translate-x-1/2 rounded-full bg-neutral-300/20 blur-[170px]" />

      <div className="relative mx-auto grid max-w-7xl items-center gap-20 px-6 lg:grid-cols-2">

        {/* LEFT */}

        <motion.div
          initial={{ opacity: 0, y: 35 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: .8 }}
        >

          <p className="text-xs uppercase tracking-[0.45em] text-neutral-500">
            MEDORA
          </p>

          <h1 className="mt-6 text-5xl font-semibold leading-[0.95] tracking-tight md:text-7xl">
            Helping people
            <br />
            take the right
            <br />
            medication,
            <br />
            every day.
          </h1>

          <p className="mt-8 max-w-xl text-xl leading-9 text-neutral-600">
            A calmer, simpler medication companion built for
            older adults, caregivers and families.
          </p>

          <div className="mt-12 flex flex-col gap-4 sm:flex-row">

            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-full bg-neutral-900 px-8 py-4 text-lg font-medium text-white transition-all duration-300 hover:-translate-y-1 hover:bg-black hover:shadow-xl"
            >
              Open Medora
            </Link>

            <button
              onClick={() =>
                document
                  .getElementById("problem")
                  ?.scrollIntoView({
                    behavior: "smooth",
                  })
              }
              className="inline-flex items-center justify-center rounded-full border border-neutral-300 bg-white px-8 py-4 text-lg font-medium text-neutral-900 transition-all duration-300 hover:bg-neutral-100"
            >
              Learn More
            </button>

          </div>

        </motion.div>

        {/* PHONE */}

        <motion.div
          initial={{
            opacity: 0,
            scale: .9,
          }}
          animate={{
            opacity: 1,
            scale: 1,
          }}
          transition={{
            delay: .25,
            duration: .8,
          }}
          className="flex justify-center"
        >

          <div className="relative">

            <div className="absolute inset-0 rounded-[60px] bg-black/5 blur-3xl" />

            <div className="relative w-[330px] overflow-hidden rounded-[56px] border border-neutral-200 bg-white p-4 shadow-[0_40px_100px_rgba(0,0,0,0.12)]">

              <div className="mx-auto mb-6 h-7 w-32 rounded-full bg-black" />

              <div className="rounded-[40px] bg-[#F5F5F3] p-6">

                <p className="text-sm text-neutral-500">
                  TODAY
                </p>

                <h2 className="mt-2 text-3xl font-semibold">
                  Medication Schedule
                </h2>

                <div className="mt-8 rounded-3xl bg-white p-5 shadow-sm">

                  <p className="text-sm text-neutral-500">
                    Next Medication
                  </p>

                  <h3 className="mt-2 text-2xl font-semibold">
                    Metformin
                  </h3>

                  <p className="mt-2 text-neutral-500">
                    8:00 AM • 500 mg
                  </p>

                </div>

                <Link
                  href="/login"
                  className="mt-8 flex w-full items-center justify-center rounded-2xl bg-neutral-900 py-4 text-lg font-medium text-white transition-all duration-300 hover:bg-black"
                >
                  View Today's Medications
                </Link>

              </div>

            </div>

          </div>

        </motion.div>

      </div>

    </section>
  );
}