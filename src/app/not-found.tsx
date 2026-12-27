import { LinkButton, PageHero } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
      <PageHero
        eyebrow="404"
        title="That page doesn’t exist"
        description="It may have been deleted, or it belongs to a different account."
      >
        <div className="mt-8">
          <LinkButton href="/" variant="primary" size="lg">
            Go home
          </LinkButton>
        </div>
      </PageHero>
    </main>
  );
}
