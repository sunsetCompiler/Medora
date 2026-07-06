"use client";

import { motion } from "framer-motion";

export default function Problem() {
  return (
    <section
      id="problem"
      className="relative flex min-h-screen items-center overflow-hidden bg-white"
    >
      {/* Background Glow */}

      <div className="absolute left-1/2 top-1/2 h-[700px] w-[700px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-neutral-200/40 blur-[180px]" />

      <div className="relative mx-auto grid w-full max-w-7xl gap-20 px-6 lg:grid-cols-2">

        {/* LEFT */}

        <motion.div
          initial={{ opacity: 0, x: -40 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ duration: .8 }}
        >
          <p className="text-xs uppercase tracking-[0.45em] text-neutral-500">
            THE PROBLEM
          </p>

          <h2 className="mt-6 text-4xl font-bold leading-tight lg:text-6xl">

            Managing medications
            shouldn't feel like
            solving a puzzle.

          </h2>

          <p className="mt-8 text-lg leading-9 text-neutral-600">

            Millions of older adults live with
            polypharmacy — taking multiple medications
            every day.

            <br /><br />

            Different timings.

            Different dosages.

            Different instructions.

            Multiple doctors.

            It becomes incredibly easy to miss,
            duplicate or delay a medication.

          </p>
        </motion.div>

        {/* RIGHT */}

        <motion.div
          initial={{ opacity: 0, x: 40 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true }}
          transition={{ duration: .8 }}
          className="space-y-6"
        >

          <div className="rounded-3xl border border-neutral-200 bg-[#F8F8F8] p-8">

            <p className="text-6xl font-bold">
              5+
            </p>

            <p className="mt-4 text-lg text-neutral-600">

              medications taken
              every day.

            </p>

          </div>

          <div className="rounded-3xl border border-neutral-200 bg-[#F8F8F8] p-8">

            <p className="text-6xl font-bold">
              3
            </p>

            <p className="mt-4 text-lg text-neutral-600">

              different reminder apps.

            </p>

          </div>

          <div className="rounded-3xl border border-neutral-200 bg-[#F8F8F8] p-8">

            <p className="text-6xl font-bold">
              1
            </p>

            <p className="mt-4 text-lg text-neutral-600">

              missed medication
              can have serious consequences.

            </p>

          </div>

        </motion.div>

      </div>
    </section>
  );
}