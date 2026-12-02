import type { PublicUser } from "@oft/api";

export interface AuthButtonProps {
  user: PublicUser | null;
  onAuthChange: (user: PublicUser | null) => void;
}

// PLACEHOLDER - built out separately. Renders in App.tsx's header row.
// `user`/`onAuthChange` are the only contract: call onAuthChange(user)
// after a successful login, and onAuthChange(null) after logout. App.tsx
// owns the actual `user` state and passes it to SaveSpotFlow/ListingDetail
// too, so this component must not keep its own separate copy of it.
export default function AuthButton(_props: AuthButtonProps) {
  return null;
}
