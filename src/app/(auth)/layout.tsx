import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { brand } from "@/config/brand";

/** Public sign-in / sign-up shell: centred card on the warm canvas, mobile-first. */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-content items-center px-4 sm:px-6 lg:px-10">
        <Link href="/" className="rounded-md" aria-label={`${brand.name} home`}>
          <Logo />
        </Link>
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="flex flex-1 justify-center px-4 pt-4 pb-16 outline-none sm:px-6 sm:pt-10"
      >
        <div className="w-full max-w-md">{children}</div>
      </main>
    </div>
  );
}
