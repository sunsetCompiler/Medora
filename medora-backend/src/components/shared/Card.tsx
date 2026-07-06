import { ReactNode } from "react";

interface CardProps {
  children: ReactNode;
  className?: string;
}

export default function Card({
  children,
  className = "",
}: CardProps) {
  return (
    <div
      className={`
        rounded-[34px]
        border
        border-neutral-200/70
        bg-white/80
        backdrop-blur-xl
        shadow-[0_20px_60px_rgba(0,0,0,0.06)]
        transition-all
        duration-500
        hover:-translate-y-1
        hover:shadow-[0_30px_80px_rgba(0,0,0,0.10)]
        ${className}
      `}
    >
      <div className="p-7 md:p-8">
        {children}
      </div>
    </div>
  );
}