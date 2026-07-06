import dynamic from "next/dynamic";
import Navbar from "@/components/layout/Navbar";
import Hero from "../components/home/Hero";

const Problem = dynamic(() => import("@/components/home/Problem"));
const Statistics = dynamic(() => import("@/components/home/Statistics"));
const PhoneShowcase = dynamic(() => import("@/components/home/PhoneShowcase"));
const Features = dynamic(() => import("@/components/home/Features"));
const Mission = dynamic(() => import("@/components/home/Mission"));
const CTA = dynamic(() => import("@/components/home/CTA"));
const Footer = dynamic(() => import("@/components/home/Footer"));

export default function HomePage() {
  return (
    <main className="bg-[#F5F5F3] text-neutral-900">
      <Navbar />

      <Hero />

      <Problem />

      <Statistics />

      <PhoneShowcase />

      <Features />

      <Mission />

      <CTA />

      <Footer />
    </main>
  );
}