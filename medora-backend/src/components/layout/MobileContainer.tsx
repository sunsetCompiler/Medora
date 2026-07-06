import { ReactNode } from "react";

interface Props {
  children: ReactNode;
}

export default function MobileContainer({
  children,
}: Props) {
  return (
    <main className="min-h-screen bg-[#F5F5F3]">
      <div className="mx-auto w-full max-w-md px-5 py-6">
        {children}
      </div>
    </main>
  );
}