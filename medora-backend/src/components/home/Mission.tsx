"use client";

import { motion } from "framer-motion";

export default function Mission() {
  return (
    <section
      id="mission"
      className="bg-white py-32"
    >
      <div className="mx-auto max-w-5xl px-6 text-center">

        <motion.p
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true }}
          className="text-xs uppercase tracking-[0.45em] text-neutral-500"
        >
          OUR MISSION
        </motion.p>

        <motion.h2
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: .7 }}
          className="mt-8 text-4xl font-bold leading-tight md:text-6xl"
        >
          Medication management
          should feel calm,
          not complicated.
        </motion.h2>

        <motion.p
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: .2 }}
          className="mx-auto mt-10 max-w-3xl text-xl leading-9 text-neutral-600"
        >
          We believe technology should remove stress,
          not create it.

          <br /><br />

          Medora was designed to help older adults,
          caregivers and families stay confident with
          daily medications through thoughtful design,
          timely reminders and clear organisation.

          <br /><br />

          No clutter.

          No confusion.

          Just peace of mind.
        </motion.p>

      </div>
    </section>
  );
}