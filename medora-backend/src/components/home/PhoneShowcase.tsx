"use client";

import { motion } from "framer-motion";

const stats = [
  {
    number: "5+",
    title: "Medications",
    description:
      "Many older adults take five or more medications every day.",
  },
  {
    number: "2x",
    title: "Complexity",
    description:
      "Each additional medication makes schedules harder to manage.",
  },
  {
    number: "24/7",
    title: "Support",
    description:
      "Medication management shouldn't stop when you leave the clinic.",
  },
];

export default function Statistics() {
  return (
    <section className="bg-[#F5F5F3] py-32">
      <div className="mx-auto max-w-7xl px-6">

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7 }}
        >
          <p className="text-xs uppercase tracking-[0.45em] text-neutral-500">
            WHY IT MATTERS
          </p>

          <h2 className="mt-5 max-w-4xl text-4xl font-bold leading-tight md:text-6xl">
            Medication management is becoming one of healthcare's biggest
            everyday challenges.
          </h2>
        </motion.div>

        <div className="mt-20 grid gap-8 md:grid-cols-3">

          {stats.map((stat, index) => (
            <motion.div
              key={stat.title}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{
                delay: index * 0.15,
                duration: 0.6,
              }}
              className="rounded-[32px] border border-neutral-200 bg-white p-10 shadow-sm transition hover:-translate-y-2 hover:shadow-xl"
            >
              <p className="text-6xl font-bold tracking-tight">
                {stat.number}
              </p>

              <h3 className="mt-6 text-2xl font-semibold">
                {stat.title}
              </h3>

              <p className="mt-4 leading-8 text-neutral-600">
                {stat.description}
              </p>
            </motion.div>
          ))}

        </div>

      </div>
    </section>
  );
}