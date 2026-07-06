"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

export default function Navbar() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "auto";
  }, [open]);

  const links = [
    { title: "Problem", id: "problem" },
    { title: "Solution", id: "solution" },
    { title: "App", id: "app" },
    { title: "Mission", id: "mission" },
  ];

  function scrollTo(id: string) {
    setOpen(false);

    setTimeout(() => {
      document
        .getElementById(id)
        ?.scrollIntoView({ behavior: "smooth" });
    }, 250);
  }

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 border-b border-neutral-200/60 bg-[#F5F5F3]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-6">

          <Link
            href="/"
            className="text-2xl font-bold"
          >
            Medora
          </Link>

          <nav className="hidden items-center gap-8 md:flex">

            {links.map((item) => (
              <button
                key={item.id}
                onClick={() => scrollTo(item.id)}
                className="text-neutral-600 transition hover:text-black"
              >
                {item.title}
              </button>
            ))}

            <Link
              href="/login"
              className="rounded-full bg-black px-6 py-3 text-white transition hover:scale-105"
            >
              Get Started
            </Link>

          </nav>

          <button
            onClick={() => setOpen(true)}
            className="md:hidden"
          >
            <Menu size={30} />
          </button>

        </div>
      </header>

      <AnimatePresence>

        {open && (

          <>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm"
              onClick={() => setOpen(false)}
            />

            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{
                type: "spring",
                damping: 30,
                stiffness: 260,
              }}
              className="fixed right-0 top-0 z-50 h-full w-[82%] rounded-l-3xl bg-[#F5F5F3] p-8 shadow-2xl"
            >

              <div className="flex items-center justify-between">

                <h2 className="text-2xl font-bold">
                  Medora
                </h2>

                <button onClick={() => setOpen(false)}>
                  <X size={30} />
                </button>

              </div>

              <div className="mt-20 flex flex-col gap-8">

                {links.map((item) => (

                  <button
                    key={item.id}
                    onClick={() => scrollTo(item.id)}
                    className="text-left text-3xl font-semibold"
                  >
                    {item.title}
                  </button>

                ))}

                <Link
                  href="/login"
                  className="mt-10 rounded-full bg-black py-5 text-center text-lg text-white"
                >
                  Get Started
                </Link>

              </div>

            </motion.div>

          </>

        )}

      </AnimatePresence>
    </>
  );
}