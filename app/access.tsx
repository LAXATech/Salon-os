import { Href, Redirect, useLocalSearchParams } from "expo-router";
import { useAuthStore } from "@/stores/auth";

export default function AccessDeepLinkRedirect() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { session, ready } = useAuthStore();

  if (!ready) return null;

  if (!session) {
    return <Redirect href="/" />;
  }

  return (
    <Redirect
      href={{
        pathname: "/(app)/employee-access",
        params: code ? { code } : {},
      } as unknown as Href}
    />
  );
}
