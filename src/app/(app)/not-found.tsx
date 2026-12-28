import { AppPage, LinkButton, PageHero } from "@/components/ui";

export default function AppNotFound() {
  return (
    <AppPage>
      <PageHero
        eyebrow="404"
        title="That page doesn’t exist"
        description="It may have been deleted, or it belongs to a different account."
      >
        <div className="mt-8 flex justify-center gap-3">
          <LinkButton href="/chat" variant="primary" size="lg">
            Back to chat
          </LinkButton>
          <LinkButton href="/documents" variant="secondary" size="lg">
            Library
          </LinkButton>
        </div>
      </PageHero>
    </AppPage>
  );
}
