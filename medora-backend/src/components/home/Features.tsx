"use client";

import { motion } from "framer-motion";
import {
  Bell,
  Clock3,
  ShieldCheck,
  HeartHandshake,
  Pill,
  Smartphone,
} from "lucide-react";

const features = [
  {
    icon: Bell,
    title: "Smart Reminders",
    description:
      "Receive reminders exactly when it's time to take each medication.",
  },
  {
    icon: Clock3,
    title: "Daily Timeline",
    description:
      "See your entire medication schedule in one clean chronological view.",
  },
  {
    icon: ShieldCheck,
    title: "Interaction Warnings",
    description:
      "Understand potential medication interactions before they become problems.",
  },
  {
    icon: HeartHandshake,
    title: "Caregiver Friendly",
    description:
      "Designed so family members can easily help manage medications.",
  },
  {
    icon: Pill,
    title: "Medication Library",
    description:
      "Keep every prescription organised in one place with dosage information.",
  },
  {
    icon: Smartphone,
    title: "Simple by Design",
    description:
      "Large buttons, calm layouts and intuitive navigation built for everyone.",
  },
];

export default function Features() {
  return (
    <section
      id="solution"
      className="bg-[#F5F5F3] py-32"
    >
      <div className="mx-auto max-w-7xl px-6">

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <p className="text-xs uppercase tracking-[0.45em] text-neutral-500">
            WHY MEDORA
          </p>

          <h2 className="mt-6 max-w-4xl text-4xl font-bold leading-tight md:text-6xl">
            Designed around people,
            not prescriptions.
          </h2>

          <p className="mt-8 max-w-3xl text-xl leading-9 text-neutral-600">
            Medication management should feel calm,
            reassuring and effortless.
            Every feature in Medora exists to reduce
            confusion and increase confidence.
          </p>
        </motion.div>

        <div className="mt-24 grid gap-8 md:grid-cols-2 xl:grid-cols-3">

          {features.map((feature, index) => {
            const Icon = feature.icon;

            return (
              <motion.div
                key={feature.title}
                initial={{
                  opacity: 0,
                  y: 40,
                }}
                whileInView={{
                  opacity: 1,
                  y: 0,
                }}
                viewport={{
                  once: true,
                }}
                transition={{
                  delay: index * 0.08,
                }}
                className="rounded-[32px] border border-neutral-200 bg-white p-8 transition duration-300 hover:-translate-y-2 hover:shadow-xl"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-neutral-100">
                  <Icon size={28} />
                </div>

                <h3 className="mt-8 text-2xl font-semibold">
                  {feature.title}
                </h3>

                <p className="mt-5 leading-8 text-neutral-600">
                  {feature.description}
                </p>
              </motion.div>
            );
          })}

        </div>

      </div>
    </section>
  );
}