"use client";

import Link from "next/link";
import { motion } from "framer-motion";

export default function CTA() {
  return (
    <section className="bg-[#F5F5F3] py-32">
      <div className="mx-auto max-w-6xl px-6">

        <motion.div
          initial={{ opacity: 0, y: 40 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.7 }}
          className="overflow-hidden rounded-[40px] bg-neutral-900 px-8 py-16 text-white md:px-16 md:py-24"
        >

          <p className="text-xs uppercase tracking-[0.45em] text-neutral-400">
            GET STARTED
          </p>

          <h2 className="mt-6 max-w-4xl text-4xl font-bold leading-tight md:text-6xl">
            Ready to make medication
            management effortless?
          </h2>

          <p className="mt-8 max-w-2xl text-lg leading-8 text-neutral-300">
            Whether you're managing your own medications or helping
            someone you care about, Medora is designed to make every
            day a little simpler.
          </p>

          <div className="mt-12 flex flex-col gap-4 sm:flex-row">

            <Link
              href="/login"
              className="rounded-full bg-white px-8 py-4 text-center text-lg font-medium text-black transition hover:scale-[1.03]"
            >
              Launch Medora
            </Link>

            <button
              onClick={() =>
                window.scrollTo({
                  top: 0,
                  behavior: "smooth",
                })
              }
              className="rounded-full border border-white/20 px-8 py-4 text-lg transition hover:bg-white/10"
            >
              Back to Top
            </button>

          </div>

        </motion.div>

      </div>
    </section>
  );
}