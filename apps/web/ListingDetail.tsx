import type { ListingWithLocation, PublicUser } from "@oft/api";

export interface ListingDetailProps {
  listing: ListingWithLocation | null;
  user: PublicUser | null;
  onClose: () => void;
}

// PLACEHOLDER - built out separately. Opens when a map marker is tapped
// (App.tsx looks up the full ListingWithLocation by id and sets it here -
// there's no dedicated "get one listing" endpoint, this is the only way
// in). Contract: render nothing when `listing` is null; call onClose() to
// dismiss. Voting/commenting require `user` to be non-null (GLOSSARY.md) -
// show a login prompt instead of the vote/comment controls otherwise.
export default function ListingDetail(_props: ListingDetailProps) {
  if (!_props.listing) return null;
  return null;
}
