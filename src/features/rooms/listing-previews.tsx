"use client";

import { MessageSquareText } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { DemoNotice } from "@/components/feedback/preview-notices";
import { ListingDetail } from "@/components/product/listing-detail";
import type { PropertyListingCardProps } from "@/components/product/listing-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/form-controls";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { useDemoSession } from "@/features/demo-session/demo-session";
import { formatDate } from "@/lib/format";
import type { Listing } from "@/types/domain";

type Panel = { kind: "details" | "inquiry"; listing: Listing } | null;

/**
 * Owns the listing detail and inquiry modals for a page, and provides the card props that
 * open them. One pair of modals per page rather than per card.
 */
export function useListingPreviews(): {
  cardProps: (
    listing: Listing,
  ) => Pick<
    PropertyListingCardProps,
    "saved" | "inquiryPreviewed" | "onToggleSave" | "onViewDetails" | "onAskAboutRoom"
  >;
  modals: ReactNode;
} {
  const [panel, setPanel] = useState<Panel>(null);
  const { savedListingIds, toggleSavedListing, previewedInquiryIds } = useDemoSession();
  const toast = useToast();

  const toggleSave = (listing: Listing) => {
    const nowSaved = toggleSavedListing(listing.id);
    toast({
      tone: "success",
      title: nowSaved ? "Saved for this session" : "Removed from saved",
      description: "Preview only — saved rooms aren't stored yet.",
    });
  };

  return {
    cardProps: (listing) => ({
      saved: savedListingIds.has(listing.id),
      inquiryPreviewed: previewedInquiryIds.has(listing.id),
      onToggleSave: () => toggleSave(listing),
      onViewDetails: () => setPanel({ kind: "details", listing }),
      onAskAboutRoom: () => setPanel({ kind: "inquiry", listing }),
    }),
    modals: (
      <>
        <Modal
          open={panel?.kind === "details"}
          onClose={() => setPanel(null)}
          title={panel?.listing.title ?? "Listing"}
          size="lg"
          footer={
            panel && (
              <>
                <Button variant="secondary" onClick={() => toggleSave(panel.listing)}>
                  {savedListingIds.has(panel.listing.id) ? "Remove from saved" : "Save"}
                </Button>
                <Button
                  leadingIcon={<MessageSquareText aria-hidden="true" className="size-4" />}
                  onClick={() => setPanel({ kind: "inquiry", listing: panel.listing })}
                >
                  Ask about this room
                </Button>
              </>
            )
          }
        >
          {panel && <ListingDetail listing={panel.listing} />}
        </Modal>
        {panel?.kind === "inquiry" && (
          <InquiryModal
            key={panel.listing.id}
            listing={panel.listing}
            onClose={() => setPanel(null)}
          />
        )}
      </>
    ),
  };
}

function InquiryModal({ listing, onClose }: { listing: Listing; onClose: () => void }) {
  const fieldId = useId();
  const { markInquiryPreviewed } = useDemoSession();
  const toast = useToast();
  const [message, setMessage] = useState(
    `Hi ${listing.provider.displayName}, is the room still available from ${formatDate(listing.availableFrom)}? I'd love to know more about the flat and arrange a viewing.`,
  );

  return (
    <Modal
      open
      onClose={onClose}
      title="Ask about this room"
      description={
        <>
          Your inquiry goes to the listing provider for{" "}
          <strong className="text-ink">{listing.title}</strong>. It isn&apos;t a roommate match.
        </>
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={message.trim().length === 0}
            onClick={() => {
              markInquiryPreviewed(listing.id);
              onClose();
              toast({
                title: "Inquiry not sent — preview only",
                description: "Sending inquiries arrives in a later phase.",
              });
            }}
          >
            Preview send
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field
          id={fieldId}
          label="Your message"
          helper="Don't share ID documents or payment details in messages."
        >
          <Textarea
            id={fieldId}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={600}
            aria-describedby={`${fieldId}-helper`}
          />
        </Field>
        <DemoNotice>This message won&apos;t be delivered to anyone.</DemoNotice>
      </div>
    </Modal>
  );
}
